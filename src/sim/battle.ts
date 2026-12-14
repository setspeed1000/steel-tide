import {
  baseHitChance,
  flightTime,
  maxRange,
  reloadTime,
  resolveHit,
  shellMass,
  fallAngle,
  type Plate,
} from './ballistics';
import { mulberry32, type Rng } from './rng';
import { KNOT, type BattleEvent, type SectionName, type Shell, type Ship, type ShipDesign, type Side } from './types';

export const MAP_W = 40000;
export const MAP_H = 26000;

const DEG = Math.PI / 180;

export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export function createShip(id: number, name: string, side: Side, design: ShipDesign, x: number, y: number, headingDeg: number): Ship {
  const total = design.tonnage * 0.2;
  return {
    id,
    name,
    side,
    design,
    x,
    y,
    heading: headingDeg * DEG,
    speed: design.maxSpeedKn * KNOT * 0.75,
    speedOrder: 0.75,
    order: { kind: 'hold' },
    targetId: null,
    targetLockedByPlayer: false,
    rangingTime: 0,
    shell: 'AP',
    turrets: design.turrets.map((t) => ({ ...t, reload: reloadTime(t.calibreMm) * (((id * 7 + t.position * 13) % 1 + 1) % 1), disabled: false })),
    sections: {
      bow: { hp: total * 0.25, max: total * 0.25 },
      mid: { hp: total * 0.5, max: total * 0.5 },
      stern: { hp: total * 0.25, max: total * 0.25 },
    },
    flooding: 0,
    fires: 0,
    engineFactor: 1,
    sunk: false,
  };
}

export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function bearing(from: { x: number; y: number }, to: { x: number; y: number }): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** Can this turret bear on a target at the given relative bearing (radians, 0 = dead ahead)? */
export function turretCanBear(position: number, relBearing: number): boolean {
  const rel = Math.abs(wrapAngle(relBearing)) / DEG;
  if (position > 0.05) return rel < 150; // forward turret: blind astern
  if (position < -0.05) return rel > 30; // aft turret: blind ahead
  return rel > 30 && rel < 150; // amidships: broadside only
}

/** Main battery = largest calibre on the ship. */
export function mainCalibre(ship: Ship): number {
  return Math.max(...ship.design.turrets.map((t) => t.calibreMm));
}

export function hitChance(firer: Ship, target: Ship, calibreMm: number): number {
  const r = distance(firer, target);
  if (r > maxRange(calibreMm)) return 0;
  const size = 0.6 + 0.4 * (target.design.lengthM / 180);
  const targetSpeed = 1 - target.speed / KNOT / 100;
  const ownSpeed = 1 - firer.speed / KNOT / 120;
  const ranging = 0.4 + Math.min(1, firer.rangingTime / 60) * 0.8;
  return Math.max(0, Math.min(0.95, baseHitChance(r) * size * targetSpeed * ownSpeed * ranging));
}

export class Battle {
  ships: Ship[] = [];
  shells: Shell[] = [];
  time = 0;
  rng: Rng;
  winner: Side | null = null;
  /** Sides steered by the AI. The player side joins this for auto-resolve. */
  aiSides = new Set<Side>(['enemy']);
  private pending: BattleEvent[] = [];

  constructor(seed = Date.now()) {
    this.rng = mulberry32(seed);
  }

  add(ship: Ship): Ship {
    this.ships.push(ship);
    return ship;
  }

  get(id: number | null): Ship | undefined {
    return id == null ? undefined : this.ships.find((s) => s.id === id);
  }

  alive(side?: Side): Ship[] {
    return this.ships.filter((s) => !s.sunk && (side == null || s.side === side));
  }

  /** Drain events produced since the last call. */
  takeEvents(): BattleEvent[] {
    const e = this.pending;
    this.pending = [];
    return e;
  }

  step(dt: number): void {
    if (this.winner) return;
    this.time += dt;
    for (const s of this.alive()) {
      if (this.aiSides.has(s.side)) this.enemyAi(s);
      this.pickTarget(s);
      this.move(s, dt);
      this.fire(s, dt);
      this.damageOverTime(s, dt);
    }
    this.updateShells(dt);
    if (this.alive('enemy').length === 0) this.winner = 'player';
    else if (this.alive('player').length === 0) this.winner = 'enemy';
  }

  // --- movement -------------------------------------------------------------

  private move(s: Ship, dt: number): void {
    const d = s.design;
    let desired = s.heading;
    if (s.order.kind === 'move') {
      if (distance(s, s.order) < 400) s.order = { kind: 'hold' };
      else desired = bearing(s, s.order);
    }
    // keep away from the map edge
    const margin = 1500;
    if (s.x < margin || s.x > MAP_W - margin || s.y < margin || s.y > MAP_H - margin) {
      desired = bearing(s, { x: MAP_W / 2, y: MAP_H / 2 });
    }
    const maxV = d.maxSpeedKn * KNOT * s.engineFactor * (1 - s.flooding / 250);
    const targetV = maxV * s.speedOrder;
    const accel = 0.08 * (1 - d.tonnage / 80000);
    s.speed += Math.sign(targetV - s.speed) * Math.min(Math.abs(targetV - s.speed), accel * dt);

    const turnRate = d.turnRateDeg * DEG * Math.max(0.3, s.speed / (d.maxSpeedKn * KNOT));
    const diff = wrapAngle(desired - s.heading);
    s.heading = wrapAngle(s.heading + Math.sign(diff) * Math.min(Math.abs(diff), turnRate * dt));

    s.x += Math.cos(s.heading) * s.speed * dt;
    s.y += Math.sin(s.heading) * s.speed * dt;
    s.x = Math.max(0, Math.min(MAP_W, s.x));
    s.y = Math.max(0, Math.min(MAP_H, s.y));
  }

