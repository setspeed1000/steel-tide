// Gunnery and armour penetration maths. Units: mm, m, kg, m/s, degrees unless noted.

export type Plate = 'belt' | 'deck' | 'turret';
export type ShellType = 'AP' | 'HE';
export type HitOutcome = 'penetration' | 'overpen' | 'nonpen' | 'ricochet';

/** Default De Marre armour constant (good face-hardened steel, c. 1906). Higher = tougher armour. */
export const DEFAULT_K = 2200;

const DEG = Math.PI / 180;

/** Approximate AP shell mass from calibre (kg). 305 mm -> ~400 kg, 152 mm -> ~50 kg. */
export function shellMass(calibreMm: number): number {
  const cm = calibreMm / 10;
  return 0.0141 * cm * cm * cm;
}

/** Maximum gun range (m) by calibre. */
export function maxRange(calibreMm: number): number {
  return 5000 + calibreMm * 50;
}

/** Reload time (s) by calibre. 305 mm -> ~33 s, 152 mm -> ~10 s. */
export function reloadTime(calibreMm: number): number {
  return 2 + (calibreMm * calibreMm) / 3000;
}

/** Striking velocity after travelling `range` metres. Heavier shells keep their speed better. */
export function impactVelocity(muzzleVelocity: number, calibreMm: number, range: number): number {
  const decayLength = 40000 * Math.cbrt(shellMass(calibreMm) / 400);
  return muzzleVelocity * Math.exp(-range / decayLength);
}

/** Angle of fall (degrees from horizontal). Grows with range: ~45 deg at max range. */
export function fallAngle(calibreMm: number, range: number): number {
  const r = Math.min(1, range / maxRange(calibreMm));
  return 45 * r * r;
}

/** Shell flight time (s). */
export function flightTime(muzzleVelocity: number, calibreMm: number, range: number): number {
  const vAvg = (muzzleVelocity + impactVelocity(muzzleVelocity, calibreMm, range)) / 2;
  return range / vAvg;
}

/**
 * De Marre penetration (mm of vertical plate):
 *   t = (v * sqrt(m) / (K * d^0.75)) ^ (1/0.7), with t and d in decimetres.
 */
export function deMarrePenetration(velocity: number, massKg: number, calibreMm: number, K = DEFAULT_K): number {
  const dDm = calibreMm / 100;
  const tDm = Math.pow((velocity * Math.sqrt(massKg)) / (K * Math.pow(dDm, 0.75)), 1 / 0.7);
  return tDm * 100;
}

/**
 * Impact angle (degrees from the plate normal).
 * `horizontalAngle` is the angle between the shell's path and the belt normal, seen from above (0 = square-on broadside).
 */
export function impactAngle(plate: Plate, horizontalAngle: number, fall: number): number {
  if (plate === 'deck') {
    // Deck normal points up; a shell falling at `fall` deg strikes at (90 - fall) from normal.
    return 90 - fall;
  }
  const c = Math.cos(horizontalAngle * DEG) * Math.cos(fall * DEG);
  return Math.acos(Math.max(-1, Math.min(1, c))) / DEG;
}

export function effectiveThickness(thicknessMm: number, angleDeg: number): number {
  const c = Math.cos(Math.min(angleDeg, 89) * DEG);
  return thicknessMm / c;
}

/** Chance (0..1) of a ricochet given impact angle. None below 60 deg, certain at 80. */
export function ricochetChance(angleDeg: number): number {
  return Math.max(0, Math.min(1, (angleDeg - 60) / 20));
}

/** HE shells only defeat thin plate: roughly calibre / 6. */
export function hePenetration(calibreMm: number): number {
  return calibreMm / 6;
}

export interface HitInput {
  shell: ShellType;
  calibreMm: number;
  muzzleVelocity: number;
  range: number;
  plate: Plate;
  plateMm: number;
  horizontalAngle: number;
  K?: number;
  roll: number; // uniform 0..1, used for the ricochet check
}

export interface HitResult {
  outcome: HitOutcome;
  impactVelocity: number;
  fall: number;
  angle: number;
  penetration: number;
  effective: number;
}

export function resolveHit(h: HitInput): HitResult {
  const v = impactVelocity(h.muzzleVelocity, h.calibreMm, h.range);
  const fall = fallAngle(h.calibreMm, h.range);
  const angle = impactAngle(h.plate, h.horizontalAngle, fall);
  const effective = effectiveThickness(h.plateMm, angle);
  const penetration =
    h.shell === 'AP' ? deMarrePenetration(v, shellMass(h.calibreMm), h.calibreMm, h.K) : hePenetration(h.calibreMm);

  let outcome: HitOutcome;
  if (h.shell === 'AP' && h.roll < ricochetChance(angle)) outcome = 'ricochet';
  else if (penetration < effective) outcome = 'nonpen';
  else if (h.shell === 'AP' && penetration > effective * 2.5 && h.plateMm < h.calibreMm / 4) outcome = 'overpen';
  else outcome = 'penetration';

  return { outcome, impactVelocity: v, fall, angle, penetration, effective };
}

/** Base hit chance per shell, before modifiers. ~39% at 5 km, ~17% at 10 km, ~7% at 15 km. */
export function baseHitChance(range: number): number {
  return Math.min(0.9, 0.9 * Math.exp(-range / 6000));
}
