import { HULL_NAMES } from '../campaign/autoDesign';
import { NATION_IDS } from '../campaign/data';
import { buildMonths, designCost, fmtM, income, maintenance, tradeIncome } from '../campaign/economy';
import { hasSave, loadCustomDesigns } from '../campaign/save';
import { TECH_AREAS, TECH_INFO, levelCost, maxLevel, techLimits } from '../campaign/tech';
import {
  DECISIVE,
  ENVOY_COST,
  advanceMonth,
  atWar,
  autoResolveEngagement,
  buildBlocker,
  cancelBuild,
  declareWar,
  dateLabel,
  fleetPower,
  nationPower,
  newId,
  offerPeace,
  queueBuild,
  sendEnvoy,
  withdraw,
  zone,
  findRoute,
  type BattleSummary,
  type MonthReport,
} from '../campaign/turn';
import type { CampaignState, Engagement, Fleet, NationId, TechArea } from '../campaign/types';
import type { CampaignScene } from '../game/CampaignScene';
import type { ShipDesign } from '../sim/types';

type Tab = 'overview' | 'budget' | 'research' | 'shipyard' | 'fleets';

const el = (tag: string, cls: string, html = ''): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  return e;
};
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const bar = (v: number, max: number, cls = '') =>
  `<span class="cbar ${cls}"><span style="width:${Math.max(0, Math.min(100, (v / Math.max(1e-9, max)) * 100)).toFixed(0)}%"></span></span>`;
const guns = (d: ShipDesign) => {
  const by = new Map<number, number>();
  for (const t of d.turrets) by.set(t.calibreMm, (by.get(t.calibreMm) ?? 0) + t.barrels);
  return [...by].sort((a, b) => b[0] - a[0]).map(([c, n]) => `${n}×${c}`).join(' + ');
};

export class CampaignUi {
  private root: HTMLElement;
  private top: HTMLElement;
  private side: HTMLElement;
  private logEl: HTMLElement;
  private modal: HTMLElement;
  private tab: Tab = 'overview';
  private report: MonthReport | null = null;
  private message = '';
  private detach = new Set<string>();
  ordersMode = false;

  constructor(private scene: CampaignScene) {
    this.root = el('div', 'cmp');
    this.top = el('div', 'cmp-top');
    this.side = el('div', 'cmp-side');
    this.logEl = el('div', 'cmp-log');
    this.modal = el('div', 'cmp-modal');
    this.root.append(this.top, this.side, this.logEl, this.modal);
    document.body.append(this.root);
    this.root.addEventListener('click', (ev) => this.onClick(ev));
    this.root.addEventListener('change', (ev) => this.onChange(ev));
  }

  destroy(): void {
    this.root.remove();
  }

  private get s(): CampaignState {
    return this.scene.state!;
  }

  // --- screens --------------------------------------------------------------

  showMenu(): void {
    this.top.innerHTML = '';
    this.side.style.display = 'none';
    this.logEl.style.display = 'none';
    this.openModal(`
      <h1>Steel Tide</h1>
      <p class="muted">Naval command, 1900 to 1945</p>
      <div class="menu">
        <button data-act="new">New campaign</button>
        <button data-act="continue" ${hasSave() ? '' : 'disabled'}>Continue campaign</button>
        <button data-act="designer">Ship designer</button>
        <button data-act="quick">Quick battle</button>
      </div>`);
  }

  showWelcome(): void {
    const p = this.s.nations[this.s.player];
    this.openModal(`
      <h2>Admiral, welcome to ${p.name}</h2>
      <p>It is January 1900. You command the ${p.adjective} navy against two rivals, <b style="color:${hex(this.s.nations.varnia.colour)}">Varnia</b> and <b style="color:${hex(this.s.nations.duskara.colour)}">Duskara</b>.</p>
      <ol>
        <li><b>Budget:</b> income comes from your economy and the sea zones you control. Set how much goes to research and repairs; the rest builds ships.</li>
        <li><b>Research:</b> pick a focus. Dreadnoughts arrive from 1906, battlecruisers from 1908.</li>
        <li><b>Shipyard:</b> order ships. They are paid for monthly and join the Home Fleet when finished.</li>
        <li><b>Fleets:</b> select a fleet, press <i>Give orders</i>, then click a sea zone. Fleets move one zone per month and claim unowned zones they sit in.</li>
        <li><b>End month.</b> When hostile fleets meet, you can fight the battle yourself, auto-resolve it, or withdraw.</li>
      </ol>
      <p>Tension with each rival rises over time and when your fleets sail in their waters; at 100 it means war. Win two wars decisively and beat both rivals, or have the strongest navy in 1946. Lose two wars and the game is over.</p>
      <button data-act="close">Take command</button>`);
  }

