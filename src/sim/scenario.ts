import { Battle, MAP_H, MAP_W, createShip } from './battle';
import { ALDMARK_BATTLESHIP, ALDMARK_CRUISER, VARNIA_BATTLESHIP, VARNIA_CRUISER } from './designs';
import type { ShipDesign, Side } from './types';

/** Prototype scenario: two ships a side meeting at about 18 km. */
export function createSkirmish(seed?: number): Battle {
  const b = new Battle(seed);
  b.add(createShip(1, 'ANS Harrowgate', 'player', ALDMARK_BATTLESHIP, 8000, 11000, 20));
  b.add(createShip(2, 'ANS Kestrel', 'player', ALDMARK_CRUISER, 9000, 14500, 20));
  b.add(createShip(3, 'VNS Grimward', 'enemy', VARNIA_BATTLESHIP, 30000, 15000, 200));
  b.add(createShip(4, 'VNS Sabre', 'enemy', VARNIA_CRUISER, 31000, 11500, 200));
  return b;
}

export interface BattleShipEntry {
  name: string;
  design: ShipDesign;
  /** Caller's id for the ship, echoed back in BattleResult. */
  ref?: string;
  /** Existing damage 0..1; scales section hit points down on creation. */
  damage?: number;
}

export interface BattleSetup {
  player: BattleShipEntry[];
  enemy: BattleShipEntry[];
}

export interface BattleResult {
  winner: Side | null;
  ships: { ref?: string; name: string; side: Side; sunk: boolean; damage: number }[];
}

/** Ships of each side form a line abreast on opposite flanks, heading toward each other. */
export function createBattle(setup: BattleSetup, seed?: number): Battle {
  const b = new Battle(seed);
  let id = 1;
  const place = (entries: BattleShipEntry[], side: Side) => {
    const n = entries.length;
    const spacing = Math.min(2500, (MAP_H - 8000) / Math.max(1, n - 1));
    entries.forEach((e, i) => {
      const y = MAP_H / 2 + (i - (n - 1) / 2) * spacing;
      const x = side === 'player' ? 8000 - (i % 2) * 1200 : MAP_W - 8000 + (i % 2) * 1200;
      const ship = createShip(id++, e.name, side, e.design, x, y, side === 'player' ? 10 : 190);
      ship.ref = e.ref;
      const dmg = Math.max(0, Math.min(0.9, e.damage ?? 0));
      if (dmg > 0) for (const sec of Object.values(ship.sections)) sec.hp = sec.max * (1 - dmg);
      b.add(ship);
    });
  };
  place(setup.player, 'player');
  place(setup.enemy, 'enemy');
  return b;
}

/** Remaining condition of every ship, for handing back to the campaign. */
export function summariseBattle(b: Battle): BattleResult {
  return {
    winner: b.winner,
    ships: b.ships.map((s) => {
      const secs = Object.values(s.sections);
      const hp = secs.reduce((a, x) => a + Math.max(0, x.hp), 0);
      const max = secs.reduce((a, x) => a + x.max, 0);
      const damage = s.sunk ? 1 : Math.min(0.95, 1 - hp / max + s.flooding / 400);
      return { ref: s.ref, name: s.name, side: s.side, sunk: s.sunk, damage: Math.max(0, damage) };
    }),
  };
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
