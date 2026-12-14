import { mulberry32, type Rng } from '../sim/rng';
import { autoResolve, createBattle, type BattleResult, type BattleSetup } from '../sim/scenario';
import type { HullType, ShipDesign } from '../sim/types';
import { autoDesign } from './autoDesign';
import { NATION_IDS, nextShipName, refreshBoardDesigns } from './data';
import { MONEY, REPAIR_COST, REPAIR_RATE, buildMonths, designCost, income, maintenance, shipPower } from './economy';
import { TECH_AREAS, applyResearch, techLimits } from './tech';
import type { CampaignShip, CampaignState, Engagement, Fleet, LogEntry, Nation, NationId, SeaZone } from './types';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const END_YEAR = 1945;
export const DECISIVE = 50; // war score that forces peace
export const MAX_WAR_MONTHS = 30;
export const BATTLE_CAP = 12; // ships per side in one battle
export const ENVOY_COST = 5 * MONEY;

export const dateKey = (s: CampaignState): string => `${s.year}-${String(s.month).padStart(2, '0')}`;
export const dateLabel = (s: CampaignState): string => `${MONTHS[s.month - 1]} ${s.year}`;
export const monthIndex = (s: CampaignState): number => (s.year - 1900) * 12 + s.month - 1;

export function newId(s: CampaignState, prefix: string): string {
  return `${prefix}${s.nextId++}`;
}

export function log(s: CampaignState, text: string, kind: LogEntry['kind'] = 'info'): void {
  s.log.push({ date: dateKey(s), text, kind });
  if (s.log.length > 300) s.log.splice(0, s.log.length - 300);
}

export const zone = (s: CampaignState, id: string): SeaZone => s.zones.find((z) => z.id === id)!;
export const fleetsIn = (s: CampaignState, zoneId: string, nation?: NationId): Fleet[] =>
  s.fleets.filter((f) => f.zone === zoneId && f.ships.length > 0 && (nation == null || f.nation === nation));
export const atWar = (s: CampaignState, a: NationId, b: NationId): boolean => s.nations[a].atWar.includes(b);
export const rivals = (id: NationId): NationId[] => NATION_IDS.filter((n) => n !== id);

/** Shortest route between zones, excluding the start. */
export function findRoute(s: CampaignState, from: string, to: string): string[] {
  if (from === to) return [];
  const prev = new Map<string, string>([[from, from]]);
  const q = [from];
  while (q.length) {
    const cur = q.shift()!;
    for (const n of zone(s, cur).links) {
      if (prev.has(n)) continue;
      prev.set(n, cur);
      if (n === to) {
        const path = [to];
        let p = cur;
        while (p !== from) {
          path.unshift(p);
          p = prev.get(p)!;
        }
        return path;
      }
      q.push(n);
    }
  }
  return [];
}

export function fleetPower(f: Fleet): number {
  return f.ships.reduce((a, sh) => a + shipPower(sh.design, sh.damage), 0);
}

export function nationPower(s: CampaignState, id: NationId): number {
  return s.fleets.filter((f) => f.nation === id).reduce((a, f) => a + fleetPower(f), 0);
}

// --- building ---------------------------------------------------------------

/** Why a nation cannot build this design right now, or null if it can. */
export function buildBlocker(s: CampaignState, id: NationId, d: ShipDesign): string | null {
  const lim = techLimits(s.nations[id], s.year);
  if (!lim.hulls.includes(d.hull)) return `${d.hull} hull not researched`;
  const cal = Math.max(...d.turrets.map((t) => t.calibreMm));
  if (cal > lim.maxCalibreMm) return `${cal} mm guns need more gun research (max ${lim.maxCalibreMm} mm)`;
  if (d.tonnage > lim.maxTonnage) return `${d.tonnage.toLocaleString('en-CA')} t is over the hull limit of ${lim.maxTonnage.toLocaleString('en-CA')} t`;
  return null;
}

export function queueBuild(s: CampaignState, id: NationId, design: ShipDesign): string | null {
  const block = buildBlocker(s, id, design);
  if (block) return block;
  const n = s.nations[id];
  s.queue.push({
    id: newId(s, 'b'),
    nation: id,
    design,
    shipName: nextShipName(n),
    cost: designCost(design),
    months: buildMonths(design),
    progress: 0,
  });
  return null;
}

