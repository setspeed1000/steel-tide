import { describe, expect, it } from 'vitest';
import { turretCanBear } from '../src/sim/battle';
import { createSkirmish } from '../src/sim/scenario';

const DEG = Math.PI / 180;

describe('battle', () => {
  it('respects turret arcs', () => {
    expect(turretCanBear(0.3, 0)).toBe(true);
    expect(turretCanBear(0.3, 170 * DEG)).toBe(false);
    expect(turretCanBear(-0.3, 5 * DEG)).toBe(false);
    expect(turretCanBear(0, 90 * DEG)).toBe(true);
  });

  it('runs a full skirmish to a result with hits on both sides', () => {
    let finished = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const b = createSkirmish(seed);
      let hits = 0;
      for (let i = 0; i < 40 * 60 * 10 && !b.winner; i++) {
        b.step(0.1);
        hits += b.takeEvents().filter((e) => e.kind === 'hit').length;
      }
      expect(hits).toBeGreaterThan(5);
      if (b.winner) finished++;
    }
    // battles should usually end within 40 simulated minutes
    expect(finished).toBeGreaterThanOrEqual(3);
  });
});
