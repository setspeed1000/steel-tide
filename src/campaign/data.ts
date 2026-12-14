import type { HullType } from '../sim/types';
import { autoDesign } from './autoDesign';
import { MONEY } from './economy';
import { techLimits } from './tech';
import type { CampaignShip, CampaignState, Fleet, Nation, NationId, SeaZone } from './types';

export const NATION_IDS: NationId[] = ['aldmark', 'varnia', 'duskara'];

export const SHIP_NAMES: Record<NationId, string[]> = {
  aldmark: ['Harrowgate', 'Kestrel', 'Thornbury', 'Ashcombe', 'Wexley', 'Redmere', 'Brackenfell', 'Valemont', 'Merrow', 'Dunlarch', 'Oakhurst', 'Ravensholt', 'Highmoor', 'Larkspur', 'Wyvern', 'Steadfast', 'Gallant', 'Corriden', 'Fallowby', 'Saltash', 'Embervale', 'Hollin', 'Tamberlee', 'Westerkirk'],
  varnia: ['Grimward', 'Sabre', 'Volkarn', 'Drezna', 'Ostrel', 'Karvos', 'Belgard', 'Zarnek', 'Morvai', 'Tessik', 'Valdor', 'Krasna', 'Rhovan', 'Stravik', 'Dornak', 'Velka', 'Halvik', 'Brennik', 'Torvald', 'Uzhrin', 'Yaskov', 'Melnar', 'Pravik', 'Sorvenna'],
  duskara: ['Calvera', 'Merindo', 'Astoral', 'Orvieda', 'Salquin', 'Delmora', 'Esparro', 'Tiralda', 'Quintar', 'Morena', 'Valcara', 'Lustro', 'Ondaria', 'Selvane', 'Corvada', 'Amarel', 'Ravessa', 'Talmira', 'Sol Ardente', 'Brisena', 'Peralta', 'Caldora', 'Ysmara', 'Fuenmar'],
};

const ZONES: Omit<SeaZone, 'links'>[] = [
  { id: 'ald_home', name: 'Aldmark Roads', x: 110, y: 360, trade: 2.5, controller: 'aldmark', port: 'aldmark' },
  { id: 'greywater', name: 'Greywater Sound', x: 240, y: 220, trade: 1.2, controller: 'aldmark' },
  { id: 'saltmarsh', name: 'Saltmarsh Banks', x: 240, y: 510, trade: 1.2, controller: 'aldmark' },
  { id: 'northreach', name: 'Northern Reach', x: 420, y: 110, trade: 1.0, controller: null },
  { id: 'central', name: 'Central Deep', x: 450, y: 350, trade: 1.5, controller: null },
  { id: 'southshelf', name: 'Southern Shelf', x: 420, y: 600, trade: 1.0, controller: null },
  { id: 'corve', name: 'Corve Isles', x: 610, y: 260, trade: 1.3, controller: null },
  { id: 'windward', name: 'Windward Passage', x: 610, y: 460, trade: 1.3, controller: null },
  { id: 'ironshoals', name: 'Iron Shoals', x: 640, y: 80, trade: 1.0, controller: null },
  { id: 'thornsea', name: 'Thornsea', x: 790, y: 250, trade: 1.2, controller: 'varnia' },
  { id: 'var_home', name: 'Varnian Bight', x: 900, y: 110, trade: 2.5, controller: 'varnia', port: 'varnia' },
  { id: 'ember', name: 'Ember Strait', x: 790, y: 440, trade: 1.2, controller: 'duskara' },
  { id: 'lantern', name: 'Lantern Bay', x: 650, y: 630, trade: 1.0, controller: 'duskara' },
  { id: 'dus_home', name: 'Duskaran Gulf', x: 900, y: 590, trade: 2.5, controller: 'duskara', port: 'duskara' },
];

const LINKS: [string, string][] = [
  ['ald_home', 'greywater'], ['ald_home', 'saltmarsh'], ['ald_home', 'central'],
  ['greywater', 'northreach'], ['greywater', 'central'],
  ['saltmarsh', 'central'], ['saltmarsh', 'southshelf'],
  ['northreach', 'ironshoals'], ['northreach', 'corve'],
  ['central', 'corve'], ['central', 'windward'], ['central', 'southshelf'],
  ['corve', 'ironshoals'], ['corve', 'thornsea'], ['corve', 'windward'],
  ['ironshoals', 'var_home'], ['ironshoals', 'thornsea'],
  ['thornsea', 'var_home'], ['thornsea', 'ember'],
  ['windward', 'ember'], ['windward', 'lantern'],
  ['southshelf', 'lantern'],
  ['ember', 'dus_home'], ['lantern', 'dus_home'],
];

