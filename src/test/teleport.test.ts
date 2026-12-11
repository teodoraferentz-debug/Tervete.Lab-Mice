import { describe, expect, it } from 'vitest';
import { pickSpot, SNAP_RADIUS, turnBetween, yawToward } from '../vr/teleport';

const SPOTS = [
  { x: 0, z: 0, name: 'Entrance' },
  { x: 2, z: -6, lookX: 3, lookZ: -6, name: 'First' },
  { x: -1.4, z: -10, lookX: -2.7, lookZ: -10, name: 'Second' },
];

describe('teleport spots', () => {
  it('picks the spot nearest to where the ray lands, and nothing when it lands far from every spot', () => {
    expect(pickSpot(SPOTS, 2.5, -5.2, 0, 0)?.name).toBe('First');
    expect(pickSpot(SPOTS, -0.8, -9, 0, 0)?.name).toBe('Second');
    expect(pickSpot(SPOTS, 8, -20, 0, 0)).toBeNull(); // open ground is not a destination
    expect(pickSpot(SPOTS, 2 + SNAP_RADIUS + 0.2, -6, 0, 0)).toBeNull();
  });

  it('never offers the spot you already stand on', () => {
    expect(pickSpot(SPOTS, 0.3, -0.2, 0.1, 0.1)).toBeNull();
    expect(pickSpot(SPOTS, 0.3, -0.2, 2, -6)?.name).toBe('Entrance'); // standing at the first, the entrance is a fine target
  });

  it('turns the visitor toward the activity by the shortest way', () => {
    // heading 0 looks along -Z; a point on the right (+X) is at a negative heading (turning left is positive)
    expect(yawToward(0, 0, 0, -4)).toBeCloseTo(0, 6);
    expect(yawToward(0, 0, 3, 0)).toBeCloseTo(-Math.PI / 2, 6);
    expect(yawToward(0, 0, -3, 0)).toBeCloseTo(Math.PI / 2, 6);
    expect(turnBetween(Math.PI * 0.9, -Math.PI * 0.9)).toBeCloseTo(Math.PI * 0.2, 6); // across the seam, not the long way round
    expect(turnBetween(0.2, 0.2)).toBe(0);
  });
});
