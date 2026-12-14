# Steel Tide

An original top-down naval strategy game for the browser, set 1900 to 1945. Design warships from hull types with slots, run a navy through a campaign, and fight battles where real armour penetration decides the outcome.

Current state: **battle prototype** (2 ships a side, real-time with pause).

## Run

```bash
npm install
npm run dev      # open the printed localhost URL
npm test         # penetration maths and battle simulation tests
npm run build    # production build in dist/
```

## Controls

- Left-click a blue ship to select it; Shift-click to add more.
- Right-click water to move; right-click an enemy to set the target.
- Speed buttons in the ship panel; `H` toggles AP/HE.
- `Space` pause, `1`–`4` time speed, mouse wheel zoom, `WASD` or arrows pan.

## Layout

- `src/sim/ballistics.ts`: De Marre penetration, shell velocity decay, fall angle, impact angle, hit outcome.
- `src/sim/battle.ts`: movement, targeting, gunnery, damage, flooding, fires, sinking, enemy AI. No rendering, fully testable.
- `src/sim/designs.ts`, `src/sim/scenario.ts`: prototype ship designs and the opening skirmish.
- `src/game/BattleScene.ts`: Phaser rendering and input.
- `src/ui/hud.ts`: DOM overlay (ship panel, battle log, controls).

## Roadmap

1. Battle prototype (this)
2. Ship designer: hull types with slots, weight and stability checks
3. Campaign: monthly turns, budget, research, shipyard, strategic map
4. Beginner polish: tutorial, advisor hints, starter designs
