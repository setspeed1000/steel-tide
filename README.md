# Steel Tide

An original top-down naval strategy game for the browser, set 1900 to 1945. Design warships from hull types with slots, run a navy through a campaign, and fight battles where real armour penetration decides the outcome.

Current state: **campaign, ship designer and battles**. The game opens on a main menu: start a campaign, open the ship designer, or fight a quick battle.

## Run

```bash
npm install
npm run dev      # open the printed localhost URL
npm test         # penetration, battle, designer and campaign tests
npm run build    # production build in dist/
```

## Campaign

Monthly turns from January 1900 against two fictional rivals, Varnia and Duskara, on a map of 14 sea zones.

1. **Budget:** income is the economy plus trade from sea zones you control, minus fleet maintenance. Choose the share for research and repairs; the rest pays the shipyard or is saved.
2. **Research:** pick a focus among guns, armour, propulsion and hulls (focus gets half the money). Dreadnoughts unlock from 1906, battlecruisers from 1908. Research caps what the shipyard and designer allow.
3. **Shipyard:** build board designs or your own designer designs. Ships are paid monthly and join the Home Fleet when done.
4. **Fleets:** select a fleet, press Give orders (or right-click) and click a zone. Fleets move one zone a month, claim unowned zones and take enemy zones in wartime. Detach and merge squadrons.
5. **Contact:** hostile fleets in the same zone meet in battle. Fight it in the battle view, auto-resolve it (same simulation, both sides on AI) or withdraw. Sunk ships and damage carry back; ships repair in their home port.
6. **Diplomacy:** one tension meter per rival; 100 means war. Send envoys to cool things down, declare war, or offer peace. A war score of ±50 forces a decisive peace and the loser cedes a zone.

Win with two decisive wars that beat both rivals, or the strongest navy in 1946. Two lost wars end the game. Progress autosaves in the browser.

## Ship designer

1. Pick a hull type (destroyer to battleship). Each has a fixed displacement and fixed gun slots.
2. Fill slots with guns (calibre and single/twin/triple mounts, capped per slot).
3. Set belt, deck and turret armour, and top speed.
4. Stay within weight, cost and stability. Live stats show speed, firepower and what your belt and deck stop, using the same penetration maths as the battle.
5. Save the design (browser storage) or test it against a chosen opponent.

## Battle controls

- Left-click a blue ship to select it; Shift-click to add more.
- Right-click water to move; right-click an enemy to set the target.
- Speed buttons in the ship panel; `H` toggles AP/HE.
- `Space` pause, `1`–`4` time speed, mouse wheel zoom, `WASD` or arrows pan.

## Layout

- `src/sim/ballistics.ts`: De Marre penetration, shell velocity decay, fall angle, impact angle, hit outcome.
- `src/sim/battle.ts`: movement, targeting, gunnery, damage, flooding, fires, sinking, enemy AI. No rendering, fully testable.
- `src/design/`: shared ship-design model. `hulls.ts` (hull types and slots), `blueprint.ts` (weights, cost, build time, stats, validation, `toShipDesign`), `storage.ts` (saved designs in localStorage key `steel-tide.designs`).
- `src/sim/designs.ts`, `src/sim/scenario.ts`: prototype ship designs, the skirmish, `createBattle(setup)`, test-battle opponents and `summariseBattle`.
- `src/campaign/`: campaign rules with no rendering. `data.ts` (nations, map, new game), `turn.ts` (monthly turn, AI, diplomacy, battles), `economy.ts`, `tech.ts`, `autoDesign.ts` (board and AI designs), `save.ts`.
- `src/game/CampaignScene.ts`, `src/ui/campaignUi.ts`: main menu, strategic map and campaign panels.
- `src/game/DesignerScene.ts`, `src/ui/designerPanel.ts`: designer screen.
- `src/game/BattleScene.ts`: Phaser rendering and input.
- `src/ui/hud.ts`: DOM overlay (ship panel, battle log, controls).

## Roadmap

1. Battle prototype (done)
2. Ship designer: hull types with slots, weight, cost and stability checks (done)
3. Campaign: monthly turns, budget, research, shipyard, strategic map (done)
4. Beginner polish: tutorial, advisor hints, starter designs