  // --- targeting and AI -----------------------------------------------------

  private pickTarget(s: Ship): void {
    const current = this.get(s.targetId);
    if (current && !current.sunk && (s.targetLockedByPlayer || distance(s, current) < maxRange(mainCalibre(s)))) return;
    const prev = s.targetId;
    s.targetLockedByPlayer = false;
    const foes = this.alive(s.side === 'player' ? 'enemy' : 'player');
    let best: Ship | null = null;
    let bestD = Infinity;
    for (const f of foes) {
      const dd = distance(s, f);
      if (dd < bestD) {
        bestD = dd;
        best = f;
      }
    }
    s.targetId = best ? best.id : null;
    if (s.targetId !== prev) s.rangingTime = 0;
  }

  setTarget(s: Ship, target: Ship): void {
    if (s.targetId !== target.id) s.rangingTime = 0;
    s.targetId = target.id;
    s.targetLockedByPlayer = true;
  }

  private enemyAi(s: Ship): void {
    const t = this.get(s.targetId);
    if (!t) return;
    const r = distance(s, t);
    const preferred = s.design.hull === 'battleship' || s.design.hull === 'battlecruiser' ? 13000 : 10000;
    const b = bearing(s, t);
    // broadside heading on whichever side is closer to our current course
    const left = wrapAngle(b + Math.PI / 2);
    const right = wrapAngle(b - Math.PI / 2);
    let h = Math.abs(wrapAngle(left - s.heading)) < Math.abs(wrapAngle(right - s.heading)) ? left : right;
    // bend toward or away from the target to hold preferred range (up to 50 deg)
    const err = Math.max(-1, Math.min(1, (r - preferred) / preferred));
    const towards = wrapAngle(b - h);
    h = wrapAngle(h + Math.sign(towards) * err * 50 * DEG);
    const lead = 3000;
    s.order = { kind: 'move', x: s.x + Math.cos(h) * lead, y: s.y + Math.sin(h) * lead };
    s.speedOrder = 1;
  }

  // --- gunnery --------------------------------------------------------------

  private fire(s: Ship, dt: number): void {
    const t = this.get(s.targetId);
    if (!t || t.sunk) return;
    s.rangingTime += dt;
    const r = distance(s, t);
    const rel = wrapAngle(bearing(s, t) - s.heading);
    for (const tur of s.turrets) {
      if (tur.disabled) continue;
      tur.reload -= dt;
      if (tur.reload > 0) continue;
      if (r > maxRange(tur.calibreMm) || !turretCanBear(tur.position, rel)) {
        tur.reload = 0;
        continue;
      }
      tur.reload = reloadTime(tur.calibreMm);
      const p = hitChance(s, t, tur.calibreMm);
      const ox = s.x + Math.cos(s.heading) * tur.position * s.design.lengthM;
      const oy = s.y + Math.sin(s.heading) * tur.position * s.design.lengthM;
      for (let i = 0; i < tur.barrels; i++) {
        const willHit = this.rng() < p;
        const flight = flightTime(s.design.muzzleVelocity, tur.calibreMm, r);
        // aim at predicted position
        const px = t.x + Math.cos(t.heading) * t.speed * flight;
        const py = t.y + Math.sin(t.heading) * t.speed * flight;
        const spread = willHit ? 0 : 150 + r * 0.02;
        const ang = this.rng() * Math.PI * 2;
        const dist = willHit ? 0 : spread * (0.4 + this.rng() * 0.6);
        this.shells.push({
          firerId: s.id,
          targetId: t.id,
          calibreMm: tur.calibreMm,
          shell: s.shell,
          muzzleVelocity: s.design.muzzleVelocity,
          range: r,
          fromX: ox,
          fromY: oy,
          toX: px + Math.cos(ang) * dist,
          toY: py + Math.sin(ang) * dist,
          willHit,
          t: 0,
          flight,
        });
      }
    }
  }

  private updateShells(dt: number): void {
    const remaining: Shell[] = [];
    for (const sh of this.shells) {
      sh.t += dt;
      if (sh.t < sh.flight) {
        remaining.push(sh);
        continue;
      }
      const target = this.get(sh.targetId);
      if (sh.willHit && target && !target.sunk) this.applyHit(sh, target);
      else this.pending.push({ kind: 'splash', x: sh.toX, y: sh.toY, calibreMm: sh.calibreMm });
    }
    this.shells = remaining;
  }