  showBattleReport(sum: BattleSummary): void {
    const s = this.s;
    const rows = sum.sides
      .map((x) => `<p><b style="color:${hex(s.nations[x.nation].colour)}">${s.nations[x.nation].name}</b>: ${x.lost.length ? 'lost ' + x.lost.map(esc).join(', ') : 'no ships lost'}${x.damaged ? `, ${x.damaged} damaged` : ''}.</p>`)
      .join('');
    this.openModal(`
      <h2>Battle of ${esc(zone(s, sum.zone).name)}</h2>
      <h3>${sum.winner ? `${s.nations[sum.winner].name} victory` : 'Inconclusive'}</h3>
      ${rows}
      <p class="muted">Damaged ships repair in their home port. The losing side falls back toward home.</p>
      <button data-act="close">Continue</button>`);
  }

  private showEngagement(e: Engagement): void {
    const s = this.s;
    const mine = e.attacker.nation === s.player ? e.attacker : e.defender;
    const theirs = e.attacker.nation === s.player ? e.defender : e.attacker;
    const fleets = (ids: string[]) => s.fleets.filter((f) => ids.includes(f.id));
    const list = (ids: string[], nation: NationId) =>
      fleets(ids)
        .flatMap((f) => f.ships)
        .map((sh) => `<div>${s.nations[nation].shipPrefix} ${esc(sh.name)} <span class="muted">${esc(HULL_NAMES[sh.design.hull])}, ${guns(sh.design)}</span>${sh.damage > 0.02 ? ` <span class="warn">${(sh.damage * 100).toFixed(0)}% damaged</span>` : ''}</div>`)
        .join('');
    const pa = fleets(mine.fleetIds).reduce((a, f) => a + fleetPower(f), 0);
    const pb = fleets(theirs.fleetIds).reduce((a, f) => a + fleetPower(f), 0);
    const ratio = pa / Math.max(1, pa + pb);
    const odds = ratio > 0.62 ? 'favourable' : ratio > 0.45 ? 'even' : ratio > 0.3 ? 'unfavourable' : 'very poor';
    this.openModal(`
      <h2>Contact in ${esc(zone(s, e.zone).name)}</h2>
      <p>${s.nations[theirs.nation].adjective} warships sighted. Estimated odds: <b>${odds}</b> (${(ratio * 100).toFixed(0)}% of the firepower in the area is ours).</p>
      <div class="sides"><div><h3 style="color:${hex(s.nations[s.player].colour)}">Our ships</h3>${list(mine.fleetIds, s.player)}</div>
      <div><h3 style="color:${hex(s.nations[theirs.nation].colour)}">${s.nations[theirs.nation].name}</h3>${list(theirs.fleetIds, theirs.nation)}</div></div>
      <div class="menu row">
        <button data-act="fight" data-id="${e.id}">Fight the battle</button>
        <button data-act="auto" data-id="${e.id}">Auto-resolve</button>
        <button data-act="withdraw" data-id="${e.id}">Withdraw</button>
      </div>
      <p class="muted">Auto-resolve runs the same battle simulation without you. Withdrawing costs a little war score.</p>`);
  }

  private showGameOver(): void {
    const o = this.s.over!;
    this.openModal(`<h2>${o.victory ? 'Victory' : 'Defeat'}</h2><p>${esc(o.text)}</p><div class="menu"><button data-act="new">New campaign</button></div>`);
  }

  private openModal(html: string): void {
    this.modal.innerHTML = `<div class="box">${html}</div>`;
    this.modal.style.display = 'flex';
  }

  private closeModal(): void {
    this.modal.style.display = 'none';
    this.modal.innerHTML = '';
    this.nextPending();
  }

  /** Present the next battle awaiting a decision, or the end screen. */
  private nextPending(): void {
    if (!this.scene.state) return;
    if (this.s.pending.length) this.showEngagement(this.s.pending[0]);
    else if (this.s.over) this.showGameOver();
  }

