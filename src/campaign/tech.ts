import type { HullType } from '../sim/types';
import { MONEY } from './economy';
import type { Nation, TechArea, TechLimits } from './types';

export const TECH_AREAS: TechArea[] = ['guns', 'armour', 'propulsion', 'hulls'];

export const TECH_INFO: Record<TechArea, { name: string; levels: string[]; minYear: number[] }> = {
  guns: {
    name: 'Guns',
    levels: ['305 mm', '343 mm', '356 mm', '381 mm', '406 mm', '460 mm'],
    minYear: [1900, 1904, 1909, 1913, 1918, 1930],
  },
  armour: {
    name: 'Armour',
    levels: ['Harvey steel', 'Cemented steel', 'Improved cemented', 'Homogeneous deck', 'Face-hardened late'],
    minYear: [1900, 1903, 1910, 1920, 1932],
  },
  propulsion: {
    name: 'Propulsion',
    levels: ['Triple expansion', 'Improved boilers', 'Turbines', 'Geared turbines', 'High-pressure steam'],
    minYear: [1900, 1902, 1906, 1916, 1928],
  },
  hulls: {
    name: 'Hulls',
    levels: ['Pre-dreadnought era', 'Dreadnought', 'Battlecruiser', 'Super-dreadnought', 'Fast battleship', 'Treaty-breaker'],
    minYear: [1900, 1906, 1908, 1912, 1925, 1935],
  },
};

const CALIBRE = [305, 343, 356, 381, 406, 460];
const ARMOUR_K = [1900, 2050, 2200, 2300, 2400];
/** Fastest any hull may be designed; capital ships run about 10 kn slower. */
const SPEED = [31, 33, 36, 38, 40];
const TONNAGE = [16000, 24000, 30000, 38000, 48000, 60000];
const HULLS: HullType[][] = [
  ['destroyer', 'lightCruiser', 'heavyCruiser', 'preDreadnought'],
  ['battleship'],
  ['battlecruiser'],
];

export const maxLevel = (area: TechArea): number => TECH_INFO[area].levels.length - 1;

/** Research points (millions spent) needed to go from level `lvl` to `lvl + 1`. */
export function levelCost(lvl: number): number {
  return Math.round(12 * MONEY * Math.pow(lvl + 1, 1.3) * 10) / 10;
}

/** What a nation can build with its current research. */
export function techLimits(n: Nation, year: number): TechLimits {
  const l = n.research.levels;
  return {
    year,
    hulls: HULLS.slice(0, Math.min(HULLS.length, l.hulls + 1)).flat(),
    maxCalibreMm: CALIBRE[l.guns],
    armourK: ARMOUR_K[l.armour],
    maxSpeedKn: SPEED[l.propulsion],
    maxTonnage: TONNAGE[l.hulls],
  };
}

/**
 * Spend this month's research money. The focus area gets half, the rest share the other half.
 * Returns the names of anything completed.
 */
export function applyResearch(n: Nation, points: number, year: number): string[] {
  const done: string[] = [];
  for (const area of TECH_AREAS) {
    const share = area === n.research.focus ? 0.5 : 0.5 / 3;
    const lvl = n.research.levels[area];
    if (lvl >= maxLevel(area)) continue;
    n.research.progress[area] += points * share;
    const need = levelCost(lvl);
    // a breakthrough cannot come before its era
    if (n.research.progress[area] >= need && year >= TECH_INFO[area].minYear[lvl + 1]) {
      n.research.progress[area] -= need;
      n.research.levels[area] = lvl + 1;
      done.push(`${TECH_INFO[area].name}: ${TECH_INFO[area].levels[lvl + 1]}`);
    } else {
      n.research.progress[area] = Math.min(n.research.progress[area], need);
    }
  }
  return done;
}