export function cancelBuild(s: CampaignState, orderId: string): void {
  const i = s.queue.findIndex((o) => o.id === orderId);
  if (i < 0) return;
  const o = s.queue[i];
  // half of what was paid is recovered
  s.nations[o.nation].treasury += ((o.cost / o.months) * o.progress) / 2;
  s.queue.splice(i, 1);
}

function homeFleet(s: CampaignState, n: Nation): Fleet {
  let f = s.fleets.find((x) => x.nation === n.id && x.zone === n.homeZone && x.name === 'Home Fleet');
  if (!f) {
    f = { id: newId(s, 'f'), name: 'Home Fleet', nation: n.id, zone: n.homeZone, route: [], ships: [] };
    s.fleets.push(f);
  }
  return f;
}

// --- monthly economy --------------------------------------------------------

export interface MonthReport {
  income: number;
  maintenance: number;
  research: number;
  repairs: number;
  construction: number;
}

function runEconomy(s: CampaignState, n: Nation): MonthReport {
  const inc = income(s, n);
  const maint = maintenance(s, n.id);
  n.treasury += inc - maint;
  const spare = Math.max(0, inc - maint);

  const research = Math.min(Math.max(0, n.treasury), (spare * n.budget.research) / 100);
  n.treasury -= research;
  const done = applyResearch(n, research, s.year);
  if (done.length) {
    refreshBoardDesigns(n, s.year);
    if (n.id === s.player) for (const d of done) log(s, `Research complete: ${d}.`, 'research');
  }

  // repairs: ships in their home port
  let repairBudget = Math.min(Math.max(0, n.treasury), (spare * n.budget.repairs) / 100);
  let repairs = 0;
  for (const f of s.fleets.filter((x) => x.nation === n.id && x.zone === n.homeZone)) {
    for (const sh of f.ships) {
      if (sh.damage <= 0) continue;
      const fix = Math.min(sh.damage, REPAIR_RATE);
      const cost = designCost(sh.design) * fix * REPAIR_COST;
      const afford = Math.min(1, repairBudget / cost);
      if (afford <= 0) continue;
      sh.damage = Math.max(0, sh.damage - fix * afford);
      repairBudget -= cost * afford;
      repairs += cost * afford;
    }
  }
  n.treasury -= repairs;

  // shipyard: pays instalments in queue order while the treasury allows
  let construction = 0;
  for (const o of s.queue.filter((x) => x.nation === n.id)) {
    const instalment = o.cost / o.months;
    if (n.treasury < instalment) continue;
    n.treasury -= instalment;
    construction += instalment;
    o.progress++;
    if (o.progress >= o.months) {
      const ship: CampaignShip = { id: newId(s, 's'), name: o.shipName, design: o.design, damage: 0, commissioned: dateKey(s) };
      homeFleet(s, n).ships.push(ship);
      s.queue.splice(s.queue.indexOf(o), 1);
      if (n.id === s.player) log(s, `${n.shipPrefix} ${o.shipName} (${o.design.name}) commissioned and joined the Home Fleet.`, 'build');
      else log(s, `${n.name} commissioned ${n.shipPrefix} ${o.shipName}, a ${o.design.tonnage.toLocaleString('en-CA')} t ${o.design.hull.replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase())}.`, 'build');
    }
  }
  return { income: inc, maintenance: maint, research, repairs, construction };
}

// --- AI ---------------------------------------------------------------------