  // --- main render ----------------------------------------------------------

  render(): void {
    if (!this.scene.state) return;
    const s = this.s;
    const p = s.nations[s.player];
    this.side.style.display = '';
    this.logEl.style.display = '';
    const wars = p.atWar.map((w) => s.nations[w].name);
    this.top.innerHTML =
      `<b>Steel Tide</b><span class="sep">|</span><b>${dateLabel(s)}</b>` +
      `<span class="sep">|</span>Treasury <b>${fmtM(p.treasury)}</b> · income ${fmtM(income(s, p))}/month` +
      `<span class="sep">|</span>${wars.length ? `<span class="warn">At war with ${wars.join(' and ')}</span>` : 'At peace'}` +
      `<span class="right"><button data-act="menu">Menu</button> <button class="primary" data-act="end-month" ${s.pending.length || s.over ? 'disabled' : ''}>End month ▸</button></span>`;

    const tabs: [Tab, string][] = [['overview', 'Nations'], ['budget', 'Budget'], ['research', 'Research'], ['shipyard', 'Shipyard'], ['fleets', 'Fleets']];
    this.side.innerHTML =
      `<div class="tabs">${tabs.map(([t, n]) => `<button data-act="tab" data-val="${t}" class="${this.tab === t ? 'on' : ''}">${n}</button>`).join('')}</div>` +
      (this.message ? `<div class="msg">${esc(this.message)}</div>` : '') +
      `<div class="body">${this[this.tab]()}</div>` +
      this.zonePanel();

    this.logEl.innerHTML =
      '<h3>Dispatches</h3>' +
      s.log
        .slice(-40)
        .reverse()
        .map((l) => `<div class="row ${l.kind ?? ''}"><span class="t">${l.date}</span> ${esc(l.text)}</div>`)
        .join('');
  }

  private overview(): string {
    const s = this.s;
    const p = s.nations[s.player];
    const rows = NATION_IDS.map((id) => {
      const n = s.nations[id];
      const ships = s.fleets.filter((f) => f.nation === id).reduce((a, f) => a + f.ships.length, 0);
      const zones = s.zones.filter((z) => z.controller === id).length;
      let rel = '';
      if (id !== s.player) {
        if (atWar(s, s.player, id)) {
          const sc = p.warScore[id] ?? 0;
          rel = `<div class="warn">At war · score ${sc > 0 ? '+' : ''}${sc.toFixed(0)} (±${DECISIVE} decides it) · month ${p.warMonths[id] ?? 0}</div>
            <button data-act="peace" data-val="${id}">Offer peace</button>`;
        } else {
          const t = p.tension[id] ?? 0;
          rel = `<div>Tension ${bar(t, 100, t > 75 ? 'hot' : '')} ${t.toFixed(0)}/100</div>
            <button data-act="envoy" data-val="${id}">Send envoy (${fmtM(ENVOY_COST)}, −15)</button> <button data-act="war" data-val="${id}">Declare war</button>`;
        }
      }
      return `<div class="card" style="border-left-color:${hex(n.colour)}"><h3>${n.name}${id === s.player ? ' (you)' : ''}</h3>
        <div class="muted">${ships} ships · fleet strength ${nationPower(s, id).toFixed(0)} · ${zones} zones · wars won ${n.warsWon}, lost ${n.warsLost}</div>${rel}</div>`;
    }).join('');
    return `${rows}<p class="muted">Fleet strength weighs guns and armour of every ship. Win: two decisive wars that beat both rivals, or the strongest navy in 1946.</p>`;
  }

