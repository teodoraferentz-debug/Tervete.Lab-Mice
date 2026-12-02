import { Box3, Group, Mesh, Vector3, type Material, type Object3D } from 'three';
import type { Character } from '../../content/characters';
import { cloneModel, loadModel } from './loaders';

/**
 * The team's Blender characters, ready to stand in a scene: loaded once, the face parts given their own pivots
 * (so eyes can blink and mouths can move), and animated as a whole with a gentle idle, a talking nod and a hop
 * when poked. The models are static (no skeleton), so everything moves around the body as one piece, which
 * keeps the baked black outline in place.
 */

type Part = 'eye' | 'mouth' | 'mouthline' | 'wing';

export interface CharacterRig {
  /** Moves as a whole: bob, sway, hop. */
  holder: Group;
  /** The model, scaled and standing on y = 0. */
  model: Object3D;
  parts: Array<{ mesh: Mesh; part: Part; base: Vector3 }>;
  height: number;
}

const prepared = new WeakSet<Object3D>();

function partOf(m: Mesh): Part | null {
  const mat = m.material as Material;
  const n = mat?.name ?? '';
  if (/^(Ink|EyeShine)/.test(n)) return 'eye';
  if (/^MouthLine/.test(n)) return 'mouthline';
  if (/^(Mouth|Tongue|Teeth)/.test(n)) return 'mouth';
  if (/^Butterfly(Dark)?(\.|$)/.test(n)) return 'wing';
  return null;
}

/**
 * Gives each group of face parts one shared pivot (their common centre), so scaling them squashes the eyes shut
 * or opens the mouth in place. Done once on the loaded source: clones share the changed geometry.
 */
function prepare(source: Object3D): void {
  if (prepared.has(source)) return;
  prepared.add(source);
  const groups = new Map<Part, Mesh[]>();
  source.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const part = partOf(m);
    if (!part) return;
    m.userData.part = part;
    // mouth parts (the line, or the open mouth with tongue and teeth) share one pivot
    const key: Part = part === 'mouthline' ? 'mouth' : part;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  });
  for (const meshes of groups.values()) {
    const box = new Box3();
    for (const m of meshes) {
      m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox!);
    }
    const c = box.getCenter(new Vector3());
    for (const m of meshes) {
      m.geometry = m.geometry.clone().translate(-c.x, -c.y, -c.z);
      m.position.add(c.clone().multiply(m.scale));
    }
  }
}

/** Loads a character's model (null if the file is missing, e.g. in tests). */
export async function loadCharacter(c: Character): Promise<CharacterRig | null> {
  const source = await loadModel(`characters/${c.file}`);
  if (!source) return null;
  prepare(source);
  const model = cloneModel(source);
  const box = new Box3().setFromObject(model);
  const size = box.getSize(new Vector3());
  const k = c.height / Math.max(0.001, size.y);
  model.scale.multiplyScalar(k);
  box.setFromObject(model);
  model.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  const holder = new Group();
  holder.add(model);
  const parts: CharacterRig['parts'] = [];
  model.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    m.castShadow = !/^Outline/.test(m.name);
    m.receiveShadow = false;
    const part = m.userData.part as Part | undefined;
    if (part) parts.push({ mesh: m, part, base: m.scale.clone() });
  });
  return { holder, model, parts, height: c.height };
}

export interface Pose {
  time: number;
  motion: number;
  talking: boolean;
  /** seconds since it was poked (negative: not poked) */
  react: number;
  phase: number;
}

/** Idle breathing and sway, blinking, the mouth while talking, a flutter for butterflies, and the hop when poked. */
export function poseCharacter(rig: CharacterRig, p: Pose): void {
  const { time, motion, talking, react, phase } = p;
  const hop = react >= 0 && react < 0.6 ? Math.sin((react / 0.6) * Math.PI) * 0.15 * motion : 0;
  const talk = talking && motion ? Math.sin(time * 10) : 0;
  rig.holder.position.y = Math.sin(time * 1.3 + phase) * 0.004 * motion + hop + Math.abs(talk) * 0.012;
  rig.holder.rotation.z = Math.sin(time * 0.9 + phase) * 0.012 * motion + (react >= 0 && react < 1.2 ? Math.sin(react * 14) * 0.05 * (1 - react / 1.2) * motion : 0);
  rig.holder.rotation.x = talk * 0.014;
  rig.model.scale.y = rig.model.scale.x * (1 + Math.sin(time * 1.6 + phase) * 0.006 * motion + (hop > 0.01 ? -0.015 : 0));
  const blinkPhase = (time * 0.24 + phase * 0.37) % 1;
  const blink = motion && blinkPhase > 0.968 ? 0.1 : 1;
  const open = talking && motion ? 0.15 + Math.abs(Math.sin(time * 12 + Math.sin(time * 4.1))) * 0.85 : 0;
  for (const { mesh, part, base } of rig.parts) {
    switch (part) {
      case 'eye':
        mesh.scale.y = base.y * blink;
        break;
      case 'mouthline':
        mesh.scale.set(base.x * (1 - open * 0.18), base.y * (1 + open * 3.2), base.z);
        break;
      case 'mouth':
        mesh.scale.y = base.y * (0.8 + open * 0.45);
        break;
      case 'wing':
        mesh.scale.x = base.x * (0.55 + 0.45 * Math.abs(Math.sin(time * 9 + phase)));
        break;
    }
  }
}
