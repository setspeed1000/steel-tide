import { buildMonths as designerMonths, designCost as designerCost } from '../design/blueprint';
import type { ShipDesign } from '../sim/types';
import type { CampaignState, Nation, NationId } from './types';

/**
 * Money is in millions, in the same units as the ship designer's costs.
 * Campaign amounts were tuned at a larger scale and are multiplied by MONEY.
 */
export const MONEY = 0.14;

/** Build cost in millions: the designer's figure (from the blueprint when there is one). */
export function designCost(d: ShipDesign): number {
  return d.cost ?? designerCost(d);
}

/** Months on the slipway, from the designer. */
export function buildMonths(d: ShipDesign): number {
  return designerMonths(d);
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

export const fmtM = (v: number): string => `${v.toFixed(Math.abs(v) < 10 ? 2 : 1)} M`;
