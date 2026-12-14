import type { Blueprint } from '../design/blueprint';
import type { ShellType } from './ballistics';

export type Side = 'player' | 'enemy';
export type HullType = 'destroyer' | 'lightCruiser' | 'heavyCruiser' | 'preDreadnought' | 'battleship' | 'battlecruiser';
export type SectionName = 'bow' | 'mid' | 'stern';

export interface TurretDesign {
  calibreMm: number;
  barrels: number;
  /** Position along the hull, -0.5 (stern) .. 0.5 (bow). */
  position: number;
}

export interface ShipDesign {
  name: string; // class name
  hull: HullType;
  tonnage: number;
  lengthM: number;
  beamM: number;
  maxSpeedKn: number;
  turnRateDeg: number; // deg/s at full speed
  armour: { belt: number; deck: number; turret: number };
  armourK: number; // De Marre constant for this ship's armour quality
  muzzleVelocity: number;
  turrets: TurretDesign[];
  /** Stable id for saved designs. */
  id?: string;
  /** Editable designer spec this design was built from. */
  blueprint?: Blueprint;
  /** Cost in millions. */
  cost?: number;
}

export interface Turret extends TurretDesign {
  reload: number; // seconds until ready
  disabled: boolean;
}

export type Order = { kind: 'hold' } | { kind: 'move'; x: number; y: number };

export interface Ship {
  id: number;
  name: string;
  side: Side;
  design: ShipDesign;
  x: number;
  y: number;
  heading: number; // radians, 0 = east, counter-clockwise positive (maths convention; screen y is flipped by the renderer)
  speed: number; // m/s
  speedOrder: number; // 0..1 of max speed
  order: Order;
  targetId: number | null;
  targetLockedByPlayer: boolean;
  rangingTime: number; // seconds firing at current target
  shell: ShellType;
  turrets: Turret[];
  sections: Record<SectionName, { hp: number; max: number }>;
  flooding: number; // 0..100
  fires: number; // count of active fires
  engineFactor: number; // 1 = undamaged
  sunk: boolean;
  sinkReason?: string;
}

export interface Shell {
  firerId: number;
  targetId: number;
  calibreMm: number;
  shell: ShellType;
  muzzleVelocity: number;
  range: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  willHit: boolean;
  t: number; // elapsed
  flight: number; // total flight time
}

export interface HitEvent {
  kind: 'hit';
  time: number;
  firer: string;
  target: string;
  x: number;
  y: number;
  calibreMm: number;
  shell: ShellType;
  plate: string;
  section: SectionName | 'turret';
  outcome: string;
  penetration: number;
  effective: number;
  angle: number;
  range: number;
  damage: number;
  extra?: string;
}

export interface SplashEvent {
  kind: 'splash';
  x: number;
  y: number;
  calibreMm: number;
}

export interface SunkEvent {
  kind: 'sunk';
  time: number;
  ship: string;
  side: Side;
  reason: string;
  x: number;
  y: number;
}

export type BattleEvent = HitEvent | SplashEvent | SunkEvent;

export const KNOT = 0.514444; // m/s
