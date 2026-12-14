import { Battle, MAP_H, MAP_W, createShip } from './battle';
import { ALDMARK_BATTLESHIP, ALDMARK_CRUISER, VARNIA_BATTLESHIP, VARNIA_CRUISER, VARNIA_DESTROYER } from './designs';
import type { Ship, ShipDesign, Side } from './types';

export interface BattleEntry {
  name: string;
  design: ShipDesign;
  /** Caller's reference (e.g. campaign ship id), echoed back in the result. */
  ref?: string;
  /** Damage carried in, 0..1: scales section hp down at the start. */
  damage?: number;
}

export interface BattleSetup {
  player: BattleEntry[];
  enemy: BattleEntry[];
}

export interface BattleResult {
  winner: Side | null;
  ships: { ref?: string; name: string; side: Side; sunk: boolean; damage: number }[];
}

/** Build a battle from two fleets: player in a column on the west, enemy on the east, about 20 km apart. */
export function createBattle(setup: BattleSetup, seed?: number): Battle {
  const b = new Battle(seed);
  let id = 1;
  const place = (entries: BattleEntry[], side: Side) => {
    const x = side === 'player' ? 8000 : MAP_W - 8000;
    const heading = side === 'player' ? 20 : 200;
    const spacing = Math.min(3000, (MAP_H - 6000) / Math.max(1, entries.length));
    entries.forEach((e, i) => {
      const y = MAP_H / 2 + (i - (entries.length - 1) / 2) * spacing;
      const ship = createShip(id++, e.name, side, e.design, x + (side === 'player' ? i : -i) * 500, y, heading);
      if (e.ref) shipRefs.set(ship, e.ref);
      const dmg = Math.max(0, Math.min(0.9, e.damage ?? 0));
      for (const sec of Object.values(ship.sections)) sec.hp = sec.max * (1 - dmg);
      b.add(ship);
    });
  };
  place(setup.player, 'player');
  place(setup.enemy, 'enemy');
  return b;
}

const shipRefs = new WeakMap<Ship, string>();

export function summariseBattle(b: Battle): BattleResult {
  return {
    winner: b.winner ?? null,
    ships: b.ships.map((s) => {
      const secs = Object.values(s.sections);
      const hp = secs.reduce((a, x) => a + x.hp, 0);
      const max = secs.reduce((a, x) => a + x.max, 0);
      return { ref: shipRefs.get(s), name: s.name, side: s.side, sunk: s.sunk, damage: s.sunk ? 1 : 1 - hp / max };
    }),
  };
}

/** Prototype scenario: two ships a side meeting at about 18 km. */
export function createSkirmish(seed?: number): Battle {
  const b = new Battle(seed);
  b.add(createShip(1, 'ANS Harrowgate', 'player', ALDMARK_BATTLESHIP, 8000, 11000, 20));
  b.add(createShip(2, 'ANS Kestrel', 'player', ALDMARK_CRUISER, 9000, 14500, 20));
  b.add(createShip(3, 'VNS Grimward', 'enemy', VARNIA_BATTLESHIP, 30000, 15000, 200));
  b.add(createShip(4, 'VNS Sabre', 'enemy', VARNIA_CRUISER, 31000, 11500, 200));
  return b;
}

export interface Opponent {
  id: string;
  label: string;
  fleet: (player: ShipDesign) => BattleEntry[];
}

/** Opponents offered when test-firing a design. */
export const OPPONENTS: Opponent[] = [
  { id: 'mirror', label: 'Mirror match (a copy of your design)', fleet: (d) => [{ name: `VNS ${d.name.replace(/ class$/i, '')}`, design: d }] },
  { id: 'destroyer', label: 'Varnian destroyer (Lance class)', fleet: () => [{ name: 'VNS Lance', design: VARNIA_DESTROYER }] },
  { id: 'cruiser', label: 'Varnian light cruiser (Sabre class)', fleet: () => [{ name: 'VNS Sabre', design: VARNIA_CRUISER }] },
  { id: 'battleship', label: 'Varnian battleship (Grimward class)', fleet: () => [{ name: 'VNS Grimward', design: VARNIA_BATTLESHIP }] },
  {
    id: 'squadron',
    label: 'Varnian squadron (battleship and cruiser)',
    fleet: () => [
      { name: 'VNS Grimward', design: VARNIA_BATTLESHIP },
      { name: 'VNS Sabre', design: VARNIA_CRUISER },
    ],
  },
];

/** Test battle: one ship of the given design against a chosen opponent. */
export function testBattleSetup(design: ShipDesign, opponentId: string): BattleSetup {
  const opp = OPPONENTS.find((o) => o.id === opponentId) ?? OPPONENTS[0];
  return { player: [{ name: `ANS ${design.name.replace(/ class$/i, '')}`, design }], enemy: opp.fleet(design) };
}

/** Run a battle with both sides under AI control until one side is gone or time runs out. */
export function autoResolve(b: Battle, maxSeconds = 45 * 60, dt = 0.25): BattleResult {
  b.aiSides.add('player');
  b.aiSides.add('enemy');
  while (!b.winner && b.time < maxSeconds) {
    b.step(dt);
    b.takeEvents();
  }
  return summariseBattle(b);
}
