import { BackSide, BufferGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * The storybook look of the characters (flat colours, a thick black outline drawn as an inverted hull), for the
 * animals that live in the clearing, so they belong to the same world as the team's characters.
 */

const OUTLINE = new MeshBasicMaterial({ color: '#17110c', side: BackSide });

export function flat(color: string, roughness = 0.85): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness, metalness: 0, envMapIntensity: 0.45 });
}

export const ellipsoid = (rx: number, ry: number, rz: number, seg = 18): BufferGeometry => new SphereGeometry(1, seg, Math.round(seg * 0.7)).scale(rx, ry, rz);

/** The same shape pushed outwards along its normals: the black line around it. */
export function hull(geo: BufferGeometry, t: number): Mesh {
  let g = geo.clone();
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  g.computeVertexNormals();
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * t, p.getY(i) + n.getY(i) * t, p.getZ(i) + n.getZ(i) * t);
  return new Mesh(g, OUTLINE);
}

/** A part and its outline, together. */
export function inked(geo: BufferGeometry, mat: MeshStandardMaterial, t = 0.012): Group {
  const g = new Group();
  const m = new Mesh(geo, mat);
  m.castShadow = true;
  g.add(m, hull(geo, t));
  return g;
}
