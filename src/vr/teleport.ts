/**
 * Teleporting goes only to prepared spots, each in front of an activity at a comfortable distance (see `StandSpot`): the
 * ray picks the nearest spot to where it hits the ground, and on arrival the visitor is turned toward the activity.
 */

export interface TeleportSpot {
  x: number;
  z: number;
  /** The point to face on arrival (omit to keep the heading). */
  lookX?: number;
  lookZ?: number;
  name: string;
}

/** How near to a spot the ray must land to choose it (metres). */
export const SNAP_RADIUS = 2.4;
/** Spots closer than this to the head are where you already are. */
const HERE = 0.5;

/** The spot nearest to the aimed point (within `radius`), leaving out the one you stand on. */
export function pickSpot<T extends TeleportSpot>(spots: readonly T[], aimX: number, aimZ: number, headX: number, headZ: number, radius = SNAP_RADIUS): T | null {
  let best: T | null = null;
  let bestD = radius;
  for (const s of spots) {
    if (Math.hypot(s.x - headX, s.z - headZ) < HERE) continue;
    const d = Math.hypot(s.x - aimX, s.z - aimZ);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

/** The heading (0 = along -Z, turning left is positive) that looks from one point to another. */
export function yawToward(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(-(toX - fromX), -(toZ - fromZ));
}

/** The shortest turn (-π..π) from one heading to another. */
export function turnBetween(from: number, to: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
