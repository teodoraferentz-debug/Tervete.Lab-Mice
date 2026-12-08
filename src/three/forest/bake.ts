import { BufferAttribute, BufferGeometry, Mesh, Matrix4, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Fewer draw calls for a Quest 2: the still, opaque parts of a built object that look the same (same colour, textures
 * and finish) are merged into one mesh. Anything that moves, is pointed at, is transparent or is a hit proxy stays as it
 * is: pass what moves in `dynamic` (its whole subtree is left alone), or mark an object `userData.dynamic`/`userData.noBake`.
 * Meshes are merged in the frame of `root`, so `root` may itself be moved or scaled afterwards.
 */

type Std = Material & {
  color?: { getHexString(): string };
  emissive?: { getHexString(): string };
  roughness?: number;
  metalness?: number;
  map?: { uuid: string } | null;
  normalMap?: { uuid: string } | null;
  roughnessMap?: { uuid: string } | null;
  bumpMap?: { uuid: string } | null;
  flatShading?: boolean;
  envMapIntensity?: number;
  fog?: boolean;
};

/** Two materials with the same key look identical, so their meshes can share one. */
function keyOf(m: Std): string {
  return [m.type, m.color?.getHexString(), m.emissive?.getHexString(), m.roughness, m.metalness, m.map?.uuid, m.normalMap?.uuid, m.roughnessMap?.uuid, m.bumpMap?.uuid, m.flatShading, m.envMapIntensity, m.side, m.fog].join('|');
}

function bakeable(m: Mesh): boolean {
  const mat = m.material as Std | Std[];
  if (Array.isArray(mat) || !mat) return false;
  if (mat.visible === false || mat.transparent || mat.opacity < 1) return false;
  if (!/^Mesh(Standard|Lambert|Basic|Phong)Material$/.test(mat.type)) return false;
  const any = m as unknown as { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isSprite?: boolean };
  return !any.isInstancedMesh && !any.isSkinnedMesh && !any.isSprite && !m.userData.noBake && m.visible;
}

/** The geometry in the shape every mesh can share: non-indexed, with positions, normals and uvs only. */
function flat(m: Mesh, to: Matrix4): BufferGeometry {
  let g = m.geometry.clone();
  if (g.index) g = g.toNonIndexed();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const count = g.getAttribute('position').count;
  if (!g.getAttribute('uv')) g.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2), 2));
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
  g.morphAttributes = {};
  g.clearGroups();
  g.applyMatrix4(to);
  return g;
}

/** Merges look-alike static meshes under `root`. Returns how many meshes were removed. */
export function bakeStatic(root: Object3D, dynamic: Iterable<Object3D> = []): number {
  const skip = new Set(dynamic);
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const groups = new Map<string, Mesh[]>();
  const isStill = (o: Object3D): boolean => {
    for (let n: Object3D | null = o; n && n !== root.parent; n = n.parent) {
      if (skip.has(n) || n.userData.dynamic || n.userData.noBake) return false;
      if (n === root) break;
    }
    return true;
  };
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || !bakeable(m) || !isStill(m)) return;
    const key = keyOf(m.material as Std);
    groups.set(key, [...(groups.get(key) ?? []), m]);
  });
  let removed = 0;
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue;
    const parts = meshes.map((m) => flat(m, inverse.clone().multiply(m.matrixWorld)));
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    if (!merged) continue;
    const first = meshes[0]!;
    const out = new Mesh(merged, (first.material as Material).clone());
    out.userData.baked = true; // merged from several look-alike parts (the layout test measures the parts that were left)
    out.castShadow = meshes.some((m) => m.castShadow);
    out.receiveShadow = meshes.some((m) => m.receiveShadow);
    root.add(out);
    for (const m of meshes) {
      m.removeFromParent();
      m.geometry.dispose();
      removed++;
    }
    removed--; // the merged mesh itself
  }
  return removed;
}
