import { describe, expect, it } from 'vitest';
import {
  buildMonths,
  changeHull,
  computeStats,
  designCost,
  HULLS,
  starterBlueprint,
  toShipDesign,
  validate,
  type DesignLimits,
} from '../src/design/blueprint';
import { DESIGNS_KEY, deleteDesign, loadDesigns, saveDesign, type KeyValueStore } from '../src/design/storage';
import { createBattle, summariseBattle, testBattleSetup } from '../src/sim/scenario';

const memStore = (): KeyValueStore => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};

describe('ship design', () => {
  it('every starter design is valid', () => {
    for (const h of HULLS) expect(validate(starterBlueprint(h.id)).map((i) => i.message), h.id).toEqual([]);
  });

  it('more speed costs machinery weight, roughly with the cube of speed', () => {
    const bp = starterBlueprint('battleship');
    const slow = computeStats({ ...bp, speedKn: 18 }).weights.machinery;
    const fast = computeStats({ ...bp, speedKn: 24 }).weights.machinery;
    expect(fast / slow).toBeCloseTo((24 / 18) ** 3, 2);
  });

  it('flags overweight, over-budget and unstable designs', () => {
    const bp = starterBlueprint('battleship');
    bp.slots = bp.slots.map(() => ({ calibreMm: 381, barrels: 3 }));
    bp.armour = { belt: 350, deck: 120, turret: 400 };
    bp.speedKn = 25;
    const fields = validate(bp).map((i) => i.field);
    expect(fields).toContain('weight');
    expect(fields).toContain('cost');
    expect(fields).toContain('stability');
  });

  it('rejects guns too big for a slot and empty ships', () => {
    const bp = starterBlueprint('destroyer');
    bp.slots[0] = { calibreMm: 152, barrels: 1 };
    expect(validate(bp).some((i) => i.field === 'slot0')).toBe(true);
    bp.slots = bp.slots.map(() => null);
    expect(validate(bp).some((i) => i.message.includes('at least one gun'))).toBe(true);
  });

  it('applies campaign research limits', () => {
    const limits: DesignLimits = { year: 1905, hulls: ['destroyer', 'preDreadnought'], maxCalibreMm: 280, armourK: 2000, maxSpeedKn: 18 };
    const bb = starterBlueprint('battleship');
    expect(validate(bb, limits).some((i) => i.field === 'hull')).toBe(true);
    const pd = starterBlueprint('preDreadnought');
    const fields = validate(pd, limits).map((i) => i.field);
    expect(fields).toContain('slot0'); // 305 mm over the 280 mm cap
    expect(toShipDesign(pd, limits).armourK).toBe(2000);
  });

  it('thicker belts stop bigger guns', () => {
    const bp = starterBlueprint('battleship');
    const thin = computeStats({ ...bp, armour: { ...bp.armour, belt: 100 } }).beltStopsCalibre;
    const thick = computeStats({ ...bp, armour: { ...bp.armour, belt: 330 } }).beltStopsCalibre;
    expect(thick).toBeGreaterThan(thin);
  });

  it('converts to a battle-ready ShipDesign with turrets in slot positions', () => {
    const bp = starterBlueprint('battleship');
    const d = toShipDesign(bp);
    expect(d.turrets).toHaveLength(4);
    expect(d.turrets.map((t) => t.position)).toEqual([0.35, 0.18, -0.18, -0.35]);
    expect(d.maxSpeedKn).toBe(bp.speedKn);
    expect(d.blueprint).toEqual(bp);
    expect(designCost(d)).toBeCloseTo(computeStats(bp).cost, 5);
    expect(buildMonths(d)).toBeGreaterThan(buildMonths(toShipDesign(starterBlueprint('destroyer'))));
  });

  it('keeps what fits when changing hull', () => {
    const bp = changeHull({ ...starterBlueprint('battleship'), name: 'Test class' }, 'destroyer');
    expect(bp.name).toBe('Test class');
    expect(bp.slots).toHaveLength(4);
    expect(validate(bp)).toEqual([]);
  });
});

describe('design storage', () => {
  it('saves, replaces, loads and deletes designs as a ShipDesign array', () => {
    const store = memStore();
    const d = toShipDesign(starterBlueprint('lightCruiser'));
    saveDesign(d, store);
    saveDesign({ ...d, maxSpeedKn: 30 }, store);
    const list = loadDesigns(store);
    expect(list).toHaveLength(1);
    expect(list[0].maxSpeedKn).toBe(30);
    expect(JSON.parse(store.getItem(DESIGNS_KEY)!)).toHaveLength(1);
    deleteDesign(d.id!, store);
    expect(loadDesigns(store)).toEqual([]);
  });

  it('survives corrupt storage', () => {
    const store = memStore();
    store.setItem(DESIGNS_KEY, '{nope');
    expect(loadDesigns(store)).toEqual([]);
  });
});

describe('battles with designed ships', () => {
  it('a designed battleship fights a test battle to a result', () => {
    const d = toShipDesign(starterBlueprint('battleship'));
    let finished = 0;
    for (const seed of [1, 2, 3]) {
      const b = createBattle(testBattleSetup(d, 'battleship'), seed);
      for (let i = 0; i < 60 * 60 * 10 && !b.winner; i++) b.step(0.1);
      if (b.winner) finished++;
    }
    expect(finished).toBeGreaterThanOrEqual(2);
  });

  it('applies carried damage and reports results by ref', () => {
    const d = toShipDesign(starterBlueprint('lightCruiser'));
    const b = createBattle({ player: [{ name: 'A', design: d, ref: 'ship-1', damage: 0.5 }], enemy: [{ name: 'B', design: d, ref: 'ship-2' }] }, 1);
    const r = summariseBattle(b);
    expect(r.winner).toBeNull();
    expect(r.ships.find((s) => s.ref === 'ship-1')!.damage).toBeCloseTo(0.5, 5);
    expect(r.ships.find((s) => s.ref === 'ship-2')!.damage).toBe(0);
  });
});
