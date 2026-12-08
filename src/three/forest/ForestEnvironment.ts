import {
  BackSide,
  Box3,
  DoubleSide,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedMesh,
  Euler,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  SphereGeometry,
  Texture,
  Vector3,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Fauna, FAUNA_SPOTS } from './Fauna';
import type { Interactable } from './interaction';
import { River } from './River';
import { SPOTS as MUSHROOM_SPOTS } from './mushrooms';
import { coneGeometry } from './propKit';
import { leafGeometry, leafTexture, type LeafKind } from './procedural';
import type { SoundKind } from './types';
import { nearStation, nearTrail } from './trails';
import { DwarfTown } from './DwarfTown';
import type { QualityTier } from '../quality';
import { mulberry32 } from '../util';
import { cloneModel, loadMap, loadModel, loadSky } from './loaders';

/** The mist at the horizon, matched to the skybox so the ground melts into the photographed forest. */
export const MIST = '#8f958f';

/** The light and mist of a place: each trail has its own, and the clearing eases from one to the next. */
export interface Mood {
  sun: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fog: string;
  fogDensity: number;
}

const MOOD_DEFAULT: Mood = { sun: '#ffe2b0', sunIntensity: 2.1, hemiSky: '#dfe8e6', hemiGround: '#4c5a3a', hemiIntensity: 1.1, fog: MIST, fogDensity: 0.03 };

/**
 * Light by trail, kept close to each other so it is one forest: Sight is a warm morning, Hearing clear and cool, Taste
 * a late golden afternoon in the village, Smell a soft lilac mist, Touch earthy amber. Keys are the guardian ids.
 */
export const MOODS: Record<string, Mood> = {
  default: MOOD_DEFAULT,
  skats: { sun: '#ffe0a0', sunIntensity: 2.4, hemiSky: '#e8efe0', hemiGround: '#5a6a3a', hemiIntensity: 1.15, fog: '#b3b39c', fogDensity: 0.028 },
  austina: { sun: '#eaf2ea', sunIntensity: 2.0, hemiSky: '#d6e6ea', hemiGround: '#40604a', hemiIntensity: 1.2, fog: '#9fb3b3', fogDensity: 0.03 },
  odzina: { sun: '#ffd29a', sunIntensity: 2.3, hemiSky: '#f0e6d8', hemiGround: '#5a5a3a', hemiIntensity: 1.1, fog: '#b9aa94', fogDensity: 0.026 },
  deguntins: { sun: '#f0e4ff', sunIntensity: 1.9, hemiSky: '#e2dcee', hemiGround: '#4a5a46', hemiIntensity: 1.15, fog: '#a9a2b4', fogDensity: 0.034 },
  plaukstina: { sun: '#ffd6a6', sunIntensity: 2.1, hemiSky: '#e6e0d2', hemiGround: '#5a4a30', hemiIntensity: 1.1, fog: '#aa9e8a', fogDensity: 0.03 },
};
/** The forest you can walk in is a good 55 m across; the floor goes much further, into the mist. */
const GROUND_RADIUS = 240;
const GROUND_REPEAT = 58 * (GROUND_RADIUS / 46);
const TRUNKS = 380;
const SHRUBS = 260;

interface Scatter {
  model: string;
  count: number;
  rMin: number;
  rMax: number;
  /** Final size in metres (height for plants, largest side for rocks), picked per instance from this range. */
  size: [number, number];
  /** Only in this arc in front of the player, around the stage (radians either side of straight ahead). */
  ahead?: number;
}

const SCATTER: Scatter[] = [
  { model: 'pine_sapling_small', count: 4, rMin: 5.2, rMax: 9, size: [2.4, 3.6], ahead: 1.2 },
  { model: 'fir_sapling', count: 3, rMin: 5.6, rMax: 9.5, size: [2.2, 3.2], ahead: 1.3 },
  { model: 'fern_02', count: 17, rMin: 2.2, rMax: 6.8, size: [0.5, 0.85] },
  { model: 'rock_moss_set_01', count: 5, rMin: 3, rMax: 7, size: [0.35, 0.8] },
  { model: 'tree_stump_01', count: 3, rMin: 2.8, rMax: 5.4, size: [0.45, 0.6] },
];

