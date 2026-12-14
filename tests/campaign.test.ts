import { describe, expect, it } from 'vitest';
import { newCampaign } from '../src/campaign/data';
import { MONEY, buildMonths, designCost, income } from '../src/campaign/economy';
import { applyResearch, levelCost, techLimits } from '../src/campaign/tech';
import {
  advanceMonth,
  applyBattle,
  autoResolveEngagement,
  buildBlocker,
  declareWar,
  engagementSetup,
  findRoute,
  queueBuild,
  withdraw,
} from '../src/campaign/turn';
import { autoDesign } from '../src/campaign/autoDesign';
import { ALDMARK_BATTLESHIP } from '../src/sim/designs';
import { createBattle, summariseBattle } from '../src/sim/scenario';

describe('economy', () => {
  it('prices and times ships by size', () => {
    expect(buildMonths(ALDMARK_BATTLESHIP)).toBeGreaterThanOrEqual(18);
    expect(buildMonths(ALDMARK_BATTLESHIP)).toBeLessThanOrEqual(36);
    const s = newCampaign(1);
    const dd = s.nations.aldmark.designs.find((d) => d.hull === 'destroyer')!;
    expect(buildMonths(dd)).toBeLessThanOrEqual(8);
    expect(designCost(ALDMARK_BATTLESHIP)).toBeGreaterThan(designCost(dd) * 10);
  });

  it('builds a queued ship after its build time and pays for it', () => {
    const s = newCampaign(2);
    const dd = s.nations.aldmark.designs.find((d) => d.hull === 'destroyer')!;
    expect(queueBuild(s, 'aldmark', dd)).toBeNull();
    const before = s.fleets.filter((f) => f.nation === 'aldmark').flatMap((f) => f.ships).length;
    for (let i = 0; i < buildMonths(dd); i++) {
      advanceMonth(s);
      for (const e of [...s.pending]) withdraw(s, e);
    }
    const after = s.fleets.filter((f) => f.nation === 'aldmark').flatMap((f) => f.ships).length;
    expect(after).toBe(before + 1);
    expect(s.queue.filter((o) => o.nation === 'aldmark')).toHaveLength(0);
  });

  it('starts with positive income', () => {
    const s = newCampaign(3);
    expect(income(s, s.nations.aldmark)).toBeGreaterThan(8 * MONEY);
  });
});

describe('research', () => {
  it('unlocks dreadnoughts no earlier than 1906', () => {
    const s = newCampaign(4);
    const n = s.nations.aldmark;
    n.research.focus = 'hulls';
    applyResearch(n, 1000, 1903);
    expect(n.research.levels.hulls).toBe(0);
    applyResearch(n, levelCost(0) * 2, 1906);
    expect(n.research.levels.hulls).toBe(1);
    expect(techLimits(n, 1906).hulls).toContain('battleship');
    expect(buildBlocker(s, 'aldmark', ALDMARK_BATTLESHIP)).toBeNull();
  });

  it('blocks designs beyond current tech', () => {
    const s = newCampaign(5);
    expect(buildBlocker(s, 'aldmark', ALDMARK_BATTLESHIP)).toMatch(/hull/);
  });
});

describe('map and battles', () => {
  it('routes between home ports', () => {
    const s = newCampaign(6);
    const r = findRoute(s, 'ald_home', 'var_home');
    expect(r.at(-1)).toBe('var_home');
    expect(r.length).toBeGreaterThanOrEqual(3);
  });

  it('turns an engagement into a battle and applies losses back', () => {
    const s = newCampaign(7);
    declareWar(s, 'aldmark', 'varnia');
    for (const f of s.fleets.filter((x) => x.nation === 'varnia')) f.zone = 'ald_home';
    const e = {
      id: 'e1',
      zone: 'ald_home',
      attacker: { nation: 'varnia' as const, fleetIds: s.fleets.filter((f) => f.nation === 'varnia').map((f) => f.id) },
      defender: { nation: 'aldmark' as const, fleetIds: s.fleets.filter((f) => f.nation === 'aldmark').map((f) => f.id) },
    };
    const setup = engagementSetup(s, e, 'aldmark');
    expect(setup.player.length).toBe(9);
    expect(setup.enemy.length).toBe(9);
    const sum = autoResolveEngagement(s, e, 99);
    const lost = sum.sides.reduce((a, x) => a + x.lost.length, 0);
    const shipsLeft = s.fleets.flatMap((f) => f.ships).length;
    expect(shipsLeft).toBe(27 - lost);
    expect(s.log.at(-1)!.text).toMatch(/Battle of Aldmark Roads/);
  });

  it('carries damage into the battle and back', () => {
    const s = newCampaign(8);
    const ship = s.fleets[0].ships[0];
    ship.damage = 0.5;
    const b = createBattle({ player: [{ name: 'x', design: ship.design, ref: ship.id, damage: 0.5 }], enemy: [{ name: 'y', design: ship.design }] }, 1);
    const r = summariseBattle(b);
    expect(r.ships[0].damage).toBeCloseTo(0.5, 2);
    expect(r.ships[0].ref).toBe(ship.id);
    const e = { id: 'e', zone: 'ald_home', attacker: { nation: 'aldmark' as const, fleetIds: [] }, defender: { nation: 'varnia' as const, fleetIds: [] } };
    r.ships[0].damage = 0.7;
    applyBattle(s, e, 'aldmark', r);
    expect(ship.damage).toBeCloseTo(0.7);
  });
});

describe('full campaign', () => {
  it('runs from 1900 to the end with wars, new ships and research', () => {
    const s = newCampaign(11);
    // a passive player who always auto-resolves
    let guard = 0;
    while (!s.over && guard++ < 600) {
      advanceMonth(s);
      for (const e of [...s.pending]) autoResolveEngagement(s, e, guard);
    }
    expect(s.over).toBeDefined();
    expect(s.log.some((l) => l.kind === 'war')).toBe(true);
    const varnia = s.nations.varnia;
    expect(varnia.research.levels.hulls).toBeGreaterThanOrEqual(1);
    const hulls = s.fleets.filter((f) => f.nation !== 'aldmark').flatMap((f) => f.ships.map((x) => x.design.hull));
    expect(hulls).toContain('battleship');
    // money stays sane
    for (const n of Object.values(s.nations)) expect(Number.isFinite(n.treasury)).toBe(true);
  }, 60000);

  it('auto designs respect tech limits', () => {
    const s = newCampaign(12);
    const n = s.nations.aldmark;
    n.research.levels = { guns: 3, armour: 2, propulsion: 2, hulls: 3 };
    const lim = techLimits(n, 1915);
    for (const h of lim.hulls) {
      const d = autoDesign(h, lim, 'Test');
      expect(d.tonnage).toBeLessThanOrEqual(lim.maxTonnage);
      expect(Math.max(...d.turrets.map((t) => t.calibreMm))).toBeLessThanOrEqual(lim.maxCalibreMm);
    }
  });
});
