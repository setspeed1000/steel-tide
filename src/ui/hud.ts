import type { BattleScene } from '../game/BattleScene';
import { distance, hitChance, mainCalibre } from '../sim/battle';
import { KNOT, type BattleEvent, type Ship } from '../sim/types';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};

const fmtTime = (s: number): string => {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

export class Hud {
  private root: HTMLElement;
  private top: HTMLElement;
  private panel: HTMLElement;
  private logEl: HTMLElement;
  private banner: HTMLElement;
  private lastPanel = '';
  private lastTop = '';
  private clock!: HTMLElement;

  constructor(private scene: BattleScene) {
    this.root = el('div', 'hud');
    this.top = el('div', 'hud-top');
    this.panel = el('div', 'hud-panel');
    const logWrap = el('div', 'hud-log', '<h3>Battle log</h3>');
    this.logEl = el('div', 'hud-log-list');
    logWrap.append(this.logEl);
    this.banner = el('div', 'hud-banner');
    this.root.append(this.top, this.panel, logWrap, this.banner);
    document.body.append(this.root);

    this.root.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!b) return;
      const act = b.dataset.act!;
      const val = b.dataset.val;
      if (act === 'pause') scene.togglePause();
      if (act === 'speed') scene.setSpeedIndex(Number(val));
      if (act === 'throttle') scene.setSpeedOrder(Number(val));
      if (act === 'ammo') scene.toggleAmmo();
      if (act === 'restart') scene.restart();
      if (act === 'return') scene.finish();
      this.lastPanel = '';
      this.lastTop = '';
    });
  }

  destroy(): void {
    this.root.remove();
  }

  log(e: BattleEvent): void {
    let html = '';
    if (e.kind === 'hit') {
      const cls = e.outcome === 'penetration' ? 'pen' : e.outcome === 'overpen' ? 'over' : 'bounce';
      const label = { penetration: 'PEN', overpen: 'OVERPEN', nonpen: 'NO PEN', ricochet: 'RICOCHET' }[e.outcome] ?? e.outcome;
      html =
        `<span class="t">${fmtTime(e.time)}</span> <b>${e.firer}</b> → ${e.target}: ` +
        `<span class="${cls}">${label}</span> ${e.calibreMm} mm ${e.shell} on ${e.plate}` +
        (e.section !== 'turret' ? ` (${e.section})` : '') +
        `<div class="num">range ${(e.range / 1000).toFixed(1)} km · angle ${e.angle.toFixed(0)}° · pen ${e.penetration.toFixed(0)} mm vs ${e.effective.toFixed(0)} mm effective · ${e.damage.toFixed(0)} dmg${e.extra ? ' · ' + e.extra : ''}</div>`;
    } else if (e.kind === 'sunk') {
      html = `<span class="t">${fmtTime(e.time)}</span> <span class="sunk">${e.ship} sunk</span> (${e.reason})`;
    } else return;
    const row = el('div', 'row', html);
    this.logEl.prepend(row);
    while (this.logEl.children.length > 60) this.logEl.lastChild?.remove();
  }

  update(): void {
    const s = this.scene;
    const b = s.battle;
    const speeds = [1, 5, 10, 20];
    // Rebuild the controls only when they change, so buttons are not replaced mid-click; the clock updates in place.
    const controls =
      `<b>Steel Tide</b> <span class="sep">|</span> <span class="clock"></span> ` +
      `<button data-act="pause">${s.paused ? 'Resume' : 'Pause'}</button>` +
      speeds.map((v, i) => `<button data-act="speed" data-val="${i}" class="${!s.paused && s.speedIndex === i ? 'on' : ''}">${v}x</button>`).join('') +
      (s.returnTo ? `<span class="sep">|</span><button data-act="return">${b.winner ? 'Return' : 'Leave battle'}</button>` : '') +
      `<span class="help">Left-click select · Shift-click add · Right-click move or target · Wheel zoom · WASD pan · Space pause · H ammo</span>`;
    if (controls !== this.lastTop) {
      this.top.innerHTML = controls;
      this.clock = this.top.querySelector('.clock') as HTMLElement;
      this.lastTop = controls;
    }
    const time = fmtTime(b.time);
    if (this.clock.textContent !== time) this.clock.textContent = time;

    const panel = this.panelHtml(s.selectedShips());
    if (panel !== this.lastPanel) {
      this.panel.innerHTML = panel;
      this.lastPanel = panel;
    }

    if (b.winner) {
      this.banner.style.display = 'block';
      if (!this.banner.innerHTML) this.banner.innerHTML = `<h2>${b.winner === 'player' ? 'Victory' : 'Defeat'}</h2><button data-act="restart">Fight again</button>` +
        (s.returnTo ? `<button data-act="return">Return</button>` : '');
    } else if (this.banner.style.display !== 'none') {
      this.banner.style.display = 'none';
      this.banner.innerHTML = '';
    }
  }

  private panelHtml(ships: Ship[]): string {
    if (ships.length === 0) return '<div class="muted">No ship selected. Left-click one of your ships (blue).</div>';
    const b = this.scene.battle;
    return ships
      .map((sh) => {
        const d = sh.design;
        const t = b.get(sh.targetId);
        const bar = (v: number, m: number) => `<span class="bar"><span style="width:${Math.max(0, (v / m) * 100)}%"></span></span>`;
        const target = t
          ? `${t.name} at ${(distance(sh, t) / 1000).toFixed(1)} km · hit ${(hitChance(sh, t, mainCalibre(sh)) * 100).toFixed(0)}% per shell${sh.targetLockedByPlayer ? ' (ordered)' : ''}`
          : 'none';
        const throttle = [0, 0.25, 0.5, 0.75, 1]
          .map((v) => `<button data-act="throttle" data-val="${v}" class="${sh.speedOrder === v ? 'on' : ''}">${v === 0 ? 'Stop' : v * 100 + '%'}</button>`)
          .join('');
        const turrets = sh.turrets.map((tu) => `<span class="tur ${tu.disabled ? 'off' : ''}">${tu.barrels}×${tu.calibreMm}</span>`).join(' ');
        return `<div class="ship">
          <h3>${sh.name}</h3><div class="muted">${d.name} · ${d.tonnage.toLocaleString('en-CA')} t</div>
          <div>Speed ${(sh.speed / KNOT).toFixed(1)} kn</div><div class="btns">${throttle}</div>
          <div>Ammo <button data-act="ammo">${sh.shell}</button></div>
          <div>Target: ${target}</div>
          <div>Armour: belt ${d.armour.belt} · deck ${d.armour.deck} · turret ${d.armour.turret} mm</div>
          <div>Guns: ${turrets}</div>
          <div class="secs">Bow ${bar(sh.sections.bow.hp, sh.sections.bow.max)} Mid ${bar(sh.sections.mid.hp, sh.sections.mid.max)} Stern ${bar(sh.sections.stern.hp, sh.sections.stern.max)}</div>
          <div>Flooding ${sh.flooding.toFixed(0)}% · Fires ${sh.fires} · Engines ${(sh.engineFactor * 100).toFixed(0)}%</div>
        </div>`;
      })
      .join('');
  }
}