export function makeZones(): SeaZone[] {
  return ZONES.map((z) => ({
    ...z,
    trade: Math.round(z.trade * MONEY * 100) / 100,
    links: LINKS.filter(([a, b]) => a === z.id || b === z.id).map(([a, b]) => (a === z.id ? b : a)),
  }));
}

function makeNation(id: NationId, name: string, adjective: string, prefix: string, colour: number, homeZone: string): Nation {
  return {
    id,
    name,
    adjective,
    shipPrefix: prefix,
    colour,
    homeZone,
    baseIncome: 6 * MONEY,
    treasury: 20 * MONEY,
    budget: { construction: 60, research: 30, repairs: 10 },
    research: {
      focus: 'hulls',
      levels: { guns: 0, armour: 0, propulsion: 0, hulls: 0 },
      progress: { guns: 0, armour: 0, propulsion: 0, hulls: 0 },
    },
    tension: {},
    atWar: [],
    warScore: {},
    warMonths: {},
    warsWon: 0,
    warsLost: 0,
    designs: [],
    namesUsed: 0,
  };
}

export function nextShipName(n: Nation): string {
  const pool = SHIP_NAMES[n.id];
  const i = n.namesUsed++;
  const round = Math.floor(i / pool.length);
  return pool[i % pool.length] + (round > 0 ? ` ${['', 'II', 'III', 'IV', 'V'][Math.min(4, round)]}` : '');
}


/** Refresh the navy board's standard designs for every hull the nation can build. */
export function refreshBoardDesigns(n: Nation, year: number): void {
  const lim = techLimits(n, year);
  const keep = n.designs.filter((d) => !d.name.startsWith('Board '));
  const board = lim.hulls.map((h) => {
    const d = autoDesign(h, lim, `Board ${year}`);
    d.name = `Board ${year} ${h === 'preDreadnought' ? 'pre-dreadnought' : h.replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase())}`;
    return d;
  });
  n.designs = [...board, ...keep];
}

export function newCampaign(seed = Date.now() % 1_000_000, player: NationId = 'aldmark'): CampaignState {
  const nations: Record<NationId, Nation> = {
    aldmark: makeNation('aldmark', 'Aldmark', 'Aldmarkan', 'ANS', 0x7fd1ff, 'ald_home'),
    varnia: makeNation('varnia', 'Varnia', 'Varnian', 'VNS', 0xff7a6b, 'var_home'),
    duskara: makeNation('duskara', 'Duskara', 'Duskaran', 'DNS', 0xf2c14e, 'dus_home'),
  };
  nations.aldmark.tension = { varnia: 40, duskara: 25 };
  nations.varnia.tension = { aldmark: 40, duskara: 35 };
  nations.duskara.tension = { aldmark: 25, varnia: 35 };

  const s: CampaignState = {
    version: 1,
    seed,
    year: 1900,
    month: 1,
    player,
    nations,
    zones: makeZones(),
    fleets: [],
    queue: [],
    pending: [],
    log: [],
    nextId: 1,
  };

  for (const n of Object.values(nations)) {
    refreshBoardDesigns(n, 1900);
    const byHull = (h: HullType) => n.designs.find((d) => d.hull === h)!;
    const mk = (h: HullType): CampaignShip => ({ id: `s${s.nextId++}`, name: nextShipName(n), design: byHull(h), damage: 0, commissioned: '1899-12' });
    const main: Fleet = {
      id: `f${s.nextId++}`,
      name: 'Home Fleet',
      nation: n.id,
      zone: n.homeZone,
      route: [],
      ships: [mk('preDreadnought'), mk('preDreadnought'), mk('heavyCruiser'), mk('lightCruiser'), mk('lightCruiser')],
    };
    const flotilla: Fleet = {
      id: `f${s.nextId++}`,
      name: 'Destroyer Flotilla',
      nation: n.id,
      zone: n.homeZone,
      route: [],
      ships: [mk('destroyer'), mk('destroyer'), mk('destroyer'), mk('destroyer')],
    };
    s.fleets.push(main, flotilla);
  }
  s.log.push({ date: '1900-01', text: 'January 1900. The Admiralty awaits your orders.', kind: 'info' });
  return s;
}
