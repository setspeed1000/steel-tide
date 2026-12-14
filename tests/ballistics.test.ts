import { describe, expect, it } from 'vitest';
import {
  deMarrePenetration,
  effectiveThickness,
  fallAngle,
  impactAngle,
  impactVelocity,
  resolveHit,
  shellMass,
} from '../src/sim/ballistics';

describe('ballistics', () => {
  it('estimates plausible shell masses', () => {
    expect(shellMass(305)).toBeGreaterThan(350);
    expect(shellMass(305)).toBeLessThan(450);
    expect(shellMass(152)).toBeGreaterThan(40);
    expect(shellMass(152)).toBeLessThan(60);
  });

  it('gives roughly historical penetration for a 305 mm gun', () => {
    const atMuzzle = deMarrePenetration(820, shellMass(305), 305);
    expect(atMuzzle).toBeGreaterThan(450);
    expect(atMuzzle).toBeLessThan(650);
    const at15km = deMarrePenetration(impactVelocity(820, 305, 15000), shellMass(305), 305);
    expect(at15km).toBeGreaterThan(250);
    expect(at15km).toBeLessThan(400);
  });

  it('loses penetration with range and gains fall angle', () => {
    expect(impactVelocity(800, 305, 20000)).toBeLessThan(impactVelocity(800, 305, 5000));
    expect(fallAngle(305, 18000)).toBeGreaterThan(fallAngle(305, 6000));
  });

  it('tougher armour (higher K) resists more', () => {
    expect(deMarrePenetration(600, 400, 305, 2400)).toBeLessThan(deMarrePenetration(600, 400, 305, 2000));
  });

  it('computes impact angles and effective thickness', () => {
    expect(impactAngle('belt', 0, 0)).toBeCloseTo(0);
    expect(impactAngle('belt', 60, 0)).toBeCloseTo(60);
    expect(impactAngle('deck', 0, 20)).toBeCloseTo(70);
    expect(effectiveThickness(100, 60)).toBeCloseTo(200);
  });

  it('resolves outcomes', () => {
    const base = { shell: 'AP' as const, calibreMm: 305, muzzleVelocity: 820, range: 8000, horizontalAngle: 0, roll: 0.99 };
    expect(resolveHit({ ...base, plate: 'belt', plateMm: 200 }).outcome).toBe('penetration');
    expect(resolveHit({ ...base, plate: 'belt', plateMm: 600 }).outcome).toBe('nonpen');
    expect(resolveHit({ ...base, plate: 'belt', plateMm: 25 }).outcome).toBe('overpen');
    expect(resolveHit({ ...base, plate: 'belt', plateMm: 200, horizontalAngle: 85, roll: 0 }).outcome).toBe('ricochet');
    expect(resolveHit({ ...base, shell: 'HE', plate: 'belt', plateMm: 200 }).outcome).toBe('nonpen');
  });
});