/** Where nothing may grow: the table and props, the characters, the basket, the gateway posts and the mushrooms. */
export function isBlocked(x: number, z: number): boolean {
  if (Math.abs(x) < 3 && z > 0.1 && z < 2.7) return true; // between the player and the screen camera
  if (Math.abs(x) < 1.45 && z < -0.2 && z > -2.2) return true; // the table and what stands on it
  if (Math.hypot(x - 1.95, z + 1.3) < 1.0) return true; // Annele, Sprīdītis, the Rūķis or the carved post
  if (Math.hypot(x + 1.8, z + 1.05) < 0.8) return true; // the basket
  if (Math.hypot(Math.abs(x) - 1.55, z + 2.1) < 0.5) return true;
  // the Hearing scene's trail, its stations and the giant's meadow
  if (nearTrail(x, z) || nearStation(x, z)) return true;
  if (FAUNA_SPOTS.some(([fx, fz, r]) => Math.hypot(x - fx, z - fz) < r)) return true;
  return MUSHROOM_SPOTS.some(([, mx, mz]) => Math.hypot(x - mx, z - mz) < 0.55);
}

/**
 * The Baltic pine clearing every scene stands in: a photographed misty-pine sky dome, a PBR forest floor,
 * pine trunks rising into the mist, and a ring of real (decimated) saplings, ferns, mossy rocks and stumps.
 * Everything is placed from a seed so the clearing is identical on every run. Origin = where the player
 * stands, on the floor, facing -Z.
 */
export class ForestEnvironment {
  readonly group = new Group();
  private readonly sky: Mesh;
  private readonly ground: Mesh;
  private readonly lights = new Group();
  private readonly sun = new DirectionalLight('#ffe2b0', 2.1);
  private readonly hemi = new HemisphereLight('#dfe8e6', '#4c5a3a', 1.1);
  private readonly trunks: InstancedMesh;
  private readonly crowns: InstancedMesh;
  private readonly scatter = new Group();
  private readonly litter = new Group();
  private readonly river = new River();
  private readonly fauna: Fauna;
  private readonly shrubs: InstancedMesh;
  private skyTexture: Texture | null = null;
  private populated = false;
  private disposed = false;
  private town: DwarfTown | null = null;
  private townOn = false;
  private dressed = false;
  private faunaWanted = true;
  private scene: Scene | null = null;
  private moodGoal: Mood = MOOD_DEFAULT;
  private readonly moodNow = { sun: new Color(MOOD_DEFAULT.sun), sunIntensity: MOOD_DEFAULT.sunIntensity, hemiSky: new Color(MOOD_DEFAULT.hemiSky), hemiGround: new Color(MOOD_DEFAULT.hemiGround), hemiIntensity: MOOD_DEFAULT.hemiIntensity, fog: new Color(MOOD_DEFAULT.fog), fogDensity: MOOD_DEFAULT.fogDensity };
  private scatterMeshes: Array<{ group: Object3D; rank: number }> = [];
  /** Plants, stumps and rocks you can poke (they sway or knock). Grows as the models load. */
  readonly items: Interactable[] = [];
  private readonly wobbles: Array<{ holder: Object3D; amp: number; phase: number; kind: string }> = [];
  sound: (kind: SoundKind, index?: number) => void = () => undefined;
  /** Called when the list of pointable things has grown. */
  onItems: (() => void) | null = null;