  private budget(): string {
    const s = this.s;
    const p = s.nations[s.player];
    const inc = income(s, p);
    const maint = maintenance(s, p.id);
    const spare = Math.max(0, inc - maint);
    const r = this.report;
    const queueMonthly = s.queue.filter((o) => o.nation === s.player).reduce((a, o) => a + o.cost / o.months, 0);
    return `
      <table class="kv">
        <tr><td>Economy</td><td>${fmtM(p.baseIncome)}</td></tr>
        <tr><td>Trade from ${s.zones.filter((z) => z.controller === p.id).length} sea zones</td><td>${fmtM(tradeIncome(s, p.id))}</td></tr>
        <tr><td>Fleet maintenance</td><td>−${fmtM(maint)}</td></tr>
        <tr><td><b>Available each month</b></td><td><b>${fmtM(spare)}</b></td></tr>
      </table>
      <h4>Split of the available money</h4>
      <label>Research ${p.budget.research}% (${fmtM((spare * p.budget.research) / 100)})<input type="range" min="0" max="70" step="5" data-act="budget" data-val="research" value="${p.budget.research}"></label>
      <label>Repairs up to ${p.budget.repairs}% (${fmtM((spare * p.budget.repairs) / 100)})<input type="range" min="0" max="40" step="5" data-act="budget" data-val="repairs" value="${p.budget.repairs}"></label>
      <div>Construction and savings: <b>${p.budget.construction}%</b></div>
      <p class="muted">The shipyard pays ${fmtM(queueMonthly)} a month for current orders, drawn from the treasury. If the treasury runs short, construction pauses. Unused repair money stays in the treasury.</p>
      ${r ? `<h4>Last month</h4><table class="kv"><tr><td>Income</td><td>${fmtM(r.income)}</td></tr><tr><td>Maintenance</td><td>−${fmtM(r.maintenance)}</td></tr><tr><td>Research</td><td>−${fmtM(r.research)}</td></tr><tr><td>Repairs</td><td>−${fmtM(r.repairs)}</td></tr><tr><td>Construction</td><td>−${fmtM(r.construction)}</td></tr></table>` : ''}`;
  }

  private research(): string {
    const s = this.s;
    const p = s.nations[s.player];
    const lim = techLimits(p, s.year);
    const areas = TECH_AREAS.map((a: TechArea) => {
      const info = TECH_INFO[a];
      const lvl = p.research.levels[a];
      const maxed = lvl >= maxLevel(a);
      const need = levelCost(lvl);
      const gate = maxed ? 0 : info.minYear[lvl + 1];
      return `<div class="card ${p.research.focus === a ? 'focus' : ''}">
        <label class="radio"><input type="radio" name="focus" data-act="focus" data-val="${a}" ${p.research.focus === a ? 'checked' : ''}> <b>${info.name}</b>: ${info.levels[lvl]}</label>
        ${maxed ? '<div class="muted">Fully researched</div>' : `<div>Next: ${info.levels[lvl + 1]} ${bar(p.research.progress[a], need)} ${p.research.progress[a].toFixed(0)}/${need}${gate > s.year ? ` <span class="muted">(not before ${gate})</span>` : ''}</div>`}
      </div>`;
    }).join('');
    return `<p class="muted">The focus area gets half of the research money; the other three share the rest.</p>${areas}
      <h4>What we can build</h4>
      <div>Hulls: ${lim.hulls.map((h) => HULL_NAMES[h]).join(', ')}</div>
      <div>Main guns up to ${lim.maxCalibreMm} mm · hulls up to ${lim.maxTonnage.toLocaleString('en-CA')} t · top speed ${lim.maxSpeedKn} kn</div>`;
  }

  private shipyard(): string {
    const s = this.s;
    const p = s.nations[s.player];
    const designs = [...loadCustomDesigns(), ...p.designs];
    const cards = designs
      .map((d, i) => {
        const block = buildBlocker(s, s.player, d);
        const cost = designCost(d);
        const months = buildMonths(d);
        return `<div class="card design ${block ? 'blocked' : ''}">
          <div><b>${esc(d.name)}</b> <span class="muted">${HULL_NAMES[d.hull]}, ${d.tonnage.toLocaleString('en-CA')} t, ${d.maxSpeedKn} kn</span></div>
          <div>Guns ${guns(d)} · armour ${d.armour.belt}/${d.armour.deck}/${d.armour.turret} mm</div>
          <div>${fmtM(cost)} over ${months} months (${fmtM(cost / months)}/month)
          ${block ? `<div class="warn">${esc(block)}</div>` : `<button data-act="build" data-val="${i}">Build</button>`}</div>
        </div>`;
      })
      .join('');
    const queue = s.queue
      .filter((o) => o.nation === s.player)
      .map(
        (o) => `<div class="card"><b>${p.shipPrefix} ${esc(o.shipName)}</b> <span class="muted">${esc(o.design.name)}</span>
          <div>${bar(o.progress, o.months)} ${o.progress}/${o.months} months <button data-act="cancel" data-val="${o.id}">Cancel</button></div></div>`,
      )
      .join('');
    return `<h4>Under construction</h4>${queue || '<div class="muted">The slipways are empty.</div>'}
      <h4>Designs</h4><p class="muted">Board designs update as research completes. Designs you save in the ship designer appear at the top.</p>
      <button data-act="designer">Open ship designer</button>${cards}`;
  }

