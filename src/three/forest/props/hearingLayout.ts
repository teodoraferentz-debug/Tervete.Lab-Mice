/**
 * Where the stations of the Old Pine Park sound trail stand (metres, the player starts at the origin facing -Z).
 * They are spread around the start, 4–5 m away, the way they are along a real trail: you turn to find the next one,
 * then walk or teleport to it. The giant is across the river at the far end. This file is plain data so the forest
 * (which keeps plants off the trail) and the scene can both read it.
 */

export interface Spot {
  x: number;
  z: number;
}

export const STATIONS = {
  /** Behind-left: the rainbow xylophone. */
  xylophone: { x: -4.9, z: 0.5 },
  /** Ahead-left: three drums. */
  drums: { x: -3.9, z: -3.6 },
  /** Ahead-right: the tower of bells. */
  bells: { x: 3.9, z: -3.6 },
  /** Behind-right: the spot you stand on to hear four carved animals arc around you. */
  animals: { x: 3.4, z: 0.6 },
  /** The far bank of the river (the water and its muddy bank end at about z = -10.9): the giant. */
  giant: { x: 0, z: -12.4 },
  /** The viewpoint at the end of the spur, where you can look across the river at him. */
  bank: { x: 0, z: -3.7 },
} as const satisfies Record<string, Spot>;

/** The yaw that makes something built to face +Z look toward the player's start spot. */
export const facingStart = (x: number, z: number): number => Math.atan2(-x, -z);

/** The loop trail around the start, and the short spur from the start through the gateway to the river bank. */
export const LOOP: ReadonlyArray<readonly [number, number]> = [
  [0, -0.2],
  [-1.7, 0.2],
  [-3.1, 0.4],
  [-3.3, -1.2],
  [-2.7, -2.5],
  [-1.5, -3.3],
  [0, -3.7],
  [1.5, -3.3],
  [2.7, -2.5],
  [3.3, -1.2],
  [3.1, 0.4],
  [1.7, 0.2],
  [0, -0.2],
];
export const SPUR: ReadonlyArray<readonly [number, number]> = [
  [0, -0.2],
  [0, -2.0],
  [0, -3.7],
];

function distToSegment(px: number, pz: number, a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / len2));
  return Math.hypot(px - (a[0] + t * dx), pz - (a[1] + t * dz));
}

/** Is a point on (or within `margin` of) the trail? */
export function nearTrail(x: number, z: number, margin = 0.9): boolean {
  for (const path of [LOOP, SPUR]) {
    for (let i = 0; i < path.length - 1; i++) if (distToSegment(x, z, path[i]!, path[i + 1]!) < margin) return true;
  }
  return false;
}

/** Is a point at one of the stations (or the giant's meadow)? Nothing may grow there. */
export function nearStation(x: number, z: number): boolean {
  if (Math.hypot(x - STATIONS.giant.x, z - STATIONS.giant.z) < 3.2) return true;
  for (const key of ['xylophone', 'drums', 'bells', 'animals', 'bank'] as const) {
    const s = STATIONS[key];
    if (Math.hypot(x - s.x, z - s.z) < (key === 'animals' ? 2.6 : 1.9)) return true;
  }
  return false;
}