  constructor(private readonly seed = 2024) {
    this.sky = new Mesh(
      new SphereGeometry(90, 40, 20),
      new MeshBasicMaterial({ side: BackSide, fog: false, depthWrite: false, color: '#9aa39b' }),
    );
    this.sky.position.y = 1.6;
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.group.add(this.sky);

    const ground = new MeshStandardMaterial({
      map: loadMap('ground-diff', { srgb: true, repeatX: GROUND_REPEAT }),
      normalMap: loadMap('ground-nor', { repeatX: GROUND_REPEAT }),
      roughnessMap: loadMap('ground-rough', { repeatX: GROUND_REPEAT }),
      roughness: 1,
      color: '#aab282',
      envMapIntensity: 0.35,
    });
    this.ground = new Mesh(new CircleGeometry(GROUND_RADIUS, 72), ground);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.group.add(this.ground);

    // Pine trunks: one instanced mesh for the bark and one for the crowns, fogged into the mist.
    const bark = new MeshLambertMaterial({ map: loadMap('bark-diff', { srgb: true, repeatX: 2, repeatY: 9 }), color: '#b9a898' });
    const trunk = new CylinderGeometry(0.17, 0.27, 1, 8, 1, true).translate(0, 0.5, 0);
    this.trunks = new InstancedMesh(trunk, bark, TRUNKS);
    const crownGeo = mergeGeometries([
      new ConeGeometry(2.2, 3.6, 8).translate(0, 0, 0),
      new ConeGeometry(1.7, 3.2, 8).translate(0, 2.3, 0),
      new ConeGeometry(1.1, 2.6, 8).translate(0, 4.3, 0),
    ]);
    this.crowns = new InstancedMesh(crownGeo, new MeshLambertMaterial({ color: '#2a4a38' }), TRUNKS);
    this.layoutTrunks();
    this.group.add(this.trunks, this.crowns);

    // Undergrowth: low dark shrubs in the mist, so the forest has depth in every direction
    this.shrubs = new InstancedMesh(
      mergeGeometries([new SphereGeometry(0.5, 7, 5).translate(0, 0.35, 0), new SphereGeometry(0.38, 7, 5).translate(0.4, 0.25, 0.1), new SphereGeometry(0.33, 7, 5).translate(-0.35, 0.22, -0.2)]),
      new MeshLambertMaterial({ color: '#ffffff' }),
      SHRUBS,
    );
    this.layoutShrubs();
    this.group.add(this.shrubs, this.river.group);

    // The animals of the clearing (pointable, like the plants)
    this.fauna = new Fauna((k) => this.sound(k));
    this.items.push(...this.fauna.items);
    this.group.add(this.fauna.group);

    this.buildLitter();

    this.sun.position.set(-4, 9, 5);
    this.sun.target.position.set(0, 0, -1.2);
    this.sun.shadow.mapSize.set(1536, 1536);
    this.sun.shadow.camera.left = -2.2;
    this.sun.shadow.camera.right = 2.2;
    this.sun.shadow.camera.top = 2.2;
    this.sun.shadow.camera.bottom = -2.2;
    this.sun.shadow.camera.near = 4;
    this.sun.shadow.camera.far = 20;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.015;
    this.lights.add(this.hemi, this.sun, this.sun.target);
    this.group.add(this.lights, this.scatter, this.litter);
  }

  /** Fog and the skybox are scene-wide, so the Stage asks the environment to apply them. */
  applyTo(scene: Scene): void {
    this.scene = scene;
    scene.fog = new FogExp2(this.moodNow.fog, this.moodNow.fogDensity);
    scene.background = new Color(this.moodNow.fog);
  }

  /** Loads the sky and the scatter models in the background; the clearing is usable (with fog) meanwhile. */
  async load(): Promise<Texture | null> {
    if (this.populated) return this.skyTexture;
    this.populated = true;
    const [sky] = await Promise.all([loadSky().catch(() => null), this.populate()]);
    if (this.disposed) return null;
    this.onItems?.();
    if (sky) {
      this.skyTexture = sky;
      const mat = this.sky.material as MeshBasicMaterial;
      mat.map = sky;
      mat.color.set('#ffffff');
      mat.needsUpdate = true;
    }
    return sky;
  }

  /** Swaying of the plants you have poked, the river's flow, the animals. */
  /** Eases the light and mist to a trail's mood (a guardian id, or 'default' for the map and the finale). */
  setMood(id: string): void {
    this.moodGoal = MOODS[id] ?? MOOD_DEFAULT;
  }

  /** The mood being shown right now (it eases toward the goal). */
  get mood(): Readonly<typeof this.moodNow> {
    return this.moodNow;
  }