  private fleets(): string {
    const s = this.s;
    const mine = s.fleets.filter((f) => f.nation === s.player && f.ships.length);
    const sel = mine.find((f) => f.id === this.scene.selectedFleet);
    const list = mine
      .map((f) => {
        const dest = f.route.length ? ` → ${zone(s, f.route[f.route.length - 1]).name} (${f.route.length} mo)` : '';
        return `<div class="card fleet ${f.id === this.scene.selectedFleet ? 'focus' : ''}" data-act="select-fleet" data-val="${f.id}">
          <b>${esc(f.name)}</b> <span class="muted">${f.ships.length} ships · ${esc(zone(s, f.zone).name)}${esc(dest)}</span></div>`;
      })
      .join('');
    let detail = '<p class="muted">Select a fleet above or click it on the map.</p>';
    if (sel) {
      const ships = sel.ships
        .map(
          (sh) => `<div class="shiprow"><label><input type="checkbox" data-act="detach-pick" data-val="${sh.id}" ${this.detach.has(sh.id) ? 'checked' : ''}>
            ${esc(sh.name)}</label> <span class="muted">${HULL_NAMES[sh.design.hull]}</span> ${bar(1 - sh.damage, 1, sh.damage > 0.3 ? 'hot' : '')}</div>`,
        )
        .join('');
      const others = s.fleets.filter((f) => f !== sel && f.nation === s.player && f.zone === sel.zone && f.ships.length);
      detail = `<h4>${esc(sel.name)}</h4>
        <div class="btns"><button data-act="orders" class="${this.ordersMode ? 'on' : ''}">${this.ordersMode ? 'Click a sea zone…' : 'Give orders'}</button>
        <button data-act="home">Return to port</button> <button data-act="stop">Hold position</button>
        ${others.length ? '<button data-act="merge">Merge fleets here</button>' : ''}
        ${this.detach.size ? `<button data-act="detach">Detach ${this.detach.size} as new fleet</button>` : ''}</div>
        ${ships}
        <p class="muted">Bars show condition. Ships repair only in their home port. Tip: right-click a zone on the map to send the selected fleet.</p>`;
    }
    return list + detail;
  }

  private zonePanel(): string {
    const s = this.s;
    const id = this.scene.selectedZone;
    if (!id) return '';
    const z = zone(s, id);
    const here = s.fleets.filter((f) => f.zone === id && f.ships.length);
    return `<div class="card zone"><h4>${esc(z.name)}</h4>
      <div class="muted">${z.port ? `${s.nations[z.port].name} home port · ` : ''}Trade ${fmtM(z.trade)}/month · ${z.controller ? `held by ${s.nations[z.controller].name}` : 'unclaimed'}</div>
      ${here.map((f) => `<div style="color:${hex(s.nations[f.nation].colour)}">${esc(s.nations[f.nation].adjective)} ${esc(f.name)}: ${f.ships.length} ships</div>`).join('') || '<div class="muted">No fleets here.</div>'}</div>`;
  }

  // --- input ----------------------------------------------------------------

  private onChange(ev: Event): void {
    const t = ev.target as HTMLInputElement;
    const act = t.dataset.act;
    if (!act || !this.scene.state) return;
    const p = this.s.nations[this.s.player];
    if (act === 'budget') {
      const key = t.dataset.val as 'research' | 'repairs';
      p.budget[key] = Number(t.value);
      const other = key === 'research' ? 'repairs' : 'research';
      if (p.budget.research + p.budget.repairs > 100) p.budget[other] = 100 - p.budget[key];
      p.budget.construction = 100 - p.budget.research - p.budget.repairs;
    }
    if (act === 'focus') p.research.focus = t.dataset.val as TechArea;
    if (act === 'detach-pick') {
      if (t.checked) this.detach.add(t.dataset.val!);
      else this.detach.delete(t.dataset.val!);
    }
    this.scene.changed();
  }

