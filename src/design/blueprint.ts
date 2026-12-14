// Ship design model shared by the designer, the battle and the campaign.
// A Blueprint is the editable spec; toShipDesign() turns it into the battle-ready ShipDesign.

import { DEFAULT_K, deMarrePenetration, fallAngle, impactVelocity, maxRange, reloadTime, resolveHit, shellMass } from '../sim/ballistics';
import type { HullType, ShipDesign } from '../sim/types';
import { CALIBRES, getHull, HULLS, type HullSpec } from './hulls';

export interface GunChoice {
  calibreMm: number;
  barrels: number;
}

export interface Blueprint {
  hullId: HullType;
  name: string;
  /** One entry per hull slot, in hull order; null = slot left empty. */
  slots: (GunChoice | null)[];
  armour: { belt: number; deck: number; turret: number };
  speedKn: number;
}

/** Research caps a campaign nation may impose. Same shape as the campaign's TechLimits. */
export interface DesignLimits {
  year: number;
  hulls: HullType[];
  maxCalibreMm: number;
  armourK: number;
  maxSpeedKn: number;
}

export interface WeightBreakdown {
  structure: number;
  fittings: number;
  machinery: number;
  guns: number;
  belt: number;
  deck: number;
  turretArmour: number;
  total: number;
}

export interface DesignStats {
  weights: WeightBreakdown;
  displacement: number;
  /** Tonnes left over (negative = overweight). */
  spareTonnes: number;
  shaftHp: number;
  cost: number;
  budget: number;
  buildMonths: number;
  /** Top weight as a share of displacement, and the hull's limit. */
  topWeight: number;
  stabilityLimit: number;
  speedKn: number;
  turnRateDeg: number;
  barrels: number;
  mainCalibreMm: number;
  /** Weight of shells fired per minute by all guns on a broadside (kg). */
  broadsideKgPerMin: number;
  /** Main-gun AP penetration (mm vertical plate) at 10 km. */
  mainPen10km: number;
  /** Largest offered calibre the belt stops square-on at 10 km (0 = none). */
  beltStopsCalibre: number;
  /** Largest offered calibre the deck stops at long range (0 = none). */
  deckStopsCalibre: number;
  /** 0..100 beginner-friendly ratings. */
  rating: { speed: number; firepower: number; protection: number };
}

const STEEL = 7.85; // t per m^3
const BARREL_FACTOR = [0, 1, 1.85, 2.6, 3.3];
const COST_PER_T = { hull: 250, machinery: 600, guns: 900, armour: 700 }; // currency units per tonne
/** Test ranges: belt at 10 km (or closer for short-ranged guns), deck near each gun's maximum range where shells plunge. */
const beltTestRange = (c: number) => Math.min(10000, 0.7 * maxRange(c));
const deckTestRange = (c: number) => 0.85 * maxRange(c);

// --- weights -----------------------------------------------------------------

export function shaftHorsepower(hull: HullSpec, speedKn: number): number {
  return (Math.pow(hull.displacement, 2 / 3) * Math.pow(speedKn, 3)) / hull.admiraltyC;
}

/** Weight of one turret or mount without armour (t). 305 mm twin is about 460 t. */
export function mountWeight(g: GunChoice): number {
  return 250 * Math.pow(g.calibreMm / 305, 3) * BARREL_FACTOR[g.barrels];
}

/** Armour weight for one turret and its barbette (t). */
export function turretArmourWeight(g: GunChoice, thicknessMm: number): number {
  const area = 150 * (g.calibreMm / 305) * (0.6 + 0.2 * g.barrels);
  return area * (thicknessMm / 1000) * STEEL;
}

export function computeWeights(bp: Blueprint): WeightBreakdown {
  const h = getHull(bp.hullId);
  const guns = filled(bp);
  const citadel = h.lengthM * h.citadelFraction;
  const w = {
    structure: h.displacement * h.structureFraction,
    fittings: h.displacement * h.fittingsFraction,
    machinery: shaftHorsepower(h, bp.speedKn) / h.shpPerTonne,
    guns: guns.reduce((a, g) => a + mountWeight(g), 0),
    belt: 2 * citadel * h.beltHeightM * (bp.armour.belt / 1000) * STEEL,
    deck: citadel * h.beamM * 0.9 * (bp.armour.deck / 1000) * STEEL,
    turretArmour: guns.reduce((a, g) => a + turretArmourWeight(g, bp.armour.turret), 0),
    total: 0,
  };
  w.total = w.structure + w.fittings + w.machinery + w.guns + w.belt + w.deck + w.turretArmour;
  return w;
}

function filled(bp: Blueprint): GunChoice[] {
  return bp.slots.filter((s): s is GunChoice => !!s && s.barrels > 0);
}

// --- cost and build time -----------------------------------------------------

export function blueprintCost(bp: Blueprint): number {
  const w = computeWeights(bp);
  const units =
    (w.structure + w.fittings) * COST_PER_T.hull +
    w.machinery * COST_PER_T.machinery +
    w.guns * COST_PER_T.guns +
    (w.belt + w.deck + w.turretArmour) * COST_PER_T.armour;
  return units / 1e6;
}

