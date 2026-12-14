import type { HullType, ShipDesign } from '../sim/types';

export type NationId = 'aldmark' | 'varnia' | 'duskara';
export type TechArea = 'guns' | 'armour' | 'propulsion' | 'hulls';

export interface Budget {
  /** Shares of income after maintenance, in percent; they sum to 100. */
  construction: number;
  research: number;
  repairs: number;
}

export interface Nation {
  id: NationId;
  name: string;
  adjective: string;
  shipPrefix: string;
  colour: number;
  homeZone: string;
  /** Base monthly income in millions, before trade and blockade. */
  baseIncome: number;
  treasury: number;
  budget: Budget;
  research: { focus: TechArea; levels: Record<TechArea, number>; progress: Record<TechArea, number> };
  /** Tension with each rival, 0..100. War is declared at 100. */
  tension: Partial<Record<NationId, number>>;
  atWar: NationId[];
  /** War score against each current enemy: positive is winning. */
  warScore: Partial<Record<NationId, number>>;
  /** Months each current war has lasted. */
  warMonths: Partial<Record<NationId, number>>;
  warsWon: number;
  warsLost: number;
  /** Month index of the last envoy sent (player diplomacy, once a month). */
  lastEnvoy?: number;
  designs: ShipDesign[];
  namesUsed: number;
}

export interface SeaZone {
  id: string;
  name: string;
  /** Map position, 0..1000 by 0..700. */
  x: number;
  y: number;
  links: string[];
  /** Monthly trade income for whoever controls the zone, in millions. */
  trade: number;
  controller: NationId | null;
  /** Home port of this nation, if any. Home zones never change hands. */
  port?: NationId;
}

export interface CampaignShip {
  id: string;
  name: string;
  design: ShipDesign;
  /** 0 = undamaged, 1 = wreck. */
  damage: number;
  commissioned: string; // "1903-04"
}

export interface Fleet {
  id: string;
  name: string;
  nation: NationId;
  zone: string;
  /** Zones still to sail through, one per month. */
  route: string[];
  ships: CampaignShip[];
}

export interface BuildOrder {
  id: string;
  nation: NationId;
  design: ShipDesign;
  shipName: string;
  cost: number;
  months: number;
  progress: number; // months completed
}

export interface Engagement {
  id: string;
  zone: string;
  attacker: { nation: NationId; fleetIds: string[] };
  defender: { nation: NationId; fleetIds: string[] };
}

export interface LogEntry {
  date: string;
  text: string;
  kind?: 'war' | 'peace' | 'battle' | 'build' | 'research' | 'info';
}

export interface CampaignState {
  version: 1;
  seed: number;
  year: number;
  month: number; // 1..12
  player: NationId;
  nations: Record<NationId, Nation>;
  zones: SeaZone[];
  fleets: Fleet[];
  queue: BuildOrder[];
  /** Player battles waiting for a decision this month. */
  pending: Engagement[];
  log: LogEntry[];
  nextId: number;
  over?: { victory: boolean; text: string };
}

export interface TechLimits {
  year: number;
  hulls: HullType[];
  maxCalibreMm: number;
  armourK: number;
  maxSpeedKn: number;
  maxTonnage: number;
}
