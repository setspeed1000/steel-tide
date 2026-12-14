import Phaser from 'phaser';
import { Battle, MAP_H, MAP_W, mainCalibre } from '../sim/battle';
import { maxRange } from '../sim/ballistics';
import { createBattle, createSkirmish, summariseBattle, type BattleSetup } from '../sim/scenario';
import type { BattleEvent, Ship } from '../sim/types';
import { Hud } from '../ui/hud';

const M_PER_PX = 20; // world metres per pixel at zoom 1
const SHIP_SCALE = 5; // ships drawn larger than true scale so they stay readable
const SPEEDS = [1, 5, 10, 20];

const COLOURS = {
  sea: 0x0d2b45,
  grid: 0x1b4060,
  player: 0x7fd1ff,
  enemy: 0xff7a6b,
  sunk: 0x55606a,
  select: 0xffe066,
  waypoint: 0x9be89b,
  shell: 0xfff2b0,
};

interface Splash { x: number; y: number; r: number; life: number }

/** Scene data accepted by BattleScene. With no setup it runs the prototype skirmish. */
export interface BattleSceneData {
  setup?: BattleSetup;
  /** Scene key to return to when the battle ends; it receives { battleResult }. */
  returnTo?: string;
  seed?: number;
}

export class BattleScene extends Phaser.Scene {
  battle!: Battle;
  hud!: Hud;
  gfx!: Phaser.GameObjects.Graphics;
  selected = new Set<number>();
  paused = false;
  speedIndex = 1;
  splashes: Splash[] = [];
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private data_: BattleSceneData = {};

  constructor() {
    super('battle');
  }

  init(data?: BattleSceneData): void {
    this.data_ = { setup: data?.setup, returnTo: data?.returnTo, seed: data?.seed };
  }

  get returnTo(): string | undefined {
    return this.data_.returnTo;
  }

