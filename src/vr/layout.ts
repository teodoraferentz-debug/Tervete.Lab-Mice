import { Vector3 } from 'three';

/**
 * Where things sit in the headset, in metres, relative to the player's head when the session starts
 * (reference space "local": works the same seated or standing). The player faces -Z.
 */

/**
 * The map becomes a tabletop miniature: 8 map units × this scale ≈ 1.9 m wide (a smaller map, 1.5 m, was tried: the five zone labels then overlap). The five zones are close
 * together on the real map, so the table is centred on the park core (the average of the zones), which
 * is what sits in front of the player.
 */
export const VR_MAP_SCALE = 0.24;
/** Chest height and an arm and a half ahead, tilted toward you like a lectern so its text can be read. */
export const VR_MAP_POSITION = new Vector3(0, -0.3, -1.15);
export const VR_MAP_TILT = 1;

/** Centre (x, z) of a set of zone positions, on the map's own axes. */
export function coreCenter(points: readonly Vector3[]): Vector3 {
  const c = new Vector3();
  for (const p of points) c.add(p);
  return points.length ? c.multiplyScalar(1 / points.length).setY(0) : c;
}

/** Where a point of the map lands on the table (before the player-anchored rotation and offset). */
export function tablePoint(mapPoint: Vector3, core: Vector3): Vector3 {
  return mapPoint.clone().sub(core).multiplyScalar(VR_MAP_SCALE).add(VR_MAP_POSITION);
}

/**
 * What the headset renders. The target is a Meta Quest 2 (about 1832 × 1920 per eye at 72 Hz, a 2020 mobile GPU): the
 * default is the balanced profile, which a frame-time governor steps down to "performance" if the headset cannot hold
 * the frame budget (it never steps back up mid-session, which would make the picture jump). The resolution scale can only
 * be chosen when the session starts; foveation, the tree count, particles and the animals can change at any time.
 */
export type VrProfileName = 'visual' | 'balanced' | 'performance';
export interface VrProfile {
  /** Framebuffer scale at the start of the session. */
  scale: number;
  /** Fixed foveated rendering: 0 off … 1 strongest. */
  foveation: number;
  /** Which quality tier of the scene to draw (see quality.ts). */
  tier: 'high' | 'medium' | 'low';
}
export const VR_PROFILES: Record<VrProfileName, VrProfile> = {
  visual: { scale: 1.15, foveation: 0, tier: 'high' },
  balanced: { scale: 1.0, foveation: 0.5, tier: 'medium' },
  performance: { scale: 0.85, foveation: 1, tier: 'low' },
};
export const VR_DEFAULT_PROFILE: VrProfileName = 'balanced';
/** 72 Hz is 13.9 ms a frame; a sustained average above this is a headset that is struggling. */
export const VR_BUDGET_MS = 15.2;

const VR_ORDER: VrProfileName[] = ['visual', 'balanced', 'performance'];
/** The next cheaper profile (the cheapest stays itself). */
export function cheaperProfile(name: VrProfileName): VrProfileName {
  return VR_ORDER[Math.min(VR_ORDER.length - 1, VR_ORDER.indexOf(name) + 1)] ?? 'performance';
}
