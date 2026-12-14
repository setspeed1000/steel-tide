import type { HullType, ShipDesign } from '../sim/types';
import type { CampaignState, Nation, NationId } from './types';

// Money is in millions of a generic currency unit, shown as "M".

const PER_KT: Record<HullType, number> = {
  destroyer: 3.5,
  lightCruiser: 2.8,
  heavyCruiser: 2.5,
  preDreadnought: 2.3,
  battleship: 2.5,
  battlecruiser: 2.8,
};

/** Build cost of one ship, in millions. Interim formula until the ship designer exports its own. */
export function designCost(d: ShipDesign): number {
  const hull = (d.tonnage / 1000) * PER_KT[d.hull];
  const guns = d.turrets.reduce((a, t) => a + t.barrels * (t.calibreMm / 100) ** 2 * 0.2, 0);
  const speed = 1 + Math.max(0, d.maxSpeedKn - 20) * 0.02;
  return Math.round((hull + guns) * speed * 10) / 10;
}

/** Months on the slipway: about 6 for a destroyer, 24 to 36 for a battleship. */
export function buildMonths(d: ShipDesign): number {
  return Math.max(6, Math.min(36, Math.round(4 + d.tonnage / 1000)));
}

export const MAINTENANCE_RATE = 0.01; // of build cost, per month
export const REPAIR_RATE = 0.25; // damage removed per month in port
export const REPAIR_COST = 0.4; // of build cost, per point of damage repaired

export function nationShips(s: CampaignState, id: NationId) {
  return s.fleets.filter((f) => f.nation === id).flatMap((f) => f.ships);
}

export function maintenance(s: CampaignState, id: NationId): number {
  return nationShips(s, id).reduce((a, sh) => a + designCost(sh.design) * MAINTENANCE_RATE, 0);
}

/** Trade income from controlled zones; blockaded home zones and contested zones pay half. */
export function tradeIncome(s: CampaignState, id: NationId): number {
  let total = 0;
  for (const z of s.zones) {
    if (z.controller !== id) continue;
    const hostile = s.fleets.some((f) => f.zone === z.id && f.ships.length > 0 && s.nations[id].atWar.includes(f.nation));
    total += hostile ? z.trade / 2 : z.trade;
  }
  return total;
}

export function income(s: CampaignState, n: Nation): number {
  return n.baseIncome + tradeIncome(s, n.id);
}

export function fleetTonnage(s: CampaignState, id: NationId): number {
  return nationShips(s, id).reduce((a, sh) => a + sh.design.tonnage * (1 - sh.damage * 0.5), 0);
}

/** Rough fighting power: weight of broadside times protection, used by the AI and auto-resolve previews. */
export function shipPower(d: ShipDesign, damage = 0): number {
  const guns = d.turrets.reduce((a, t) => a + t.barrels * (t.calibreMm / 100) ** 3, 0);
  const armour = 1 + d.armour.belt / 150 + d.armour.deck / 100;
  return guns * armour * (1 - damage * 0.7);
}

export const fmtM = (v: number): string => `${v.toFixed(1)} M`;