  create(): void {
    const { setup, seed } = this.data_;
    this.battle = setup ? createBattle(setup, seed) : createSkirmish(seed);
    const first = this.battle.ships.find((s) => s.side === 'player');
    this.selected = new Set(first ? [first.id] : []);
    this.splashes = [];
    this.paused = false;
    this.cameras.main.setBackgroundColor(COLOURS.sea);
    this.cameras.main.setBounds(-200, -200, MAP_W / M_PER_PX + 400, MAP_H / M_PER_PX + 400);
    this.fitCamera();
    const onResize = () => this.fitCamera();
    this.scale.on('resize', onResize);

    this.drawGrid();
    this.gfx = this.add.graphics();

    this.hud?.destroy();
    this.hud = new Hud(this);
    this.events.once('shutdown', () => {
      this.hud.destroy();
      this.scale.off('resize', onResize);
    });

    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointer(p));
    this.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      const cam = this.cameras.main;
      const before = cam.getWorldPoint(p.x, p.y);
      cam.setZoom(Phaser.Math.Clamp(cam.zoom * (dy > 0 ? 0.88 : 1.12), 0.3, 6));
      const after = cam.getWorldPoint(p.x, p.y);
      cam.scrollX += before.x - after.x;
      cam.scrollY += before.y - after.y;
    });

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT') as Record<string, Phaser.Input.Keyboard.Key>;
    kb.on('keydown-SPACE', () => this.togglePause());
    kb.on('keydown-ONE', () => this.setSpeedIndex(0));
    kb.on('keydown-TWO', () => this.setSpeedIndex(1));
    kb.on('keydown-THREE', () => this.setSpeedIndex(2));
    kb.on('keydown-FOUR', () => this.setSpeedIndex(3));
    kb.on('keydown-H', () => this.toggleAmmo());
  }

  // --- coordinate helpers ---------------------------------------------------
  toScreen(x: number, y: number): { x: number; y: number } {
    return { x: x / M_PER_PX, y: (MAP_H - y) / M_PER_PX };
  }
  toWorld(px: number, py: number): { x: number; y: number } {
    return { x: px * M_PER_PX, y: MAP_H - py * M_PER_PX };
  }

  private fitCamera(): void {
    const cam = this.cameras.main;
    const z = Math.min(this.scale.width / (MAP_W / M_PER_PX), this.scale.height / (MAP_H / M_PER_PX)) * 0.95;
    cam.setZoom(z);
    cam.centerOn(MAP_W / M_PER_PX / 2, MAP_H / M_PER_PX / 2);
  }

  private drawGrid(): void {
    const g = this.add.graphics();
    g.lineStyle(1, COLOURS.grid, 1);
    const w = MAP_W / M_PER_PX;
    const h = MAP_H / M_PER_PX;
    for (let km = 0; km <= MAP_W / 1000; km += 5) {
      const x = (km * 1000) / M_PER_PX;
      g.lineBetween(x, 0, x, h);
      this.add.text(x + 3, 3, `${km} km`, { fontSize: '11px', color: '#4f7899' });
    }
    for (let km = 0; km <= MAP_H / 1000; km += 5) {
      const y = h - (km * 1000) / M_PER_PX;
      g.lineBetween(0, y, w, y);
    }
    g.lineStyle(2, 0x2f6a95, 1).strokeRect(0, 0, w, h);
  }

  // --- controls -------------------------------------------------------------
  togglePause(): void {
    this.paused = !this.paused;
  }
  setSpeedIndex(i: number): void {
    this.speedIndex = i;
    this.paused = false;
  }
  get timeScale(): number {
    return SPEEDS[this.speedIndex];
  }
  toggleAmmo(): void {
    for (const s of this.selectedShips()) s.shell = s.shell === 'AP' ? 'HE' : 'AP';
  }
  setSpeedOrder(v: number): void {
    for (const s of this.selectedShips()) s.speedOrder = v;
  }
  selectedShips(): Ship[] {
    return [...this.selected].map((id) => this.battle.get(id)).filter((s): s is Ship => !!s && !s.sunk);
  }
  restart(): void {
    this.scene.restart(this.data_);
  }
  /** Leave the battle and hand the result to the calling scene. */
  finish(): void {
    if (!this.data_.returnTo) return;
    this.scene.start(this.data_.returnTo, { battleResult: summariseBattle(this.battle) });
  }

  private shipAt(wx: number, wy: number): Ship | undefined {
    const pickRadius = 25 * M_PER_PX / Math.max(1, this.cameras.main.zoom);
    let best: Ship | undefined;
    let bestD = Infinity;
    for (const s of this.battle.alive()) {
      const d = Math.hypot(s.x - wx, s.y - wy);
      if (d < Math.max(pickRadius, (s.design.lengthM * SHIP_SCALE) / 2) && d < bestD) {
        best = s;
        bestD = d;
      }
    }
    return best;
  }

  private onPointer(p: Phaser.Input.Pointer): void {
    if ((p.event.target as HTMLElement | null)?.tagName !== 'CANVAS') return;
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    const w = this.toWorld(wp.x, wp.y);
    const ship = this.shipAt(w.x, w.y);
    if (p.rightButtonDown()) {
      for (const s of this.selectedShips()) {
        if (ship && ship.side === 'enemy') this.battle.setTarget(s, ship);
        else s.order = { kind: 'move', x: w.x, y: w.y };
      }
      return;
    }
    const additive = p.event.shiftKey;
    if (ship && ship.side === 'player') {
      if (!additive) this.selected.clear();
      if (additive && this.selected.has(ship.id)) this.selected.delete(ship.id);
      else this.selected.add(ship.id);
    } else if (!additive) {
      this.selected.clear();
    }
  }

  // --- loop -----------------------------------------------------------------
  update(_t: number, deltaMs: number): void {
    this.panCamera(deltaMs / 1000);
    const dt = Math.min(deltaMs / 1000, 0.1);
    if (!this.paused && !this.battle.winner) {
      let simT = dt * this.timeScale;
      while (simT > 0) {
        const step = Math.min(0.1, simT);
        this.battle.step(step);
        simT -= step;
      }
      for (const e of this.battle.takeEvents()) this.onEvent(e);
      for (const sp of this.splashes) sp.life -= dt * this.timeScale;
      this.splashes = this.splashes.filter((s) => s.life > 0);
    }
    this.render();
    this.hud.update();
  }

  private panCamera(dt: number): void {
    const cam = this.cameras.main;
    const v = (600 * dt) / cam.zoom;
    const k = this.keys;
    if (k.A.isDown || k.LEFT.isDown) cam.scrollX -= v;
    if (k.D.isDown || k.RIGHT.isDown) cam.scrollX += v;
    if (k.W.isDown || k.UP.isDown) cam.scrollY -= v;
    if (k.S.isDown || k.DOWN.isDown) cam.scrollY += v;
  }

  private onEvent(e: BattleEvent): void {
    if (e.kind === 'splash') {
      this.splashes.push({ x: e.x, y: e.y, r: 2 + e.calibreMm / 60, life: 6 });
      return;
    }
    this.hud.log(e);
    const p = this.toScreen(e.x, e.y);
    if (e.kind === 'hit') {
      const label: Record<string, [string, string]> = {
        penetration: ['Penetrated', '#ffd166'],
        overpen: ['Overpen', '#c0c0c0'],
        nonpen: ['Bounced', '#8ab4f8'],
        ricochet: ['Ricochet', '#8ab4f8'],
      };
      const [txt, col] = label[e.outcome] ?? [e.outcome, '#fff'];
      this.floatText(p.x, p.y, txt, col);
    } else if (e.kind === 'sunk') {
      this.floatText(p.x, p.y, `${e.ship} sunk`, '#ff5555', 3000);
    }
  }

  private floatText(x: number, y: number, txt: string, colour: string, ms = 1600): void {
    const zoom = this.cameras.main.zoom;
    const t = this.add
      .text(x, y - 10, txt, { fontSize: `${Math.round(13 / zoom)}px`, color: colour, fontStyle: 'bold', stroke: '#000', strokeThickness: 3 / zoom })
      .setOrigin(0.5, 1);
    this.tweens.add({ targets: t, y: y - 40 / zoom, alpha: 0, duration: ms, onComplete: () => t.destroy() });
  }

  private render(): void {
    const g = this.gfx;
    const zoom = this.cameras.main.zoom;
    const lw = 1.5 / zoom;
    g.clear();

    // splashes
    for (const sp of this.splashes) {
      const p = this.toScreen(sp.x, sp.y);
      g.lineStyle(lw, 0xffffff, Math.min(1, sp.life / 3));
      g.strokeCircle(p.x, p.y, sp.r + (6 - sp.life) * 0.8);
    }

    // shells in flight
    g.fillStyle(COLOURS.shell, 1);
    for (const sh of this.battle.shells) {
      const f = sh.t / sh.flight;
      const p = this.toScreen(sh.fromX + (sh.toX - sh.fromX) * f, sh.fromY + (sh.toY - sh.fromY) * f);
      g.fillCircle(p.x, p.y, Math.max(1, sh.calibreMm / 150) / Math.sqrt(zoom));
    }

    // orders, target lines, range rings for selected ships
    for (const s of this.selectedShips()) {
      const p = this.toScreen(s.x, s.y);
      g.lineStyle(lw, COLOURS.select, 0.25);
      g.strokeCircle(p.x, p.y, maxRange(mainCalibre(s)) / M_PER_PX);
      if (s.order.kind === 'move') {
        const w = this.toScreen(s.order.x, s.order.y);
        g.lineStyle(lw, COLOURS.waypoint, 0.8).lineBetween(p.x, p.y, w.x, w.y);
        g.strokeCircle(w.x, w.y, 5 / zoom);
      }
      const t = this.battle.get(s.targetId);
      if (t && !t.sunk) {
        const tp = this.toScreen(t.x, t.y);
        g.lineStyle(lw, COLOURS.enemy, s.targetLockedByPlayer ? 0.8 : 0.35).lineBetween(p.x, p.y, tp.x, tp.y);
      }
    }

    // ships
    for (const s of this.battle.ships) {
      const p = this.toScreen(s.x, s.y);
      const len = (s.design.lengthM * SHIP_SCALE) / M_PER_PX;
      const beam = Math.max(3, (s.design.beamM * SHIP_SCALE * 1.4) / M_PER_PX);
      const rot = -s.heading;
      const pts = [
        [len / 2, 0],
        [len * 0.3, -beam / 2],
        [-len / 2, -beam / 2],
        [-len / 2, beam / 2],
        [len * 0.3, beam / 2],
      ].map(([x, y]) => ({
        x: p.x + x * Math.cos(rot) - y * Math.sin(rot),
        y: p.y + x * Math.sin(rot) + y * Math.cos(rot),
      }));
      const col = s.sunk ? COLOURS.sunk : s.side === 'player' ? COLOURS.player : COLOURS.enemy;
      g.fillStyle(col, s.sunk ? 0.5 : 1).fillPoints(pts, true);
      // turrets
      if (!s.sunk) {
        for (const t of s.turrets) {
          const tx = p.x + t.position * len * Math.cos(rot);
          const ty = p.y + t.position * len * Math.sin(rot);
          g.fillStyle(t.disabled ? 0x333333 : 0x1d2733, 1).fillCircle(tx, ty, Math.max(1.2, beam * 0.28));
        }
        if (s.fires > 0) g.fillStyle(0xff9f1c, 0.9).fillCircle(p.x, p.y, beam * 0.35);
      }
      if (this.selected.has(s.id) && !s.sunk) {
        g.lineStyle(lw, COLOURS.select, 1).strokeCircle(p.x, p.y, len * 0.65);
      }
    }
  }
}
