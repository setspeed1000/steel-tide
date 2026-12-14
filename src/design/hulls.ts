import type { HullType } from '../sim/types';

/** A fixed gun position on a hull. */
export interface SlotSpec {
  /** Position along the hull, -0.5 (stern) .. 0.5 (bow). */
  position: number;
  label: string;
  maxCalibreMm: number;
  maxBarrels: number;
}

export interface HullSpec {
  id: HullType;
  name: string;
  blurb: string;
  /** Standard displacement (t). Everything you fit must weigh no more than this. */
  displacement: number;
  lengthM: number;
  beamM: number;
  minSpeedKn: number;
  maxSpeedKn: number;
  turnRateDeg: number;
  /** Share of displacement taken by the bare hull structure. */
  structureFraction: number;
  /** Share taken by fuel, crew, stores and fittings. */
  fittingsFraction: number;
  /** Admiralty coefficient: higher = easier to drive (finer hull). */
  admiraltyC: number;
  /** Machinery power density (shp per tonne): light turbines in small ships, heavy boilers in big ones. */
  shpPerTonne: number;
  /** Belt height (m) and share of hull length the belt and deck cover. */
  beltHeightM: number;
  citadelFraction: number;
  maxArmour: { belt: number; deck: number; turret: number };
  /** Top-weight limit as a share of displacement (guns, turret armour, half the deck). Above it the ship is unstable. */
  stabilityLimit: number;
  /** Design cost cap (millions) for standalone designs; the campaign may pass its own. */
  budget: number;
  slots: SlotSpec[];
}

/** Calibres the designer offers (mm). */
export const CALIBRES = [76, 102, 120, 140, 152, 203, 234, 254, 280, 305, 343, 356, 381, 406];

const slots = (max: number, barrels: number, positions: [number, string][]): SlotSpec[] =>
  positions.map(([position, label]) => ({ position, label, maxCalibreMm: max, maxBarrels: barrels }));