function aiPlan(s: CampaignState, n: Nation, rng: Rng): void {
  // research: lowest level first, hulls breaking ties
  const order = [...TECH_AREAS].sort((a, b) => n.research.levels[a] - n.research.levels[b] || (a === 'hulls' ? -1 : b === 'hulls' ? 1 : 0));
  n.research.focus = order[0];
  n.budget = { construction: 65, research: 25, repairs: 10 };

  // building
  const lim = techLimits(n, s.year);
  const inQueue = s.queue.filter((o) => o.nation === n.id).length;
  const slots = 1 + Math.floor(income(s, n) / (5 * MONEY));
  if (inQueue < slots && n.treasury > 4 * MONEY && maintenance(s, n.id) < income(s, n) * 0.45) {
    const weights: [HullType, number][] = lim.hulls.includes('battleship')
      ? [['battleship', 3], ['battlecruiser', lim.hulls.includes('battlecruiser') ? 1 : 0], ['lightCruiser', 2], ['destroyer', 2]]
      : [['preDreadnought', 3], ['heavyCruiser', 2], ['lightCruiser', 2], ['destroyer', 2]];
    const total = weights.reduce((a, [, w]) => a + w, 0);
    let r = rng() * total;
    let hull: HullType = weights[0][0];
    for (const [h, w] of weights) {
      if ((r -= w) < 0) {
        hull = h;
        break;
      }
    }
    queueBuild(s, n.id, autoDesign(hull, lim, `${n.adjective} ${s.year}`));
  }

  // fleets: gather in port, then act as one main fleet
  const mine = s.fleets.filter((f) => f.nation === n.id && f.ships.length > 0);
  const atHome = mine.filter((f) => f.zone === n.homeZone);
  if (atHome.length > 1) {
    const main = atHome[0];
    for (const f of atHome.slice(1)) {
      main.ships.push(...f.ships);
      f.ships = [];
    }
    main.route = [];
  }
  const enemies = n.atWar;
  for (const f of mine) {
    if (f.ships.length === 0) continue;
    const dmg = f.ships.reduce((a, x) => a + x.damage, 0) / f.ships.length;
    if (dmg > 0.3) {
      f.route = findRoute(s, f.zone, n.homeZone);
      continue;
    }
    if (f.zone === n.homeZone && dmg > 0.12) continue;
    if (f.route.length) continue;
    if (enemies.length) {
      // strongest-target logic: attack an enemy we outgun, otherwise defend home waters
      const foe = enemies.map((e) => ({ e, p: nationPower(s, e) })).sort((a, b) => a.p - b.p)[0];
      if (fleetPower(f) >= foe.p * 0.85) {
        const enemyFleet = s.fleets.filter((x) => x.nation === foe.e && x.ships.length).sort((a, b) => fleetPower(b) - fleetPower(a))[0];
        const target = enemyFleet && rng() < 0.5 ? enemyFleet.zone : s.nations[foe.e].homeZone;
        f.route = findRoute(s, f.zone, target);
      } else if (f.zone !== n.homeZone) {
        f.route = findRoute(s, f.zone, n.homeZone);
      }
    } else if (rng() < 0.25) {
      // peacetime: claim an unowned neighbouring zone, or come home
      const options = s.zones.filter((z) => z.controller === null && z.links.some((l) => zone(s, l).controller === n.id));
      if (options.length) f.route = findRoute(s, f.zone, options[Math.floor(rng() * options.length)].id);
      else if (f.zone !== n.homeZone) f.route = findRoute(s, f.zone, n.homeZone);
    }
  }
}

// --- diplomacy --------------------------------------------------------------

export function declareWar(s: CampaignState, a: NationId, b: NationId): void {
  if (atWar(s, a, b)) return;
  const A = s.nations[a];
  const B = s.nations[b];
  A.atWar.push(b);
  B.atWar.push(a);
  A.warScore[b] = 0;
  B.warScore[a] = 0;
  A.warMonths[b] = 0;
  B.warMonths[a] = 0;
  A.tension[b] = 100;
  B.tension[a] = 100;
  log(s, `WAR: ${A.name} and ${B.name} are at war.`, 'war');
}

export function makePeace(s: CampaignState, a: NationId, b: NationId, reason: string): void {
  const A = s.nations[a];
  const B = s.nations[b];
  const score = A.warScore[b] ?? 0;
  A.atWar = A.atWar.filter((x) => x !== b);
  B.atWar = B.atWar.filter((x) => x !== a);
  delete A.warScore[b];
  delete B.warScore[a];
  delete A.warMonths[b];
  delete B.warMonths[a];
  A.tension[b] = 30;
  B.tension[a] = 30;
  let text = `PEACE: ${A.name} and ${B.name} sign a peace (${reason}).`;
  if (Math.abs(score) >= DECISIVE) {
    const [win, lose] = score > 0 ? [A, B] : [B, A];
    win.warsWon++;
    lose.warsLost++;
    // the loser cedes its richest non-home zone, if it has one
    const ceded = s.zones.filter((z) => z.controller === lose.id && !z.port).sort((x, y) => y.trade - x.trade)[0];
    if (ceded) {
      ceded.controller = win.id;
      text += ` ${lose.name} cedes ${ceded.name} to ${win.name}.`;
    }
    win.treasury += 10 * MONEY;
    text += ` ${win.name} wins a decisive victory.`;
  }
  log(s, text, 'peace');
}

