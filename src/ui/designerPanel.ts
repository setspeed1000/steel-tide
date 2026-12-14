import {
  CALIBRES,
  changeHull,
  computeStats,
  getHull,
  HULLS,
  starterBlueprint,
  toShipDesign,
  validate,
  type Blueprint,
  type DesignLimits,
  type DesignStats,
} from '../design/blueprint';
import { deleteDesign, loadDesigns, saveDesign } from '../design/storage';
import type { BattleResult } from '../sim/scenario';
import { OPPONENTS } from '../sim/scenario';
import type { HullType, ShipDesign } from '../sim/types';

export interface DesignerHost {
  blueprint: Blueprint;
  limits?: DesignLimits;
  budget?: number;
  returnTo?: string;
  onChange(): void;
  launch(design: ShipDesign, opponentId: string): void;
  leave(): void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const t = (n: number) => `${Math.round(n).toLocaleString('en-CA')} t`;

export class DesignerPanel {
  private root: HTMLElement;
  private left: HTMLElement;
  private right: HTMLElement;
  private static opponent = 'battleship';
  private flash = '';

  constructor(private host: DesignerHost, private lastResult?: BattleResult) {
    this.root = document.createElement('div');
    this.root.className = 'dz';
    this.left = document.createElement('div');
    this.left.className = 'dz-left';
    this.right = document.createElement('div');
    this.right.className = 'dz-right';
    this.root.append(this.left, this.right);
    document.body.append(this.root);

    this.root.addEventListener('input', (e) => this.onInput(e.target as HTMLInputElement));
    // Text, number and range inputs already report through 'input'; their blur-time 'change' would re-render mid-click.
    this.root.addEventListener('change', (e) => {
      if ((e.target as HTMLElement).tagName === 'SELECT') this.onInput(e.target as HTMLInputElement);
    });
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.renderForm();
    this.renderStats();
  }

  destroy(): void {
    this.root.remove();
  }

  private get bp(): Blueprint {
    return this.host.blueprint;
  }

  private allowedHull(id: HullType): boolean {
    return !this.host.limits || this.host.limits.hulls.includes(id);
  }

  // --- form ------------------------------------------------------------------

  private renderForm(): void {
    const bp = this.bp;
    const h = getHull(bp.hullId);
    const lim = this.host.limits;
    const maxCal = lim?.maxCalibreMm ?? Infinity;
    const maxSpeed = Math.min(h.maxSpeedKn, lim?.maxSpeedKn ?? Infinity);

    const hulls = HULLS.map(
      (x) =>
        `<button data-act="hull" data-val="${x.id}" class="${x.id === bp.hullId ? 'on' : ''}" ${this.allowedHull(x.id) ? '' : 'disabled title="Not researched yet"'}>${x.name}</button>`,
    ).join('');

    const slots = h.slots
      .map((s, i) => {
        const g = bp.slots[i];
        const cals = CALIBRES.filter((c) => c <= s.maxCalibreMm && c <= maxCal);
        const calOpts = [`<option value="0" ${!g ? 'selected' : ''}>Empty</option>`]
          .concat(cals.map((c) => `<option value="${c}" ${g?.calibreMm === c ? 'selected' : ''}>${c} mm</option>`))
          .join('');
        const barrelNames = ['', 'single', 'twin', 'triple', 'quad'];
        const barOpts = Array.from({ length: s.maxBarrels }, (_, k) => k + 1)
          .map((n) => `<option value="${n}" ${g?.barrels === n ? 'selected' : ''}>${barrelNames[n]}</option>`)
          .join('');
        return `<div class="dz-slot"><span class="lbl">${s.label}</span>
          <select data-f="cal" data-i="${i}">${calOpts}</select>
          <select data-f="bar" data-i="${i}" ${g ? '' : 'disabled'}>${barOpts}</select>
          <span class="muted">max ${s.maxCalibreMm} mm</span></div>`;
      })
      .join('');

    const armourRow = (k: 'belt' | 'deck' | 'turret', label: string, help: string) =>
      `<div class="dz-row" title="${help}"><span class="lbl">${label}</span>
        <input type="range" data-f="arm" data-k="${k}" min="0" max="${h.maxArmour[k]}" step="5" value="${bp.armour[k]}">
        <input type="number" data-f="arm" data-k="${k}" min="0" max="${h.maxArmour[k]}" step="5" value="${bp.armour[k]}"> mm</div>`;

    this.left.innerHTML = `
      <h2>Ship designer</h2>
      <div class="dz-row"><span class="lbl">Class name</span><input type="text" data-f="name" value="${esc(bp.name)}" maxlength="40"></div>
      <h3>1. Hull</h3>
      <div class="dz-hulls">${hulls}</div>
      <div class="muted">${h.blurb} ${t(h.displacement)}, ${h.lengthM} m long.</div>
      <h3>2. Guns <span class="muted">(fixed slots)</span></h3>
      ${slots}
      <h3>3. Armour</h3>
      ${armourRow('belt', 'Belt', 'Side armour at the waterline. Stops flat-trajectory shells at short and medium range.')}
      ${armourRow('deck', 'Deck', 'Horizontal armour. Stops plunging shells at long range.')}
      ${armourRow('turret', 'Turrets', 'Protects guns and magazines. Thin turret armour risks flash fires.')}
      <h3>4. Engines</h3>
      <div class="dz-row"><span class="lbl">Top speed</span>
        <input type="range" data-f="speed" min="${h.minSpeedKn}" max="${maxSpeed}" step="0.5" value="${bp.speedKn}">
        <span data-out="speed">${bp.speedKn.toFixed(1)} kn</span></div>
      <div class="muted">Power needed grows with the cube of speed, so the last few knots are heavy.</div>
      <div class="dz-actions"><button data-act="reset">Reset to starter design</button></div>`;
  }

