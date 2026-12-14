# Steel Tide

An original top-down naval strategy game for the browser, set 1900 to 1945. Design warships from hull types with slots, run a navy through a campaign, and fight battles where real armour penetration decides the outcome.

Current state: **ship designer + battle prototype**. The game opens in the designer; design a ship, then test it in battle.

## Run

```bash
npm install
npm run dev      # open the printed localhost URL
npm test         # penetration maths and battle simulation tests
npm run build    # production build in dist/
```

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
- `src/game/DesignerScene.ts`, `src/ui/designerPanel.ts`: designer screen.
- `src/game/BattleScene.ts`: Phaser rendering and input.
- `src/ui/hud.ts`: DOM overlay (ship panel, battle log, controls).

## Roadmap

1. Battle prototype (this)
2. Ship designer: hull types with slots, weight, cost and stability checks (done)
3. Campaign: monthly turns, budget, research, shipyard, strategic map
4. Beginner polish: tutorial, advisor hints, starter designs
