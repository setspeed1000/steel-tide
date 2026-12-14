import { Battle, createShip } from './battle';
import { ALDMARK_BATTLESHIP, ALDMARK_CRUISER, VARNIA_BATTLESHIP, VARNIA_CRUISER } from './designs';

/** Prototype scenario: two ships a side meeting at about 18 km. */
export function createSkirmish(seed?: number): Battle {
  const b = new Battle(seed);
  b.add(createShip(1, 'ANS Harrowgate', 'player', ALDMARK_BATTLESHIP, 8000, 11000, 20));
  b.add(createShip(2, 'ANS Kestrel', 'player', ALDMARK_CRUISER, 9000, 14500, 20));
  b.add(createShip(3, 'VNS Grimward', 'enemy', VARNIA_BATTLESHIP, 30000, 15000, 200));
  b.add(createShip(4, 'VNS Sabre', 'enemy', VARNIA_CRUISER, 31000, 11500, 200));
  return b;
}