  private easeMood(dt: number, instant = false): void {
    const goal = this.moodGoal;
    const now = this.moodNow;
    const k = instant ? 1 : 1 - Math.exp(-dt * 2.2);
    now.sun.lerp(new Color(goal.sun), k);
    now.hemiSky.lerp(new Color(goal.hemiSky), k);
    now.hemiGround.lerp(new Color(goal.hemiGround), k);
    now.fog.lerp(new Color(goal.fog), k);
    now.sunIntensity += (goal.sunIntensity - now.sunIntensity) * k;
    now.hemiIntensity += (goal.hemiIntensity - now.hemiIntensity) * k;
    now.fogDensity += (goal.fogDensity - now.fogDensity) * k;
    this.sun.color.copy(now.sun);
    this.sun.intensity = now.sunIntensity;
    this.hemi.color.copy(now.hemiSky);
    this.hemi.groundColor.copy(now.hemiGround);
    this.hemi.intensity = now.hemiIntensity;
    const fog = this.scene?.fog;
    if (fog && 'density' in fog) {
      fog.color.copy(now.fog);
      fog.density = now.fogDensity;
      if (this.scene?.background instanceof Color) this.scene.background.copy(now.fog);
    }
    // the sky dome takes a faint tint of the mist so the horizon and the fog agree
    (this.sky.material as MeshBasicMaterial).color.set('#ffffff').lerp(now.fog, 0.22);
  }

  update(dt: number, time: number, motion: number): void {
    this.easeMood(dt);
    this.river.update(time, motion);
    this.fauna.update(time, dt, motion);
    const decay = Math.exp(-dt * 2.4);
    for (const w of this.wobbles) {
      if (w.amp < 0.0005) continue;
      w.amp *= decay;
      w.holder.rotation.z = Math.sin(time * 10 + w.phase) * w.amp * motion;
      w.holder.rotation.x = Math.cos(time * 8.3 + w.phase) * w.amp * 0.6 * motion;
    }
  }