/** Cost in millions. Uses the blueprint when present, otherwise an estimate from hull and tonnage. */
export function designCost(d: ShipDesign): number {
  if (d.blueprint) return blueprintCost(d.blueprint);
  return (d.tonnage * 420) / 1e6;
}

/** Months to build. */
export function buildMonths(d: ShipDesign): number {
  return Math.round(6 + d.tonnage / 1500);
}

// --- combat stats ------------------------------------------------------------

export function muzzleVelocityFor(calibreMm: number): number {
  return calibreMm <= 152 ? 850 : 820;
}

/** Largest offered calibre whose AP shell fails against the plate at its test range (square-on). */
function largestStopped(plate: 'belt' | 'deck', mm: number, K: number): number {
  let best = 0;
  for (const c of CALIBRES) {
    const range = plate === 'belt' ? beltTestRange(c) : deckTestRange(c);
    const r = resolveHit({ shell: 'AP', calibreMm: c, muzzleVelocity: muzzleVelocityFor(c), range, plate, plateMm: mm, horizontalAngle: 0, K, roll: 1 });
    if (r.outcome === 'nonpen') best = c;
    else break;
  }
  return best;
}

export function computeStats(bp: Blueprint, limits?: DesignLimits): DesignStats {
  const h = getHull(bp.hullId);
  const K = limits?.armourK ?? DEFAULT_K;
  const weights = computeWeights(bp);
  const guns = filled(bp);
  const main = guns.length ? Math.max(...guns.map((g) => g.calibreMm)) : 0;
  const broadside = guns.reduce((a, g) => a + g.barrels * shellMass(g.calibreMm) * (60 / reloadTime(g.calibreMm)), 0);
  const pen = main ? deMarrePenetration(impactVelocity(muzzleVelocityFor(main), main, 10000), shellMass(main), main) : 0;
  const top = weights.guns + weights.turretArmour + weights.deck * 0.5;
  const beltStops = largestStopped('belt', bp.armour.belt, K);
  const deckStops = largestStopped('deck', bp.armour.deck, K);
  const cost = blueprintCost(bp);
  const clamp = (v: number) => Math.round(Math.max(0, Math.min(100, v)));
  return {
    weights,
    displacement: h.displacement,
    spareTonnes: h.displacement - weights.total,
    shaftHp: shaftHorsepower(h, bp.speedKn),
    cost,
    budget: h.budget,
    buildMonths: buildMonths({ tonnage: h.displacement } as ShipDesign),
    topWeight: top / h.displacement,
    stabilityLimit: h.stabilityLimit,
    speedKn: bp.speedKn,
    turnRateDeg: h.turnRateDeg,
    barrels: guns.reduce((a, g) => a + g.barrels, 0),
    mainCalibreMm: main,
    broadsideKgPerMin: broadside,
    mainPen10km: pen,
    beltStopsCalibre: beltStops,
    deckStopsCalibre: deckStops,
    rating: {
      speed: clamp(((bp.speedKn - 14) / (36 - 14)) * 100),
      firepower: clamp((broadside / 9000) * 100),
      protection: clamp(((CALIBRES.indexOf(beltStops) + 1) / CALIBRES.length) * 70 + (bp.armour.deck / 120) * 30),
    },
  };
}

// --- validation --------------------------------------------------------------

export interface ValidationIssue {
  field: string;
  message: string;
}

export function validate(bp: Blueprint, limits?: DesignLimits, budget?: number): ValidationIssue[] {
  const h = getHull(bp.hullId);
  const issues: ValidationIssue[] = [];
  const add = (field: string, message: string) => issues.push({ field, message });
  if (limits && !limits.hulls.includes(h.id)) add('hull', `${h.name} hulls are not researched yet.`);
  if (!bp.name.trim()) add('name', 'Give the class a name.');
  if (bp.slots.length !== h.slots.length) add('slots', 'Slot list does not match the hull.');
  bp.slots.forEach((g, i) => {
    const s = h.slots[i];
    if (!g || !s) return;
    if (!CALIBRES.includes(g.calibreMm)) add(`slot${i}`, `${s.label}: ${g.calibreMm} mm is not an available calibre.`);
    if (g.calibreMm > s.maxCalibreMm) add(`slot${i}`, `${s.label}: this slot takes guns up to ${s.maxCalibreMm} mm.`);
    if (limits && g.calibreMm > limits.maxCalibreMm) add(`slot${i}`, `${s.label}: ${g.calibreMm} mm guns are not researched yet (max ${limits.maxCalibreMm} mm).`);
    if (g.barrels < 1 || g.barrels > s.maxBarrels) add(`slot${i}`, `${s.label}: 1 to ${s.maxBarrels} barrels.`);
  });
  if (filled(bp).length === 0) add('slots', 'Fit at least one gun.');
  for (const k of ['belt', 'deck', 'turret'] as const) {
    const v = bp.armour[k];
    if (v < 0 || v > h.maxArmour[k]) add(k, `${k[0].toUpperCase() + k.slice(1)} armour must be 0 to ${h.maxArmour[k]} mm on this hull.`);
  }
  const maxSpeed = Math.min(h.maxSpeedKn, limits?.maxSpeedKn ?? Infinity);
  if (bp.speedKn < h.minSpeedKn || bp.speedKn > maxSpeed) add('speed', `Speed must be ${h.minSpeedKn} to ${maxSpeed} kn.`);

  const st = computeStats(bp, limits);
  if (st.spareTonnes < 0) add('weight', `Overweight by ${Math.ceil(-st.spareTonnes).toLocaleString('en-CA')} t. Remove guns, armour or speed.`);
  const cap = budget ?? h.budget;
  if (st.cost > cap) add('cost', `Costs ${st.cost.toFixed(2)} M, over the ${cap.toFixed(2)} M budget.`);
  if (st.topWeight > st.stabilityLimit) add('stability', 'Too much weight up high: the ship would capsize. Use fewer or smaller turrets, or thinner turret armour.');
  return issues;
}