  private onClick(ev: MouseEvent): void {
    const b = (ev.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!b || b.tagName === 'INPUT' || (b as HTMLButtonElement).disabled) return;
    const act = b.dataset.act!;
    const val = b.dataset.val;
    this.message = '';
    switch (act) {
      case 'new':
        this.modal.style.display = 'none';
        this.scene.newGame();
        return;
      case 'continue':
        this.modal.style.display = 'none';
        this.scene.continueGame();
        this.nextPending();
        return;
      case 'quick':
        this.scene.quickBattle();
        return;
      case 'designer':
        this.scene.openDesigner();
        return;
      case 'menu':
        this.scene.registry.remove('campaign');
        this.scene.state = null;
        this.scene.redraw();
        this.showMenu();
        return;
      case 'close':
        this.closeModal();
        return;
    }
    if (!this.scene.state) return;
    const s = this.s;
    const p = s.nations[s.player];
    const sel = s.fleets.find((f) => f.id === this.scene.selectedFleet);
    switch (act) {
      case 'tab':
        this.tab = val as Tab;
        break;
      case 'end-month': {
        const res = advanceMonth(s);
        this.report = res.report;
        this.detach.clear();
        this.scene.changed();
        this.nextPending();
        return;
      }
      case 'fight': {
        const e = s.pending.find((x) => x.id === b.dataset.id)!;
        this.scene.fight(e);
        return;
      }
      case 'auto': {
        const e = s.pending.find((x) => x.id === b.dataset.id)!;
        const sum = autoResolveEngagement(s, e, s.seed + s.nextId);
        this.scene.changed();
        this.showBattleReport(sum);
        return;
      }
      case 'withdraw': {
        const e = s.pending.find((x) => x.id === b.dataset.id)!;
        withdraw(s, e);
        this.modal.style.display = 'none';
        this.scene.changed();
        this.nextPending();
        return;
      }
      case 'envoy':
        this.message = sendEnvoy(s, val as NationId) ?? '';
        break;
      case 'peace':
        this.message = offerPeace(s, val as NationId) ?? '';
        break;
      case 'war':
        if (confirmWar(b)) {
          declareWar(s, s.player, val as NationId);
        } else this.message = 'Press again to confirm the declaration of war.';
        break;
      case 'build': {
        const designs = [...loadCustomDesigns(), ...p.designs];
        const d = designs[Number(val)];
        const err = queueBuild(s, s.player, d);
        this.message = err ?? `Ordered: ${d.name}.`;
        break;
      }
      case 'cancel':
        cancelBuild(s, val!);
        this.message = 'Order cancelled; half of the money spent was recovered.';
        break;
      case 'select-fleet':
        this.scene.selectedFleet = val!;
        this.scene.selectedZone = s.fleets.find((f) => f.id === val)?.zone ?? null;
        this.detach.clear();
        this.ordersMode = false;
        break;
      case 'orders':
        this.ordersMode = !this.ordersMode;
        break;
      case 'home':
        if (sel) sel.route = findRoute(s, sel.zone, p.homeZone);
        break;
      case 'stop':
        if (sel) sel.route = [];
        break;
      case 'merge':
        if (sel) {
          for (const f of s.fleets.filter((x) => x !== sel && x.nation === s.player && x.zone === sel.zone)) {
            sel.ships.push(...f.ships);
            f.ships = [];
          }
          s.fleets = s.fleets.filter((f) => f.ships.length || f === sel);
        }
        break;
      case 'detach':
        if (sel && this.detach.size && this.detach.size < sel.ships.length) {
          const moving = sel.ships.filter((x) => this.detach.has(x.id));
          sel.ships = sel.ships.filter((x) => !this.detach.has(x.id));
          const n = s.fleets.filter((f) => f.nation === s.player).length + 1;
          const nf: Fleet = { id: newId(s, 'f'), name: `Squadron ${n}`, nation: s.player, zone: sel.zone, route: [], ships: moving };
          s.fleets.push(nf);
          this.scene.selectedFleet = nf.id;
        } else this.message = 'Pick some, but not all, ships to detach.';
        this.detach.clear();
        break;
    }
    this.scene.changed();
  }
}

let warArmed: HTMLElement | null = null;
/** Two clicks on the same button declare war, so it never happens by accident. */
function confirmWar(b: HTMLElement): boolean {
  const key = b.dataset.val ?? '';
  if (warArmed?.dataset.val === key) {
    warArmed = null;
    return true;
  }
  warArmed = b;
  return false;
}