  /** Fallen leaves, cones and twigs on the forest floor (a few instanced meshes: cheap for a headset). */
  private buildLitter(): void {
    const r = mulberry32(this.seed + 9);
    const spot = (): Vector3 => {
      for (;;) {
        const a = r() * Math.PI * 2;
        const d = 0.8 + Math.sqrt(r()) * 7;
        const p = new Vector3(Math.sin(a) * d, 0, -Math.cos(a) * d);
        if (Math.abs(p.x) < 0.95 && p.z < -0.75 && p.z > -1.6) continue; // under the table
        return p;
      }
    };
    const autumn = ['#b9722a', '#9c4a22', '#d3a23a', '#7a5a2a', '#a8321f', '#c08a3a', '#8a6a32'].map((c) => new Color(c));
    const m = new Matrix4();
    const q = new Quaternion();
    const e = new Quaternion();
    const up = new Vector3(0, 1, 0);
    (['oak', 'birch', 'maple', 'aspen'] as LeafKind[]).forEach((kind, ki) => {
      const count = 46;
      const mesh = new InstancedMesh(
        leafGeometry(kind, 0.085),
        new MeshStandardMaterial({ map: leafTexture('#d9ccaa', '#efe6cc', '#80704c'), roughness: 0.92, side: DoubleSide }),
        count,
      );
      for (let i = 0; i < count; i++) {
        const p = spot();
        q.setFromAxisAngle(up, r() * 6.28);
        e.setFromEuler(new Euler((r() - 0.5) * 0.25, 0, (r() - 0.5) * 0.25));
        m.compose(p.setY(0.004 + r() * 0.012 + ki * 0.001), q.multiply(e), new Vector3(1, 1, 1).multiplyScalar(0.8 + r() * 0.7));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, autumn[Math.floor(r() * autumn.length)]!);
      }
      mesh.receiveShadow = true;
      this.litter.add(mesh);
    });
    const cones = new InstancedMesh(coneGeometry(7), new MeshStandardMaterial({ color: '#6d4a2c', roughness: 0.95 }), 16);
    const twigs = new InstancedMesh(new CylinderGeometry(0.004, 0.007, 1, 5).rotateZ(Math.PI / 2), new MeshStandardMaterial({ color: '#5d4630', roughness: 1 }), 34);
    for (let i = 0; i < 16; i++) {
      const p = spot();
      q.setFromEuler(new Euler(0, r() * 6.28, Math.PI / 2));
      m.compose(p.setY(0.025), q, new Vector3(1, 1, 1).multiplyScalar(1 + r() * 0.5));
      cones.setMatrixAt(i, m);
    }
    for (let i = 0; i < 34; i++) {
      const p = spot();
      q.setFromAxisAngle(up, r() * 6.28);
      m.compose(p.setY(0.008), q, new Vector3(0.25 + r() * 0.4, 1 + r() * 0.5, 1));
      twigs.setMatrixAt(i, m);
    }
    this.litter.add(cones, twigs);
  }

  setQuality(tier: QualityTier): void {
    // Fewer saplings and ferns on a Quest-class GPU; the trunks are cheap (one draw call).
    const keep = tier.name === 'high' ? 1 : tier.name === 'medium' ? 0.75 : 0.5;
    for (const { group, rank } of this.scatterMeshes) group.visible = rank <= keep;
    this.sun.castShadow = tier.shadows;
    this.faunaWanted = tier.fauna;
    this.applyDressing();
  }

  /** The sky, floor and trees show or hide; the lights stay (AR still lights the miniature). */
  setDressing(on: boolean): void {
    this.dressed = on;
    this.applyDressing();
  }

  /**
   * The Taste scene stands in the Dwarf Town instead of the forest clearing: the town (built the first time it is
   * needed) replaces the trees, undergrowth, river and animals, while the sky and the lighting stay.
   */
  setTownMode(on: boolean): void {
    if (on === this.townOn) return;
    this.townOn = on;
    if (on && !this.town) {
      this.town = new DwarfTown();
      this.group.add(this.town.group);
    }
    this.applyDressing();
  }

  get townMode(): boolean {
    return this.townOn;
  }

  /** What can be poked in the surroundings (nothing in the town for now). */
  activeItems(): Interactable[] {
    return this.townOn ? [] : this.items;
  }

  private applyDressing(): void {
    const on = this.dressed;
    const forest = on && !this.townOn;
    this.sky.visible = on;
    this.ground.visible = on;
    for (const o of [this.trunks, this.crowns, this.scatter, this.litter, this.shrubs, this.river.group]) o.visible = forest;
    this.fauna.group.visible = forest && this.faunaWanted;
    if (this.town) this.town.group.visible = on && this.townOn;
  }

  setShadows(on: boolean): void {
    this.sun.castShadow = on;
  }

  dispose(): void {
    this.disposed = true;
    this.river.dispose();
    this.town?.dispose();
    this.group.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry && !m.userData.shared) m.geometry.dispose();
    });
  }

  // ── building ──────────────────────────────────────────────────────────────

  private layoutTrunks(): void {
    const rnd = mulberry32(this.seed);
    const m = new Matrix4();
    const q = new Quaternion();
    const s = new Vector3();
    const p = new Vector3();
    const up = new Vector3(0, 1, 0);
    const crownTint = [new Color('#27463a'), new Color('#2b4f3b'), new Color('#31553f')];
    for (let i = 0; i < TRUNKS; i++) {
      // spread over the whole walkable forest (area-uniform), keeping the clearing and the river free
      let x = 0;
      let z = 0;
      for (let tries = 0; tries < 30; tries++) {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(9 * 9 + rnd() * (85 * 85 - 9 * 9));
        x = Math.sin(a) * r;
        z = -Math.cos(a) * r;
        if (this.river.distanceTo(x, z) > 5.5 && !nearTrail(x, z, 2.6) && !nearStation(x, z)) break;
      }
      const h = 9 + rnd() * 6;
      const w = 0.55 + rnd() * 0.45;
      p.set(x, 0, z);
      q.setFromAxisAngle(up, rnd() * 6.28);
      s.set(w, h, w);
      m.compose(p, q, s);
      this.trunks.setMatrixAt(i, m);
      p.y = h * 0.7;
      s.set(w * 1.1, 0.9 + rnd() * 0.35, w * 1.1);
      m.compose(p, q, s);
      this.crowns.setMatrixAt(i, m);
      this.crowns.setColorAt(i, crownTint[i % 3]!);
    }
    this.trunks.instanceMatrix.needsUpdate = true;
    this.crowns.instanceMatrix.needsUpdate = true;
    if (this.crowns.instanceColor) this.crowns.instanceColor.needsUpdate = true;
  }

  private layoutShrubs(): void {
    const rnd = mulberry32(this.seed + 5);
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const greens = ['#2d4a2a', '#3a5a2c', '#4a5e30', '#35502f', '#5a6a34'].map((c) => new Color(c));
    for (let i = 0; i < SHRUBS; i++) {
      let x = 0;
      let z = 0;
      for (let tries = 0; tries < 30; tries++) {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(3.5 * 3.5 + rnd() * (70 * 70 - 3.5 * 3.5));
        x = Math.sin(a) * r;
        z = -Math.cos(a) * r;
        if (this.river.distanceTo(x, z) > 3.4 && !isBlocked(x, z)) break;
      }
      const sc = 0.7 + rnd() * 1.1;
      q.setFromAxisAngle(up, rnd() * 6.28);
      m.compose(new Vector3(x, 0, z), q, new Vector3(sc, sc * (0.8 + rnd() * 0.5), sc));
      this.shrubs.setMatrixAt(i, m);
      this.shrubs.setColorAt(i, greens[Math.floor(rnd() * greens.length)]!);
    }
    this.shrubs.instanceMatrix.needsUpdate = true;
    if (this.shrubs.instanceColor) this.shrubs.instanceColor.needsUpdate = true;
  }

  /** The sky dome travels with the viewer, so it is always the same far away however far they walk. */
  follow(viewerLocal: Vector3): void {
    this.sky.position.set(viewerLocal.x, viewerLocal.y, viewerLocal.z);
  }

  /** The nearest point of the river to a point, in the clearing's coordinates (the sound of the water comes from there). */
  riverNearest(p: Vector3): Vector3 {
    return this.river.nearest(p);
  }

  private async populate(): Promise<void> {
    const rnd = mulberry32(this.seed + 1);
    const up = new Vector3(0, 1, 0);
    for (const spec of SCATTER) {
      const source = await loadModel(spec.model);
      if (!source || this.disposed) continue;
      // Variants (a/b/c) live as separate top-level children: each placed instance picks one.
      const split = source.children.length > 1 && (spec.model.includes('sapling') || spec.model.includes('rock'));
      const variants = split ? source.children : [source];
      for (let i = 0; i < spec.count; i++) {
        const angle = spec.ahead !== undefined ? (rnd() * 2 - 1) * spec.ahead : rnd() * Math.PI * 2;
        const r = spec.rMin + rnd() * (spec.rMax - spec.rMin);
        const x = Math.sin(angle) * r;
        const z = -Math.cos(angle) * r;
        // Keep the table, its props and the player's own spot free.
        if (isBlocked(x, z) || Math.hypot(x, z) < 1.1) continue;
        const pick = variants[Math.floor(rnd() * variants.length)]!;
        const inst = cloneModel(pick);
        // Child variants keep their position inside the source file: recentre them on the ground.
        inst.position.set(0, 0, 0);
        const holder = new Group();
        holder.add(inst);
        holder.updateMatrixWorld(true);
        // Source files use whatever units their author liked: size every instance in metres.
        const dims = new Box3().setFromObject(inst).getSize(new Vector3());
        const natural = spec.model.includes('rock') ? Math.max(dims.x, dims.y, dims.z) : dims.y;
        const size = spec.size[0] + rnd() * (spec.size[1] - spec.size[0]);
        holder.scale.setScalar(size / Math.max(0.0001, natural));
        holder.position.set(x, 0, z);
        holder.quaternion.setFromAxisAngle(up, rnd() * Math.PI * 2);
        holder.traverse((o) => {
          const mesh = o as Mesh;
          if (!mesh.isMesh) return;
          mesh.userData.shared = true;
          // Own materials, so pointing at one plant does not light up all of them
          mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
        });
        this.scatter.add(holder);
        this.scatterMeshes.push({ group: holder, rank: (i + 1) / spec.count });
        const kind = spec.model.includes('fern') ? 'fern' : spec.model.includes('sapling') ? 'pine' : spec.model.includes('rock') ? 'rock' : 'stump';
        const wob = { holder, amp: 0, phase: rnd() * 6, kind };
        this.wobbles.push(wob);
        this.items.push({
          id: `env-${this.items.length}`,
          object: holder,
          kind: 'press',
          label: { fern: 'Fern', pine: 'Young pine', rock: 'Mossy rock', stump: 'Old stump' }[kind],
          accent: '#cfe6b0',
          onPress: () => {
            wob.amp = kind === 'rock' || kind === 'stump' ? 0.012 : 0.13;
            this.sound(kind === 'rock' || kind === 'stump' ? 'knock' : 'rustle');
          },
        });
      }
    }
  }
}