  private onInput(el: HTMLInputElement): void {
    const f = el.dataset.f;
    if (!f) {
      if (el.dataset.act === 'opp') DesignerPanel.opponent = el.value;
      return;
    }
    const bp = this.bp;
    const h = getHull(bp.hullId);
    if (f === 'name') bp.name = el.value;
    if (f === 'cal') {
      const i = Number(el.dataset.i);
      const c = Number(el.value);
      bp.slots[i] = c ? { calibreMm: c, barrels: bp.slots[i]?.barrels ?? Math.min(2, h.slots[i].maxBarrels) } : null;
      const bar = this.left.querySelector<HTMLSelectElement>(`select[data-f="bar"][data-i="${i}"]`)!;
      bar.disabled = !c;
      if (c) bar.value = String(bp.slots[i]!.barrels);
    }
    if (f === 'bar') {
      const i = Number(el.dataset.i);
      const g = bp.slots[i];
      if (g) g.barrels = Number(el.value);
    }
    if (f === 'arm') {
      const k = el.dataset.k as 'belt' | 'deck' | 'turret';
      const v = Math.max(0, Math.min(h.maxArmour[k], Math.round(Number(el.value) || 0)));
      bp.armour[k] = v;
      this.left.querySelectorAll<HTMLInputElement>(`input[data-k="${k}"]`).forEach((x) => {
        if (x !== el) x.value = String(v);
      });
    }
    if (f === 'speed') {
      bp.speedKn = Number(el.value);
      this.left.querySelector('[data-out="speed"]')!.textContent = `${bp.speedKn.toFixed(1)} kn`;
    }
    this.flash = '';
    this.renderStats();
    this.host.onChange();
  }

  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!b || b.tagName === 'SELECT') return;
    const act = b.dataset.act;
    const val = b.dataset.val ?? '';
    if (act === 'hull') {
      this.host.blueprint = changeHull(this.bp, val as HullType);
      this.renderForm();
    }
    if (act === 'reset') {
      this.host.blueprint = starterBlueprint(this.bp.hullId);
      this.renderForm();
    }
    if (act === 'save' || act === 'test') {
      const issues = validate(this.bp, this.host.limits, this.host.budget);
      if (issues.length) {
        this.flash = 'Fix the problems listed above first.';
      } else {
        const d = toShipDesign(this.bp, this.host.limits);
        if (act === 'save') {
          saveDesign(d);
          this.flash = `Saved ${d.name}.`;
        } else {
          this.host.launch(d, DesignerPanel.opponent);
          return;
        }
      }
    }
    if (act === 'load') {
      const d = loadDesigns().find((x) => (x.id ?? x.name) === val);
      if (d?.blueprint) {
        this.host.blueprint = structuredClone(d.blueprint);
        this.flash = `Loaded ${d.name}.`;
        this.renderForm();
      }
    }
    if (act === 'delete') {
      deleteDesign(val);
      this.flash = 'Design deleted.';
    }
    if (act === 'leave') {
      this.host.leave();
      return;
    }
    if (act === 'dismiss') this.lastResult = undefined;
    this.renderStats();
    this.host.onChange();
  }

  // --- stats -----------------------------------------------------------------

  private renderStats(): void {
    const bp = this.bp;
    const st = computeStats(bp, this.host.limits);
    const issues = validate(bp, this.host.limits, this.host.budget);
    const budget = this.host.budget ?? st.budget;
    const meter = (label: string, used: number, cap: number, text: string) => {
      const pct = (used / cap) * 100;
      const cls = pct > 100 ? 'bad' : pct > 92 ? 'warn' : 'ok';
      return `<div class="dz-meter"><div class="lbl">${label} <span class="${cls}">${text}</span></div><span class="bar ${cls}"><span style="width:${Math.min(100, pct)}%"></span></span></div>`;
    };
    const rating = (label: string, v: number) => `<div class="dz-rating"><span class="lbl">${label}</span><span class="bar"><span style="width:${v}%"></span></span><span>${v}</span></div>`;
    const w = st.weights;
    const stop = (c: number) => (c ? `${c} mm guns` : 'nothing');

    const saved = loadDesigns();
    const savedHtml = saved.length
      ? saved
          .map((d) => {
            const key = esc(d.id ?? d.name);
            return `<div class="dz-saved"><span>${esc(d.name)} <span class="muted">${getHullName(d)}${d.cost != null ? ` · ${d.cost.toFixed(2)} M` : ''}</span></span>
              <span>${d.blueprint ? `<button data-act="load" data-val="${key}">Load</button>` : ''}<button data-act="delete" data-val="${key}">Delete</button></span></div>`;
          })
          .join('')
      : '<div class="muted">No saved designs yet.</div>';

    const result = this.lastResult ? resultHtml(this.lastResult) : '';

    this.right.innerHTML = `
      ${result}
      <h2>${esc(bp.name || 'Unnamed')} <span class="muted">${getHull(bp.hullId).name}</span></h2>
      ${meter('Weight', w.total, st.displacement, `${t(w.total)} of ${t(st.displacement)}`)}
      ${meter('Cost', st.cost, budget, `${st.cost.toFixed(2)} M of ${budget.toFixed(2)} M`)}
      ${meter('Stability', st.topWeight, st.stabilityLimit, st.topWeight > st.stabilityLimit ? 'unstable' : 'stable')}
      <div class="dz-weights muted">Hull ${t(w.structure)} · fittings ${t(w.fittings)} · engines ${t(w.machinery)} · guns ${t(w.guns)} · belt ${t(w.belt)} · deck ${t(w.deck)} · turret armour ${t(w.turretArmour)}</div>
      <h3>Performance</h3>
      ${rating('Speed', st.rating.speed)}
      ${rating('Firepower', st.rating.firepower)}
      ${rating('Protection', st.rating.protection)}
      <ul class="dz-facts">
        <li>${st.speedKn.toFixed(1)} kn, ${Math.round(st.shaftHp / 100) * 100} shp, turns ${st.turnRateDeg}°/s</li>
        <li>${st.barrels} barrels, main gun ${st.mainCalibreMm || '–'} mm, ${Math.round(st.broadsideKgPerMin).toLocaleString('en-CA')} kg of shells a minute</li>
        <li>Main gun pierces ${Math.round(st.mainPen10km)} mm of armour at 10 km</li>
        <li>Belt stops up to ${stop(st.beltStopsCalibre)} at 10 km; deck stops up to ${stop(st.deckStopsCalibre)} at long range</li>
        <li>Build time ${st.buildMonths} months</li>
      </ul>
      ${issues.length ? `<ul class="dz-issues">${issues.map((i) => `<li>${esc(i.message)}</li>`).join('')}</ul>` : '<div class="ok">Design is valid.</div>'}
      <div class="dz-actions">
        <button data-act="save">Save design</button>
        ${this.host.returnTo ? '<button data-act="leave">Done</button>' : ''}
      </div>
      <div class="dz-actions">
        <select data-act="opp">${OPPONENTS.map((o) => `<option value="${o.id}" ${o.id === DesignerPanel.opponent ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
        <button data-act="test">Test in battle</button>
      </div>
      ${this.flash ? `<div class="dz-flash">${esc(this.flash)}</div>` : ''}
      <h3>Saved designs</h3>
      ${savedHtml}`;
  }

  stats(): DesignStats {
    return computeStats(this.bp, this.host.limits);
  }
}

function getHullName(d: ShipDesign): string {
  return HULLS.find((h) => h.id === d.hull)?.name ?? d.hull;
}

function resultHtml(r: BattleResult): string {
  const title = r.winner === 'player' ? 'Victory' : r.winner === 'enemy' ? 'Defeat' : 'Battle broken off';
  const rows = r.ships
    .map((s) => `<li>${esc(s.name)}: ${s.sunk ? '<span class="bad">sunk</span>' : `${Math.round(s.damage * 100)}% damaged`}</li>`)
    .join('');
  return `<div class="dz-result"><b>Last test: ${title}</b> <button data-act="dismiss">×</button><ul>${rows}</ul></div>`;
}
