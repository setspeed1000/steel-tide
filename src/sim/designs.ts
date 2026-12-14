import type { ShipDesign } from './types';

// Original prototype designs for two fictional navies (Aldmark vs Varnia). Placeholder until the ship designer exists.

export const ALDMARK_BATTLESHIP: ShipDesign = {
  name: 'Harrowgate class',
  hull: 'battleship',
  tonnage: 24000,
  lengthM: 180,
  beamM: 28,
  maxSpeedKn: 21,
  turnRateDeg: 2.5,
  armour: { belt: 280, deck: 65, turret: 300 },
  armourK: 2200,
  muzzleVelocity: 820,
  turrets: [
    { calibreMm: 305, barrels: 2, position: 0.33 },
    { calibreMm: 305, barrels: 2, position: 0.15 },
    { calibreMm: 305, barrels: 2, position: -0.15 },
    { calibreMm: 305, barrels: 2, position: -0.33 },
  ],
};

export const ALDMARK_CRUISER: ShipDesign = {
  name: 'Kestrel class',
  hull: 'lightCruiser',
  tonnage: 5200,
  lengthM: 140,
  beamM: 14,
  maxSpeedKn: 28,
  turnRateDeg: 4.5,
  armour: { belt: 76, deck: 25, turret: 50 },
  armourK: 2200,
  muzzleVelocity: 850,
  turrets: [
    { calibreMm: 152, barrels: 1, position: 0.38 },
    { calibreMm: 152, barrels: 1, position: 0.2 },
    { calibreMm: 152, barrels: 1, position: 0.0 },
    { calibreMm: 152, barrels: 1, position: -0.2 },
    { calibreMm: 152, barrels: 1, position: -0.38 },
  ],
};

export const VARNIA_BATTLESHIP: ShipDesign = {
  name: 'Grimward class',
  hull: 'battleship',
  tonnage: 26000,
  lengthM: 185,
  beamM: 29,
  maxSpeedKn: 20,
  turnRateDeg: 2.3,
  armour: { belt: 300, deck: 60, turret: 280 },
  armourK: 2200,
  muzzleVelocity: 800,
  turrets: [
    { calibreMm: 343, barrels: 2, position: 0.3 },
    { calibreMm: 343, barrels: 2, position: 0.0 },
    { calibreMm: 343, barrels: 2, position: -0.3 },
  ],
};

export const VARNIA_CRUISER: ShipDesign = {
  name: 'Sabre class',
  hull: 'lightCruiser',
  tonnage: 4800,
  lengthM: 135,
  beamM: 13,
  maxSpeedKn: 29,
  turnRateDeg: 4.8,
  armour: { belt: 64, deck: 20, turret: 40 },
  armourK: 2200,
  muzzleVelocity: 840,
  turrets: [
    { calibreMm: 140, barrels: 2, position: 0.3 },
    { calibreMm: 140, barrels: 2, position: 0.0 },
    { calibreMm: 140, barrels: 2, position: -0.3 },
  ],
};

export const VARNIA_DESTROYER: ShipDesign = {
  name: 'Lance class',
  hull: 'destroyer',
  tonnage: 1200,
  lengthM: 95,
  beamM: 9.5,
  maxSpeedKn: 32,
  turnRateDeg: 7,
  armour: { belt: 0, deck: 10, turret: 10 },
  armourK: 2200,
  muzzleVelocity: 850,
  turrets: [
    { calibreMm: 102, barrels: 1, position: 0.36 },
    { calibreMm: 102, barrels: 1, position: 0.12 },
    { calibreMm: 102, barrels: 1, position: -0.38 },
  ],
};
