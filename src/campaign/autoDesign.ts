import type { HullType, ShipDesign, TurretDesign } from '../sim/types';
import type { TechLimits } from './types';

export const HULL_NAMES: Record<HullType, string> = {
  destroyer: 'Destroyer',
  lightCruiser: 'Light cruiser',
  heavyCruiser: 'Armoured cruiser',
  preDreadnought: 'Pre-dreadnought',
  battleship: 'Battleship',
  battlecruiser: 'Battlecruiser',
};

const SHAPE: Record<HullType, { lenK: number; ratio: number; turn: number; speed: number }> = {
  destroyer: { lenK: 9, ratio: 10, turn: 7, speed: 8 },
  lightCruiser: { lenK: 8.2, ratio: 10, turn: 4.5, speed: 5 },
  heavyCruiser: { lenK: 7, ratio: 8, turn: 3.5, speed: 2 },
  preDreadnought: { lenK: 5.6, ratio: 5.8, turn: 2.8, speed: -3 },
  battleship: { lenK: 6.3, ratio: 6.4, turn: 2.5, speed: 0 },
  battlecruiser: { lenK: 7.2, ratio: 7.5, turn: 2.4, speed: 5 },
};

const singles = (cal: number, pos: number[]): TurretDesign[] => pos.map((position) => ({ calibreMm: cal, barrels: 1, position }));
const twins = (cal: number, pos: number[]): TurretDesign[] => pos.map((position) => ({ calibreMm: cal, barrels: 2, position }));

/**
 * A sensible design for a hull at the given tech level. Used for AI navies, starting fleets,
 * and as stand-in player designs until the ship designer saves some.
 */
export function autoDesign(hull: HullType, lim: TechLimits, className: string): ShipDesign {
  const big = lim.maxCalibreMm;
  const era = lim.hulls.length; // 4, 5 or 6
  let tonnage: number;
  let turrets: TurretDesign[];
  let belt: number;
  let deck: number;
  switch (hull) {
    case 'destroyer':
      tonnage = Math.min(2500, 800 + (lim.year - 1900) * 40);
      turrets = singles(lim.year >= 1915 ? 120 : 102, [0.38, 0, -0.38]);
      belt = 0;
      deck = 10;
      break;
    case 'lightCruiser':
      tonnage = Math.min(8000, 4000 + (lim.year - 1900) * 100);
      turrets = singles(152, [0.38, 0.2, 0, -0.2, -0.38]);
      belt = 64 + (lim.year - 1900) * 1.2;
      deck = 25;
      break;
    case 'heavyCruiser':
      tonnage = Math.min(15000, 10000 + (lim.year - 1900) * 150);
      turrets = [...twins(lim.year >= 1915 ? 203 : 234, [0.32, -0.32]), ...singles(152, [0.12, 0.04, -0.04, -0.12])];
      belt = 150;
      deck = 40;
      break;
    case 'preDreadnought':
      tonnage = Math.min(16000, lim.maxTonnage);
      turrets = [...twins(305, [0.3, -0.3]), ...singles(152, [0.14, 0.05, -0.05, -0.14])];
      belt = 230;
      deck = 60;
      break;
    case 'battleship':
      tonnage = Math.round(lim.maxTonnage * 0.9);
      turrets = twins(big, era >= 6 && big >= 381 ? [0.34, 0.18, -0.18, -0.34] : [0.34, 0.17, 0, -0.17, -0.34]);
      belt = Math.round(big * 0.95);
      deck = 55 + (lim.year - 1900) * 1.5;
      break;
    case 'battlecruiser':
      tonnage = Math.round(lim.maxTonnage * 0.85);
      turrets = twins(big, [0.32, 0.16, -0.3]);
      belt = Math.round(big * 0.6);
      deck = 45 + (lim.year - 1900);
      break;
  }
  const sh = SHAPE[hull];
  const lengthM = Math.round(sh.lenK * Math.cbrt(tonnage));
  return {
    name: `${className} class`,
    hull,
    tonnage,
    lengthM,
    beamM: Math.round(lengthM / sh.ratio),
    maxSpeedKn: Math.min(lim.maxSpeedKn, lim.maxSpeedKn - 10 + sh.speed),
    turnRateDeg: sh.turn,
    armour: { belt: Math.round(belt), deck: Math.round(deck), turret: Math.round(belt * 1.1 + 25) },
    armourK: lim.armourK,
    muzzleVelocity: 800 + Math.min(60, (lim.year - 1900) * 2),
    turrets,
  };
}