// --- conversion --------------------------------------------------------------

export function toShipDesign(bp: Blueprint, limits?: DesignLimits): ShipDesign {
  const h = getHull(bp.hullId);
  const st = computeStats(bp, limits);
  const turrets = bp.slots.flatMap((g, i) => (g && g.barrels > 0 ? [{ calibreMm: g.calibreMm, barrels: g.barrels, position: h.slots[i].position }] : []));
  return {
    id: designId(bp),
    name: bp.name.trim(),
    hull: h.id,
    tonnage: h.displacement,
    lengthM: h.lengthM,
    beamM: h.beamM,
    maxSpeedKn: bp.speedKn,
    turnRateDeg: h.turnRateDeg,
    armour: { ...bp.armour },
    armourK: limits?.armourK ?? DEFAULT_K,
    muzzleVelocity: muzzleVelocityFor(st.mainCalibreMm),
    turrets,
    blueprint: structuredClone(bp),
    cost: Math.round(st.cost * 100) / 100,
  };
}

function designId(bp: Blueprint): string {
  return `${bp.hullId}:${bp.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

// --- starters ----------------------------------------------------------------

const STARTERS: Record<HullType, Omit<Blueprint, 'hullId'>> = {
  destroyer: { name: 'Whippet class', slots: [{ calibreMm: 102, barrels: 1 }, { calibreMm: 102, barrels: 1 }, null, { calibreMm: 102, barrels: 1 }], armour: { belt: 0, deck: 10, turret: 10 }, speedKn: 32 },
  lightCruiser: { name: 'Petrel class', slots: [{ calibreMm: 152, barrels: 1 }, { calibreMm: 152, barrels: 1 }, { calibreMm: 152, barrels: 1 }, { calibreMm: 152, barrels: 1 }, { calibreMm: 152, barrels: 1 }], armour: { belt: 76, deck: 25, turret: 25 }, speedKn: 28 },
  heavyCruiser: { name: 'Corsair class', slots: [{ calibreMm: 203, barrels: 2 }, { calibreMm: 203, barrels: 2 }, { calibreMm: 203, barrels: 2 }, { calibreMm: 203, barrels: 2 }], armour: { belt: 100, deck: 50, turret: 75 }, speedKn: 31 },
  preDreadnought: { name: 'Bulwark class', slots: [{ calibreMm: 305, barrels: 2 }, { calibreMm: 152, barrels: 2 }, { calibreMm: 152, barrels: 2 }, { calibreMm: 305, barrels: 2 }], armour: { belt: 230, deck: 65, turret: 250 }, speedKn: 18 },
  battleship: { name: 'Sovereign class', slots: [{ calibreMm: 305, barrels: 2 }, { calibreMm: 305, barrels: 2 }, null, { calibreMm: 305, barrels: 2 }, { calibreMm: 305, barrels: 2 }], armour: { belt: 280, deck: 65, turret: 280 }, speedKn: 21 },
  battlecruiser: { name: 'Lancer class', slots: [{ calibreMm: 305, barrels: 2 }, { calibreMm: 305, barrels: 2 }, { calibreMm: 305, barrels: 2 }, { calibreMm: 305, barrels: 2 }], armour: { belt: 150, deck: 50, turret: 200 }, speedKn: 27 },
};

export function starterBlueprint(hullId: HullType): Blueprint {
  return structuredClone({ hullId, ...STARTERS[hullId] });
}

/** Refit a blueprint onto another hull, keeping what still fits. */
export function changeHull(bp: Blueprint, hullId: HullType): Blueprint {
  const h = getHull(hullId);
  const starter = starterBlueprint(hullId);
  return {
    ...starter,
    name: bp.name,
    slots: h.slots.map((s, i) => {
      const g = starter.slots[i];
      return g ? { calibreMm: Math.min(g.calibreMm, s.maxCalibreMm), barrels: Math.min(g.barrels, s.maxBarrels) } : null;
    }),
  };
}

export { HULLS, CALIBRES, getHull };
