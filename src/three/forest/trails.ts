/**
 * Where the trails and their stations are (metres; the player starts at the origin facing -Z, a few steps from the
 * gateway). Every trail is one path that leads straight ahead from the gateway, with its stations on either side of it
 * about 5 m apart, the way they are along a real trail: you walk (or teleport) from one to the next. The path ends at the
 * river bank. This file is plain data so the forest (which keeps plants and trunks off the path) and the scenes read the same.
 */

export interface Spot {
  x: number;
  z: number;
}

/** The yaw that makes something built to face +Z look toward a point. */
export const facing = (x: number, z: number, toX: number, toZ: number): number => Math.atan2(toX - x, toZ - z);
/** The yaw that makes something built to face +Z look toward the player's start spot. */
export const facingStart = (x: number, z: number): number => facing(x, z, 0, 0);
/** The yaw that makes something at (x, z) face the path (which runs along x ≈ 0). */
export const facingPath = (x: number): number => (x < 0 ? Math.PI / 2 : -Math.PI / 2);

/**
 * Where a visitor may teleport to: a spot in front of an activity, at a comfortable distance to reach it and see all of
 * it, turned toward it (`lookX`, `lookZ`). Teleporting is possible only to these spots.
 */
export interface StandSpot extends Spot {
  /** The point the visitor is turned toward on arrival (the activity). */
  lookX: number;
  lookZ: number;
  name: string;
}

/** The spot `dist` metres in front of something at `at` that faces `face` (a yaw: it looks along local +Z), turned toward it. */
export const standBefore = (at: Spot, face: number, dist: number, name: string): StandSpot => ({
  x: at.x + Math.sin(face) * dist,
  z: at.z + Math.cos(face) * dist,
  lookX: at.x,
  lookZ: at.z,
  name,
});

/** The start of every scene: where the player begins, facing the gateway. */
export const START_SPOT: StandSpot = { x: 0, z: 0, lookX: 0, lookZ: -4, name: 'Entrance' };

/** The mascot's statue and the welcome sign stand either side of the path just past the gateway. */
export const MONUMENT = {
  statue: { x: -1.65, z: -3.5 },
  sign: { x: 1.65, z: -3.5 },
} as const satisfies Record<string, Spot>;

/** The sound trail: four stations in a line along the path, and the giant across the river. */
export const STATIONS = {
  /** First, on the left: the rainbow xylophone. */
  xylophone: { x: -2.7, z: -5.5 },
  /** Second, on the right: three drums. */
  drums: { x: 2.8, z: -10.2 },
  /** Third, on the left: the tower of bells. */
  bells: { x: -2.7, z: -14.8 },
  /** Fourth: the avenue of four carved animals, with the listening spot on the path between them. */
  animals: { x: 0, z: -19.0 },
  /** The far bank of the river (the water and its muddy bank end at about z = -28.2): the giant. */
  giant: { x: 0, z: -32.2 },
  /** The viewpoint at the end of the path, where you can look across the river at him. */
  bank: { x: 0, z: -22.2 },
} as const satisfies Record<string, Spot>;

/**
 * The stations of the other trails (Sight, Smell, Touch), beside the path past the entrance: the first is the activity
 * that used to stand in front of the gateway (it comes first, to the right, just beyond the statue and the sign). The
 * Smell trail has a fourth, at the end of the path, where families fill their take-home sachet.
 */
export const SIDE_STATIONS = {
  first: { x: 3.3, z: -6.2 },
  second: { x: -3.2, z: -9.5 },
  third: { x: 3.2, z: -15.5 },
  fourth: { x: 3.2, z: -21.2 },
} as const satisfies Record<string, Spot>;

/** The path: from the start, through the gateway and between the monument and the sign, to the river bank. */
export const PATH: ReadonlyArray<readonly [number, number]> = [
  [0, -0.2],
  [0.2, -5],
  [-0.2, -10],
  [0.2, -15],
  [0, -19],
  [0, -22.2],
];

/** The camouflaged animals of the Sight trail (the third station), in the forest on the right of the path. */
export const HIDDEN_ANIMALS = {
  fox: { x: 6.2, z: -17.8 },
  owl: { x: 8.4, z: -14.6 },
  hare: { x: 5.4, z: -12.4 },
} as const satisfies Record<string, Spot>;

function distToSegment(px: number, pz: number, a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / len2));
  return Math.hypot(px - (a[0] + t * dx), pz - (a[1] + t * dz));
}

/** Distance from a point to the path. */
export function distToPath(x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < PATH.length - 1; i++) best = Math.min(best, distToSegment(x, z, PATH[i]!, PATH[i + 1]!));
  return best;
}

/** Is a point on (or within `margin` of) the path? */
export function nearTrail(x: number, z: number, margin = 0.9): boolean {
  return distToPath(x, z) < margin;
}

/** Is a point at one of the stations, the monument or the giant's meadow? Nothing may grow there. */
export function nearStation(x: number, z: number): boolean {
  if (Math.hypot(x - STATIONS.giant.x, z - STATIONS.giant.z) < 4.2) return true;
  for (const key of ['xylophone', 'drums', 'bells', 'bank'] as const) if (Math.hypot(x - STATIONS[key].x, z - STATIONS[key].z) < 2.2) return true;
  if (Math.hypot(x - STATIONS.animals.x, z - STATIONS.animals.z) < 3.8) return true; // the avenue of animals
  for (const s of Object.values(SIDE_STATIONS)) if (Math.hypot(x - s.x, z - s.z) < 3.7) return true;
  for (const s of Object.values(MONUMENT)) if (Math.hypot(x - s.x, z - s.z) < 1.1) return true;
  for (const s of Object.values(HIDDEN_ANIMALS)) if (Math.hypot(x - s.x, z - s.z) < 1.8) return true;
  return false;
}