  private choosePlate(calibreMm: number, range: number): Plate {
    const fall = fallAngle(calibreMm, range);
    const pTurret = 0.12;
    const pDeck = 0.05 + (fall / 45) * 0.7;
    const roll = this.rng();
    if (roll < pTurret) return 'turret';
    if (roll < pTurret + pDeck) return 'deck';
    return 'belt';
  }

  private chooseSection(plate: Plate): SectionName {
    const roll = this.rng();
    const midShare = plate === 'deck' ? 0.6 : 0.5;
    if (roll < midShare) return 'mid';
    return roll < midShare + (1 - midShare) / 2 ? 'bow' : 'stern';
  }

  applyHit(sh: Shell, t: Ship): void {
    const firer = this.get(sh.firerId);
    const plate = this.choosePlate(sh.calibreMm, sh.range);
    const fromFirer = firer ? bearing(t, firer) : t.heading + Math.PI / 2;
    const rel = Math.abs(wrapAngle(fromFirer - t.heading)) / DEG; // 0..180
    const horizontal = Math.abs(90 - rel);
    const res = resolveHit({
      shell: sh.shell,
      calibreMm: sh.calibreMm,
      muzzleVelocity: sh.muzzleVelocity,
      range: sh.range,
      plate,
      plateMm: t.design.armour[plate],
      horizontalAngle: horizontal,
      K: t.design.armourK,
      roll: this.rng(),
    });

    const m = shellMass(sh.calibreMm);
    let damage = 0;
    let extra: string | undefined;
    const section: SectionName = this.chooseSection(plate);
    const penetrated = res.outcome === 'penetration' || res.outcome === 'overpen';

    if (sh.shell === 'AP') {
      damage = res.outcome === 'penetration' ? m : res.outcome === 'overpen' ? 0.3 * m : res.outcome === 'nonpen' ? 0.05 * m : 0;
    } else {
      damage = penetrated ? 0.5 * m : 0.15 * m;
      if (this.rng() < (penetrated ? 0.3 : 0.15)) {
        t.fires += 1;
        extra = 'fire started';
      }
    }

    if (plate === 'turret' && res.outcome === 'penetration') {
      const live = t.turrets.filter((x) => !x.disabled);
      if (live.length) {
        live[Math.floor(this.rng() * live.length)].disabled = true;
        extra = 'turret knocked out';
      }
      if (sh.calibreMm >= 200 && this.rng() < 0.04) this.sink(t, 'magazine explosion (turret flash)');
    }
    if (plate === 'belt' && penetrated) {
      t.flooding += (m / t.design.tonnage) * 375 * (res.outcome === 'overpen' ? 0.5 : 1);
    }
    if (section === 'mid' && res.outcome === 'penetration' && plate !== 'turret') {
      if (this.rng() < 0.15) {
        t.engineFactor = Math.max(0.3, t.engineFactor * 0.75);
        extra = 'engine damaged';
      }
      if (sh.calibreMm >= 200 && this.rng() < 0.02) this.sink(t, 'magazine explosion');
    }

    this.damageSection(t, plate === 'turret' ? 'mid' : section, plate === 'turret' ? damage * 0.5 : damage);

    this.pending.push({
      kind: 'hit',
      time: this.time,
      firer: firer?.name ?? '?',
      target: t.name,
      x: t.x,
      y: t.y,
      calibreMm: sh.calibreMm,
      shell: sh.shell,
      plate,
      section: plate === 'turret' ? 'turret' : section,
      outcome: res.outcome,
      penetration: res.penetration,
      effective: res.effective,
      angle: res.angle,
      range: sh.range,
      damage,
      extra,
    });
    this.checkSinking(t);
  }

  private damageSection(t: Ship, section: SectionName, dmg: number): void {
    const sec = t.sections[section];
    const before = sec.hp;
    sec.hp = Math.max(0, sec.hp - dmg);
    const overflow = dmg - before;
    if (before > 0 && sec.hp === 0 && section !== 'mid') {
      t.flooding += 25;
      t.engineFactor *= 0.8;
    }
    if (overflow > 0 && section !== 'mid') this.damageSection(t, 'mid', overflow);
  }

  private damageOverTime(s: Ship, dt: number): void {
    if (s.fires > 0) {
      this.damageSection(s, 'mid', 2 * s.fires * dt);
      for (let i = 0; i < s.fires; i++) if (this.rng() < 0.01 * dt) s.fires--;
    }
    s.flooding += s.flooding < 50 ? -0.03 * dt : 0.02 * dt;
    s.flooding = Math.max(0, s.flooding);
    this.checkSinking(s);
  }

  private checkSinking(s: Ship): void {
    if (s.sunk) return;
    if (s.flooding >= 100) this.sink(s, 'flooding');
    else if (s.sections.mid.hp <= 0) this.sink(s, 'structural failure');
  }

  private sink(s: Ship, reason: string): void {
    if (s.sunk) return;
    s.sunk = true;
    s.sinkReason = reason;
    s.speed = 0;
    this.pending.push({ kind: 'sunk', time: this.time, ship: s.name, side: s.side, reason, x: s.x, y: s.y });
  }
}