export const HULLS: HullSpec[] = [
  {
    id: 'destroyer',
    name: 'Destroyer',
    blurb: 'Small, fast and almost unarmoured. Light guns only.',
    displacement: 1200,
    lengthM: 95,
    beamM: 9.5,
    minSpeedKn: 26,
    maxSpeedKn: 36,
    turnRateDeg: 7,
    structureFraction: 0.32,
    fittingsFraction: 0.12,
    admiraltyC: 170,
    shpPerTonne: 40,
    beltHeightM: 1.5,
    citadelFraction: 0.45,
    maxArmour: { belt: 25, deck: 20, turret: 25 },
    stabilityLimit: 0.12,
    budget: 0.55,
    slots: slots(120, 2, [
      [0.36, 'A (bow)'],
      [0.12, 'B'],
      [-0.15, 'X'],
      [-0.38, 'Y (stern)'],
    ]),
  },
  {
    id: 'lightCruiser',
    name: 'Light cruiser',
    blurb: 'Fast scout with medium guns and a thin belt.',
    displacement: 5000,
    lengthM: 140,
    beamM: 14,
    minSpeedKn: 22,
    maxSpeedKn: 33,
    turnRateDeg: 4.5,
    structureFraction: 0.4,
    fittingsFraction: 0.15,
    admiraltyC: 200,
    shpPerTonne: 30,
    beltHeightM: 3,
    citadelFraction: 0.55,
    maxArmour: { belt: 100, deck: 50, turret: 75 },
    stabilityLimit: 0.12,
    budget: 2.0,
    slots: slots(152, 2, [
      [0.38, 'A (bow)'],
      [0.2, 'B'],
      [0, 'Q (amidships)'],
      [-0.2, 'X'],
      [-0.38, 'Y (stern)'],
    ]),
  },
  {
    id: 'heavyCruiser',
    name: 'Heavy cruiser',
    blurb: 'Big cruiser guns on a long, fast hull. Weak against battleships.',
    displacement: 10000,
    lengthM: 180,
    beamM: 19,
    minSpeedKn: 24,
    maxSpeedKn: 34,
    turnRateDeg: 3.6,
    structureFraction: 0.41,
    fittingsFraction: 0.13,
    admiraltyC: 220,
    shpPerTonne: 28,
    beltHeightM: 3.5,
    citadelFraction: 0.55,
    maxArmour: { belt: 150, deck: 80, turret: 150 },
    stabilityLimit: 0.13,
    budget: 4.45,
    slots: slots(203, 3, [
      [0.34, 'A (bow)'],
      [0.18, 'B'],
      [-0.18, 'X'],
      [-0.34, 'Y (stern)'],
    ]),
  },
  {
    id: 'preDreadnought',
    name: 'Pre-dreadnought',
    blurb: 'Slow, mixed-calibre battleship: two big turrets plus wing guns.',
    displacement: 14000,
    lengthM: 125,
    beamM: 23,
    minSpeedKn: 14,
    maxSpeedKn: 20,
    turnRateDeg: 2.8,
    structureFraction: 0.44,
    fittingsFraction: 0.16,
    admiraltyC: 230,
    shpPerTonne: 12,
    beltHeightM: 4,
    citadelFraction: 0.6,
    maxArmour: { belt: 280, deck: 80, turret: 300 },
    stabilityLimit: 0.17,
    budget: 6.0,
    slots: [
      { position: 0.33, label: 'A (bow)', maxCalibreMm: 305, maxBarrels: 2 },
      { position: 0.1, label: 'Wing fore', maxCalibreMm: 203, maxBarrels: 2 },
      { position: -0.1, label: 'Wing aft', maxCalibreMm: 203, maxBarrels: 2 },
      { position: -0.33, label: 'Y (stern)', maxCalibreMm: 305, maxBarrels: 2 },
    ],
  },
  {
    id: 'battleship',
    name: 'Battleship',
    blurb: 'Heavy all-big-gun ship. Slow to turn, very hard to sink.',
    displacement: 26000,
    lengthM: 185,
    beamM: 28,
    minSpeedKn: 17,
    maxSpeedKn: 25,
    turnRateDeg: 2.4,
    structureFraction: 0.44,
    fittingsFraction: 0.17,
    admiraltyC: 260,
    shpPerTonne: 14,
    beltHeightM: 4.5,
    citadelFraction: 0.6,
    maxArmour: { belt: 350, deck: 120, turret: 400 },
    stabilityLimit: 0.18,
    budget: 11.0,
    slots: slots(381, 3, [
      [0.35, 'A (bow)'],
      [0.18, 'B'],
      [0, 'Q (amidships)'],
      [-0.18, 'X'],
      [-0.35, 'Y (stern)'],
    ]),
  },
  {
    id: 'battlecruiser',
    name: 'Battlecruiser',
    blurb: 'Battleship guns and cruiser speed, paid for with thinner armour.',
    displacement: 24000,
    lengthM: 210,
    beamM: 27,
    minSpeedKn: 24,
    maxSpeedKn: 31,
    turnRateDeg: 2.4,
    structureFraction: 0.43,
    fittingsFraction: 0.17,
    admiraltyC: 280,
    shpPerTonne: 17,
    beltHeightM: 4,
    citadelFraction: 0.6,
    maxArmour: { belt: 250, deck: 90, turret: 280 },
    stabilityLimit: 0.17,
    budget: 10.2,
    slots: slots(356, 2, [
      [0.34, 'A (bow)'],
      [0.17, 'B'],
      [-0.17, 'X'],
      [-0.34, 'Y (stern)'],
    ]),
  },
];

export function getHull(id: HullType): HullSpec {
  const h = HULLS.find((x) => x.id === id);
  if (!h) throw new Error(`Unknown hull type: ${id}`);
  return h;
}