/** Player diplomacy: an envoy lowers tension with one rival. Once a month. */
export function sendEnvoy(s: CampaignState, to: NationId): string | null {
  const p = s.nations[s.player];
  if (atWar(s, s.player, to)) return 'Already at war; offer peace instead.';
  if (p.lastEnvoy === monthIndex(s)) return 'Only one envoy per month.';
  if (p.treasury < ENVOY_COST) return `An envoy costs ${ENVOY_COST.toFixed(2)} M.`;
  p.treasury -= ENVOY_COST;
  p.lastEnvoy = monthIndex(s);
  for (const [x, y] of [[s.player, to], [to, s.player]] as const) {
    s.nations[x].tension[y] = Math.max(0, (s.nations[x].tension[y] ?? 0) - 15);
  }
  log(s, `Envoy sent to ${s.nations[to].name}; tension eases.`, 'info');
  return null;
}

/** The AI accepts peace unless it is clearly winning. */
export function offerPeace(s: CampaignState, to: NationId): string | null {
  if (!atWar(s, s.player, to)) return 'Not at war.';
  const theirs = s.nations[to].warScore[s.player] ?? 0;
  if (theirs > 10) return `${s.nations[to].name} refuses: they believe they are winning (war score ${theirs.toFixed(0)}).`;
  makePeace(s, s.player, to, 'negotiated');
  return null;
}

function addWarScore(s: CampaignState, winner: NationId, loser: NationId, pts: number): void {
  if (!atWar(s, winner, loser)) return;
  s.nations[winner].warScore[loser] = (s.nations[winner].warScore[loser] ?? 0) + pts;
  s.nations[loser].warScore[winner] = (s.nations[loser].warScore[winner] ?? 0) - pts;
}

function runDiplomacy(s: CampaignState, rng: Rng): void {
  for (let i = 0; i < NATION_IDS.length; i++) {
    for (let j = i + 1; j < NATION_IDS.length; j++) {
      const a = NATION_IDS[i];
      const b = NATION_IDS[j];
      const A = s.nations[a];
      const B = s.nations[b];
      if (atWar(s, a, b)) {
        A.warMonths[b] = (A.warMonths[b] ?? 0) + 1;
        B.warMonths[a] = (B.warMonths[a] ?? 0) + 1;
        // blockades of home ports score every month
        if (fleetsIn(s, B.homeZone, a).length && !fleetsIn(s, B.homeZone, b).length) addWarScore(s, a, b, 3);
        if (fleetsIn(s, A.homeZone, b).length && !fleetsIn(s, A.homeZone, a).length) addWarScore(s, b, a, 3);
        const score = A.warScore[b] ?? 0;
        if (Math.abs(score) >= DECISIVE) makePeace(s, a, b, 'decisive result');
        else if ((A.warMonths[b] ?? 0) >= MAX_WAR_MONTHS) makePeace(s, a, b, 'war-weariness');
        continue;
      }
      // fleets in each other's waters, and a little friction every month
      let delta = rng() * 2.2 - 0.6;
      for (const f of s.fleets) {
        if (!f.ships.length) continue;
        const z = zone(s, f.zone);
        if ((f.nation === a && z.controller === b) || (f.nation === b && z.controller === a)) delta += 4;
      }
      const t = Math.max(0, Math.min(100, (A.tension[b] ?? 0) + delta));
      A.tension[b] = t;
      B.tension[a] = t;
      if (t >= 100) declareWar(s, a, b);
    }
  }
}

// --- movement, contact, control ----------------------------------------------

function moveFleets(s: CampaignState): void {
  for (const f of s.fleets) {
    if (f.route.length && f.ships.length) f.zone = f.route.shift()!;
  }
  s.fleets = s.fleets.filter((f) => f.ships.length > 0 || (f.zone === s.nations[f.nation].homeZone && f.name === 'Home Fleet'));
}

function findContacts(s: CampaignState): Engagement[] {
  const out: Engagement[] = [];
  for (const z of s.zones) {
    const present = NATION_IDS.filter((n) => fleetsIn(s, z.id, n).length > 0);
    for (let i = 0; i < present.length; i++) {
      for (let j = i + 1; j < present.length; j++) {
        const [a, b] = [present[i], present[j]];
        if (!atWar(s, a, b)) continue;
        // the defender is whoever controls the zone, otherwise the second nation
        const [att, def] = z.controller === a ? [b, a] : [a, b];
        out.push({
          id: newId(s, 'e'),
          zone: z.id,
          attacker: { nation: att, fleetIds: fleetsIn(s, z.id, att).map((f) => f.id) },
          defender: { nation: def, fleetIds: fleetsIn(s, z.id, def).map((f) => f.id) },
        });
      }
    }
  }
  return out;
}

function updateControl(s: CampaignState): void {
  for (const z of s.zones) {
    if (z.port) continue;
    const present = NATION_IDS.filter((n) => fleetsIn(s, z.id, n).length > 0);
    if (present.length !== 1) continue;
    const n = present[0];
    if (z.controller === n) continue;
    if (z.controller === null || atWar(s, n, z.controller)) {
      const prev = z.controller;
      z.controller = n;
      if (prev) addWarScore(s, n, prev, 5);
      if (n === s.player || prev === s.player || prev) log(s, `${s.nations[n].name} takes control of ${z.name}${prev ? ` from ${s.nations[prev].name}` : ''}.`, 'info');
    }
  }
}

// --- battles ----------------------------------------------------------------

function engagementShips(s: CampaignState, side: Engagement['attacker']): CampaignShip[] {
  return s.fleets
    .filter((f) => side.fleetIds.includes(f.id))
    .flatMap((f) => f.ships)
    .sort((a, b) => shipPower(b.design, b.damage) - shipPower(a.design, a.damage))
    .slice(0, BATTLE_CAP);
}

/** Battle setup for an engagement; the given nation fights on the 'player' side. */
export function engagementSetup(s: CampaignState, e: Engagement, playerSide: NationId): BattleSetup {
  const [mine, theirs] = e.attacker.nation === playerSide ? [e.attacker, e.defender] : [e.defender, e.attacker];
  const entry = (side: Engagement['attacker']) => (sh: CampaignShip) => ({
    name: `${s.nations[side.nation].shipPrefix} ${sh.name}`,
    design: sh.design,
    ref: sh.id,
    damage: sh.damage,
  });
  return { player: engagementShips(s, mine).map(entry(mine)), enemy: engagementShips(s, theirs).map(entry(theirs)) };
}

export interface BattleSummary {
  zone: string;
  sides: { nation: NationId; lost: string[]; damaged: number; tonnageLost: number }[];
  winner: NationId | null;
}

/** Apply a finished battle (fought or auto-resolved) to the campaign. `playerSide` is the nation that was on the battle's 'player' side. */
export function applyBattle(s: CampaignState, e: Engagement, playerSide: NationId, r: BattleResult): BattleSummary {
  const otherSide = e.attacker.nation === playerSide ? e.defender.nation : e.attacker.nation;
  const nationOf = (side: 'player' | 'enemy') => (side === 'player' ? playerSide : otherSide);
  const byId = new Map<string, { fleet: Fleet; ship: CampaignShip }>();
  for (const f of s.fleets) for (const ship of f.ships) byId.set(ship.id, { fleet: f, ship });

  const sides = new Map<NationId, BattleSummary['sides'][number]>();
  for (const n of [playerSide, otherSide]) sides.set(n, { nation: n, lost: [], damaged: 0, tonnageLost: 0 });
  for (const rs of r.ships) {
    const hit = rs.ref ? byId.get(rs.ref) : undefined;
    if (!hit) continue;
    const sum = sides.get(nationOf(rs.side))!;
    if (rs.sunk) {
      hit.fleet.ships = hit.fleet.ships.filter((x) => x !== hit.ship);
      sum.lost.push(rs.name);
      sum.tonnageLost += hit.ship.design.tonnage;
    } else {
      if (rs.damage > hit.ship.damage + 0.02) sum.damaged++;
      hit.ship.damage = Math.max(hit.ship.damage, rs.damage);
    }
  }

  const a = sides.get(playerSide)!;
  const b = sides.get(otherSide)!;
  let winner: NationId | null = r.winner ? nationOf(r.winner) : null;
  if (!winner && a.tonnageLost !== b.tonnageLost) winner = a.tonnageLost < b.tonnageLost ? playerSide : otherSide;
  const pts = Math.round(b.tonnageLost / 1000 - a.tonnageLost / 1000);
  if (pts > 0) addWarScore(s, playerSide, otherSide, pts);
  else if (pts < 0) addWarScore(s, otherSide, playerSide, -pts);
  if (winner) addWarScore(s, winner, winner === playerSide ? otherSide : playerSide, 4);

  // the loser's surviving fleets fall back toward home
  const loser = winner === playerSide ? otherSide : winner === otherSide ? playerSide : null;
  if (loser) {
    const ids = e.attacker.nation === loser ? e.attacker.fleetIds : e.defender.fleetIds;
    for (const f of s.fleets.filter((x) => ids.includes(x.id) && x.ships.length)) {
      if (f.zone === s.nations[loser].homeZone) continue;
      f.route = findRoute(s, f.zone, s.nations[loser].homeZone);
      f.zone = f.route.shift() ?? f.zone;
    }
  }
  s.fleets = s.fleets.filter((f) => f.ships.length > 0 || (f.zone === s.nations[f.nation].homeZone && f.name === 'Home Fleet'));

  const z = zone(s, e.zone);
  const describe = (x: BattleSummary['sides'][number]) =>
    `${s.nations[x.nation].name} lost ${x.lost.length ? x.lost.join(', ') : 'no ships'}`;
  log(s, `Battle of ${z.name}: ${winner ? s.nations[winner].name + ' victory' : 'inconclusive'}. ${describe(a)}; ${describe(b)}.`, 'battle');
  return { zone: e.zone, sides: [a, b], winner };
}

/** Player declines battle: their fleets slip away toward home and the enemy gains a little. */
export function withdraw(s: CampaignState, e: Engagement): void {
  const mine = e.attacker.nation === s.player ? e.attacker : e.defender;
  const other = e.attacker.nation === s.player ? e.defender.nation : e.attacker.nation;
  for (const f of s.fleets.filter((x) => mine.fleetIds.includes(x.id))) {
    f.route = findRoute(s, f.zone, s.nations[s.player].homeZone);
    f.zone = f.route.shift() ?? f.zone;
  }
  addWarScore(s, other, s.player, 3);
  log(s, `Our fleet withdrew from ${zone(s, e.zone).name} without a fight.`, 'battle');
  s.pending = s.pending.filter((x) => x.id !== e.id);
}

export function autoResolveEngagement(s: CampaignState, e: Engagement, seed: number): BattleSummary {
  const side = e.attacker.nation === s.player || e.defender.nation === s.player ? s.player : e.attacker.nation;
  const setup = engagementSetup(s, e, side);
  const result = autoResolve(createBattle(setup, seed));
  s.pending = s.pending.filter((x) => x.id !== e.id);
  return applyBattle(s, e, side, result);
}

// --- the month --------------------------------------------------------------

export interface TurnResult {
  report: MonthReport;
  battles: BattleSummary[];
}

function checkEnd(s: CampaignState): void {
  const p = s.nations[s.player];
  if (p.warsLost >= 2) {
    s.over = { victory: false, text: `Two lost wars have broken ${p.name}'s navy. The Admiralty is dissolved.` };
    return;
  }
  const beaten = rivals(s.player).every((r) => s.nations[r].warsLost > 0 && p.warsWon > 0);
  if (p.warsWon >= 2 && beaten) {
    s.over = { victory: true, text: `Decisive victories over both rivals. ${p.name} rules the waves.` };
    return;
  }
  if (s.year > END_YEAR) {
    const ranked = [...NATION_IDS].sort((a, b) => nationPower(s, b) - nationPower(s, a));
    const won = ranked[0] === s.player;
    s.over = {
      victory: won,
      text: won ? `1946: ${p.name} has the strongest navy in the world.` : `1946: ${s.nations[ranked[0]].name} has the strongest navy. ${p.name} ends the era in second place or worse.`,
    };
  }
}

/**
 * Advance one month. Pending player battles must be resolved first.
 * AI-only battles are auto-resolved inside the turn; player battles are left in s.pending.
 */
export function advanceMonth(s: CampaignState): TurnResult {
  if (s.pending.length) throw new Error('Resolve pending battles first');
  if (s.over) throw new Error('Campaign is over');
  const rng = mulberry32(s.seed * 7919 + monthIndex(s));

  let report: MonthReport | null = null;
  for (const id of NATION_IDS) {
    const r = runEconomy(s, s.nations[id]);
    if (id === s.player) report = r;
  }
  for (const id of NATION_IDS) if (id !== s.player) aiPlan(s, s.nations[id], rng);

  moveFleets(s);
  const battles: BattleSummary[] = [];
  for (const e of findContacts(s)) {
    if (e.attacker.nation === s.player || e.defender.nation === s.player) s.pending.push(e);
    else battles.push(autoResolveEngagement(s, e, Math.floor(rng() * 1e9)));
  }
  updateControl(s);
  runDiplomacy(s, rng);

  s.month++;
  if (s.month > 12) {
    s.month = 1;
    s.year++;
    for (const n of Object.values(s.nations)) {
      n.baseIncome *= 1.02;
      refreshBoardDesigns(n, s.year);
    }
  }
  checkEnd(s);
  return { report: report!, battles };
}
