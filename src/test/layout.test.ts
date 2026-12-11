import { Box3, InstancedMesh, Matrix4, Mesh, Texture, Vector3, type Object3D } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GUARDIANS } from '../content/guardians';
import { cueTimes } from '../experience/timeline';
import { DwarfTown, PLAZA } from '../three/forest/DwarfTown';
import { Fauna } from '../three/forest/Fauna';
import { ForestEnvironment, isBlocked } from '../three/forest/ForestEnvironment';
import { ForestScene } from '../three/forest/ForestScene';
import { InteractionManager } from '../three/forest/interaction';
import { PATH, STATIONS, type StandSpot } from '../three/forest/trails';
import { RIVER_PATH } from '../three/forest/River';
import type { SceneCtx } from '../three/forest/types';

/**
 * Nothing may overlap: every scene is built, played to its end so everything has popped in, and the ground footprint of each
 * solid thing (props, characters, mushrooms, gateway posts, animals, houses, trees) is measured and compared. Footprints
 * that merely touch are fine; paths and the river are checked by distance.
 */

vi.mock('../three/forest/loaders', () => ({
  loadModel: () => Promise.resolve(null),
  loadMap: () => new Texture(),
  loadSky: () => Promise.resolve(new Texture()),
  cloneModel: (o: unknown) => o,
}));
beforeAll(() => {
  const base = new Proxy({}, { get: (_t, key) => (key === 'measureText' ? () => ({ width: 10 }) : typeof key === 'string' && key.startsWith('create') ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true });
  const ctx = new Proxy(base, { get: (t, key) => (key === 'createImageData' || key === 'getImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : (t as Record<string | symbol, unknown>)[key]), set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

interface Fp { name: string; x0: number; x1: number; z0: number; z1: number; y0: number; y1: number }

const visible = (o: Object3D | null): boolean => {
  for (let n = o; n; n = n.parent) if (!n.visible) return false;
  return true;
};

/** Footprint (world metres) of the solid, visible, non-instanced meshes under `root`. */
function footprint(root: Object3D, name: string): Fp | null {
  root.updateWorldMatrix(true, true);
  const box = new Box3();
  const tmp = new Box3();
  let any = false;
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || (o as { isSprite?: boolean }).isSprite || (m as InstancedMesh).isInstancedMesh || !visible(o)) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (!mat || mat.visible === false || mat.opacity === 0 || (mat as { blending?: number }).blending === 2) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    tmp.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
    if (!isFinite(tmp.min.x) || tmp.getSize(new Vector3()).length() > 60) return;
    box.union(tmp);
    any = true;
  });
  return any ? { name, x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z, y0: box.min.y, y1: box.max.y } : null;
}

const area = (a: Fp, b: Fp): number => {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const d = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w > 0.01 && d > 0.01 && h > 0.04 ? w * d : 0;
};
const fmt = (f: Fp) => `${f.name} [x ${f.x0.toFixed(2)}..${f.x1.toFixed(2)}, z ${f.z0.toFixed(2)}..${f.z1.toFixed(2)}, y ${f.y0.toFixed(2)}..${f.y1.toFixed(2)}]`;

/** Shortest distance from a point to a polyline. */
function distToPolyline(x: number, z: number, pts: ReadonlyArray<readonly [number, number]>): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i]!;
    const [bx, bz] = pts[i + 1]!;
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), z - (az + t * dz)));
  }
  return best;
}
/** Shortest distance from the edge/inside of a footprint to a polyline (0 when the path runs through it). */
function distFootprintToPolyline(f: Fp, pts: ReadonlyArray<readonly [number, number]>): number {
  let best = Infinity;
  const n = 14;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n; j++) {
      const x = f.x0 + ((f.x1 - f.x0) * i) / n;
      const z = f.z0 + ((f.z1 - f.z0) * j) / n;
      best = Math.min(best, distToPolyline(x, z, pts));
    }
  }
  return best;
}

/** A small thing (under 10 cm × 10 cm) lying wholly within another's footprint: it rests on it. */
function lyingOn(a: Fp, b: Fp): boolean {
  const inside = (s: Fp, big: Fp): boolean => (s.x1 - s.x0) * (s.z1 - s.z0) < 0.01 && s.x0 >= big.x0 - 0.01 && s.x1 <= big.x1 + 0.01 && s.z0 >= big.z0 - 0.01 && s.z1 <= big.z1 + 0.01;
  return inside(a, b) || inside(b, a);
}
/** Mushrooms grow in clusters: caps may just touch. */
const bothMushrooms = (a: Fp, b: Fp): boolean => a.name.includes('mushroom') && b.name.includes('mushroom');

interface Circle { name: string; x: number; z: number; r: number }
const insidePoly = (x: number, z: number, pts: Array<[number, number]>): boolean => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i]!;
    const [xj, zj] = pts[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
/** Distance from a circle's centre to a convex polygon (0 inside). */
function circleToPoly(c: Circle, pts: Array<[number, number]>): number {
  if (insidePoly(c.x, c.z, pts)) return 0;
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i]!;
    const [bx, bz] = pts[(i + 1) % pts.length]!;
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(c.x - (ax + t * dx), c.z - (az + t * dz)));
  }
  return best;
}
/** Penetration depth of two convex polygons (0 when apart), by the separating-axis test. */
function polysOverlap(a: Array<[number, number]>, b: Array<[number, number]>): number {
  let depth = Infinity;
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const [ax, az] = poly[i]!;
      const [bx, bz] = poly[(i + 1) % poly.length]!;
      const nx = az - bz;
      const nz = bx - ax;
      const len = Math.hypot(nx, nz);
      const project = (pts: Array<[number, number]>) => {
        const v = pts.map(([x, z]) => (x * nx + z * nz) / len);
        return [Math.min(...v), Math.max(...v)] as const;
      };
      const [a0, a1] = project(a);
      const [b0, b1] = project(b);
      const o = Math.min(a1, b1) - Math.max(a0, b0);
      if (o <= 0) return 0;
      depth = Math.min(depth, o);
    }
  }
  return depth;
}

const GATE_POSTS: Fp[] = [-1, 1].map((s) => ({ name: 'gateway post', x0: s * 1.55 - 0.075, x1: s * 1.55 + 0.075, z0: -2.175, z1: -2.025, y0: 0, y1: 2.55 }));

/** Everything solid in one guardian's scene, once it has all appeared. */
function solidsOf(guardianId: string): { fps: Fp[]; forest: boolean; spots: StandSpot[]; scene: ForestScene } {
  const g = GUARDIANS.find((x) => x.id === guardianId)!;
  const ctx: SceneCtx = { glow: new Texture(), beam: new Texture(), interaction: new InteractionManager(), sound: vi.fn(), speak: vi.fn(() => 1), envItems: () => [] };
  const scene = new ForestScene(g, ctx);
  scene.group.visible = true;
  const cues = cueTimes(g.pitchBeats);
  scene.start();
  for (let t = 0; t < 120; t += 1) scene.update(t, cues, t, 1, []);
  scene.group.updateMatrixWorld(true);
  const fps: Fp[] = [...GATE_POSTS];
  const gateway = (scene.props as unknown as { gateway?: { group: Object3D } }).gateway?.group;
  const add = (c: Object3D, name: string): void => {
    if (c === gateway || c.userData.trail || c.userData.baked) return;
    if (c.userData.split) c.children.forEach((k, n) => add(k, `${name}.${n}`));
    else {
      const f = footprint(c, c.userData.tag ? `${name}:${c.userData.tag}` : name);
      if (f && f.y1 > 0.06) fps.push(f);
    }
  };
  scene.props.group.children.forEach((c, i) => add(c, `${g.id}:prop${i}`));
  scene.monument.group.children.forEach((c, i) => add(c, `${g.id}:monument${i}`));
  const patch = (scene as unknown as { patch?: { group: Object3D } }).patch;
  patch?.group.children.forEach((c, i) => {
    const f = footprint(c, `${g.id}:mushroom${i}`);
    if (f && f.y1 > 0.06) fps.push(f);
  });
  return { fps, forest: g.sense !== 'taste', spots: scene.standSpots(), scene };
}

describe('layout: nothing overlaps', () => {
  for (const g of GUARDIANS) {
    it(`${g.name}: no two solid things in the scene overlap`, () => {
      const { fps } = solidsOf(g.id);
      const hits: string[] = [];
      for (let i = 0; i < fps.length; i++) {
        for (let j = i + 1; j < fps.length; j++) {
          const a = area(fps[i]!, fps[j]!);
          if (lyingOn(fps[i]!, fps[j]!)) continue; // a tiny thing resting on a bigger one is not a collision
          if (a > (bothMushrooms(fps[i]!, fps[j]!) ? 0.03 : 0.004)) hits.push(`${a.toFixed(3)} m²: ${fmt(fps[i]!)} × ${fmt(fps[j]!)}`);
        }
      }
      expect(hits, hits.join('\n')).toEqual([]);
    });
  }

  it('the forest scenes keep clear of the river, its bank and the animals of the clearing', () => {
    const bank = 2.7; // half the muddy bank's width
    const bad: string[] = [];
    const fauna = new Fauna(() => undefined);
    fauna.group.updateMatrixWorld(true);
    const animals: Fp[] = [];
    fauna.group.children.forEach((c, i) => {
      const f = footprint(c, `fauna${i}`);
      if (f && f.y1 > 0.06 && f.y0 < 2) animals.push(f);
    });
    for (const g of GUARDIANS.filter((x) => x.sense !== 'taste')) {
      const { fps } = solidsOf(g.id);
      for (const f of [...fps, ...animals]) {
        if (f.name.startsWith('fauna') && f.y1 - f.y0 > 3) continue; // the woodpecker's trunk is a plant
        if (distFootprintToPolyline(f, RIVER_PATH) < bank) bad.push(`in the river: ${fmt(f)}`);
      }
      for (const a of animals) {
        if (a.y1 - a.y0 > 3 || a.y0 < -0.05) continue; // trunk, flock of birds
        for (const f of fps) if (area(a, f) > 0.004 && f.name !== 'gateway post') bad.push(`${fmt(a)} × ${fmt(f)}`);
      }
    }
    expect([...new Set(bad)], [...new Set(bad)].join('\n')).toEqual([]);
  });

  it('the Hearing trail runs between the stations, never through one', () => {
    const { fps } = solidsOf('austina');
    const bad: string[] = [];
    for (const f of fps) {
      const d = distFootprintToPolyline(f, PATH);
      if (d < 0.5) bad.push(`on the path (${d.toFixed(2)} m): ${fmt(f)}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
    // every station is reachable: within a stone's throw of the loop
    for (const key of ['xylophone', 'drums', 'bells', 'animals'] as const) {
      expect(distToPolyline(STATIONS[key].x, STATIONS[key].z, PATH)).toBeLessThan(3.4);
    }
  });

  it('teleport spots: one in front of every activity, in the open, at a distance to reach it, turned toward it', () => {
    const expected: Record<string, number> = { skats: 4, deguntins: 5, plaukstina: 4, austina: 6, odzina: 9 }; // the start + one per activity
    for (const g of GUARDIANS) {
      const { spots, scene } = solidsOf(g.id);
      expect(spots.length, `${g.id}: spots ${spots.map((s) => s.name).join(', ')}`).toBe(expected[g.id]);
      expect(spots[0]!.name).toBe('Entrance');
      // every solid mesh of the scene that a person standing there would be inside of (30 cm margin)
      const boxes: Array<{ name: string; box: Box3 }> = [];
      scene.props.group.updateMatrixWorld(true);
      scene.props.group.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh || (m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh || !visible(m)) return;
        const mat = m.material as { visible?: boolean; transparent?: boolean };
        if (Array.isArray(mat) || mat.visible === false) return;
        const box = new Box3().setFromObject(m);
        const big = box.max.x - box.min.x > 6 || box.max.z - box.min.z > 6; // the path's posts and lanterns, merged into one mesh
        if (!big && box.max.y > 0.5 && box.min.y < 1.4) boxes.push({ name: m.name || m.geometry.type, box });
      });
      const bad: string[] = [];
      for (const s of spots) {
        for (const { name, box } of boxes) if (s.x > box.min.x - 0.3 && s.x < box.max.x + 0.3 && s.z > box.min.z - 0.3 && s.z < box.max.z + 0.3) bad.push(`${g.id} ${s.name} (${s.x.toFixed(1)}, ${s.z.toFixed(1)}) is inside ${name} [x ${box.min.x.toFixed(1)}..${box.max.x.toFixed(1)}, z ${box.min.z.toFixed(1)}..${box.max.z.toFixed(1)}]`);
        if (distToPolyline(s.x, s.z, RIVER_PATH) < 2.7) bad.push(`${g.id} ${s.name} is in the river`);
      }
      expect(bad, bad.join('\n')).toEqual([]);
      // the spots of the trail's stations are 1–2.6 m from what they face (the pavilion's roof needs the most)
      if (g.sense !== 'hearing') for (const s of spots.slice(1)) expect(Math.hypot(s.lookX - s.x, s.lookZ - s.z), `${g.id} ${s.name}`).toBeGreaterThan(0.9);
      if (g.sense !== 'hearing') for (const s of spots.slice(1)) expect(Math.hypot(s.lookX - s.x, s.lookZ - s.z), `${g.id} ${s.name}`).toBeLessThan(2.7);
    }
  });

  it('the entrance is clear: the first activity stands beside the path, past the statue and the sign', () => {
    for (const id of ['skats', 'deguntins', 'plaukstina']) {
      const { fps } = solidsOf(id);
      const bad: string[] = [];
      for (const f of fps) {
        if (f.name === 'gateway post' || f.name.includes('monument') || f.name.includes('mushroom')) continue;
        if (distFootprintToPolyline(f, PATH) < 0.5) bad.push(`on the path: ${fmt(f)}`);
        if (f.z1 > -3 && f.x0 < 1.3 && f.x1 > -1.3) bad.push(`in front of the gateway: ${fmt(f)}`); // the table is no longer there
      }
      expect(bad, `${id}: ${bad.join('\n')}`).toEqual([]);
      // and the first activity is there, on the right of the path (its sign and its things), not at the start
      const firstSpot = fps.filter((f) => f.x0 > 1.3 && f.z1 < -4 && f.z0 > -8.5 && f.y1 > 0.5);
      expect(firstSpot.length, `${id}: the first activity stands beside the path`).toBeGreaterThan(0);
    }
  });

  it('shrubs and trunks of the clearing keep off every scene, the trail and the stations', () => {
    const env = new ForestEnvironment();
    const shrubs = (env as unknown as { shrubs: InstancedMesh }).shrubs;
    const trunks = (env as unknown as { trunks: InstancedMesh }).trunks;
    const m = new Matrix4();
    const p = new Vector3();
    const sc = new Vector3();
    const all: Fp[] = [];
    for (const g of GUARDIANS.filter((x) => x.sense !== 'taste')) all.push(...solidsOf(g.id).fps);
    const bad: string[] = [];
    for (let i = 0; i < shrubs.count; i++) {
      shrubs.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      sc.setFromMatrixScale(m);
      const r = 0.45 * Math.max(sc.x, sc.z);
      for (const f of all) {
        if (p.x > f.x0 - r && p.x < f.x1 + r && p.z > f.z0 - r && p.z < f.z1 + r) bad.push(`shrub (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) in ${fmt(f)}`);
      }
      if (distToPolyline(p.x, p.z, PATH) < 0.55 + r * 0.5) bad.push(`shrub (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) on the trail`);
    }
    for (let i = 0; i < trunks.count; i++) {
      trunks.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(8);
    }
    expect([...new Set(bad)], [...new Set(bad)].join('\n')).toEqual([]);
    env.dispose();
  });

  it('no plant can grow under a solid thing: every footprint (and a margin around it) is a keep-out zone', () => {
    const bad: string[] = [];
    for (const g of GUARDIANS.filter((x) => x.sense !== 'taste')) {
      for (const f of solidsOf(g.id).fps) {
        if (f.y1 - f.y0 < 0.3 || f.name.includes('mushroom')) continue;
        const cx = (f.x0 + f.x1) / 2;
        const cz = (f.z0 + f.z1) / 2;
        const spots: Array<[number, number]> = [[cx, cz], [f.x0 + 0.1, f.z0 + 0.1], [f.x1 - 0.1, f.z0 + 0.1], [f.x0 + 0.1, f.z1 - 0.1], [f.x1 - 0.1, f.z1 - 0.1]];
        for (const [x, z] of spots) if (!isBlocked(x, z) && Math.hypot(x, z) > 0.3) bad.push(`${fmt(f)} is not protected at (${x.toFixed(2)}, ${z.toFixed(2)})`);
      }
    }
    expect([...new Set(bad)], [...new Set(bad)].join('\n')).toEqual([]);
  });

  it('the Dwarf Town: no two houses, trees, lamps or the pavilion overlap, and nothing is on the plaza', () => {
    const town = new DwarfTown();
    town.group.updateMatrixWorld(true);
    const m = new Matrix4();
    // Houses are rotated boxes, so they are compared as polygons (an axis-aligned box would overstate the overlap).
    const polys: Array<{ name: string; pts: Array<[number, number]>; cx: number; cz: number; towers: Circle[] }> = [];
    const circles: { trees: Circle[]; lamps: Circle[]; pavilion: Circle[]; towers: Circle[] } = { trees: [], lamps: [], pavilion: [], towers: [] };
    town.group.children.forEach((o) => {
      const im = o as InstancedMesh;
      if (!im.isInstancedMesh) return;
      if (!im.geometry.boundingBox) im.geometry.computeBoundingBox();
      const gt = im.geometry.type;
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        const bb = im.geometry.boundingBox!.clone().applyMatrix4(m);
        const w = bb.max.x - bb.min.x;
        const h = bb.max.y - bb.min.y;
        const c: Circle = { name: `${gt}#${i}`, x: (bb.min.x + bb.max.x) / 2, z: (bb.min.z + bb.max.z) / 2, r: w / 2 };
        if (gt === 'BoxGeometry' && h > 1.5 && w > 2.5) {
          const pts = ([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] as const).map(([x, z]) => {
            const v = new Vector3(x, 0, z).applyMatrix4(m);
            return [v.x, v.z] as [number, number];
          });
          polys.push({ name: `house#${i}`, pts, cx: c.x, cz: c.z, towers: [] });
        } else if (gt === 'CylinderGeometry' && h > 2.5 && w > 1.5 && w < 2.2) circles.towers.push(c);
        else if (gt === 'SphereGeometry' && w > 2) circles.trees.push(c);
        else if (gt === 'CylinderGeometry' && w < 0.2 && h > 2.2 && h < 2.6) circles.lamps.push({ ...c, r: 0.15 });
        else if (gt === 'CylinderGeometry' && w > 3 && h < 0.3) circles.pavilion.push(c);
      }
    });
    expect(polys.length).toBeGreaterThanOrEqual(30);
    expect(town.houses).toBe(polys.length);
    expect(circles.trees.length).toBeGreaterThanOrEqual(12);
    expect(circles.pavilion).toHaveLength(1);
    const bad: string[] = [];
    // a tower belongs to the house whose wall box holds its centre
    const owner = (t: Circle) => polys.find((p) => insidePoly(t.x, t.z, p.pts));
    for (let i = 0; i < polys.length; i++) {
      for (let j = i + 1; j < polys.length; j++) if (polysOverlap(polys[i]!.pts, polys[j]!.pts) > 0.02) bad.push(`house × house: ${polys[i]!.name} × ${polys[j]!.name}`);
    }
    for (const t of circles.towers) for (const p of polys) if (owner(t) !== p && circleToPoly(t, p.pts) < t.r - 0.02) bad.push(`tower ${t.name} × ${p.name}`);
    for (const t of circles.towers) for (const u of circles.towers) if (t !== u && Math.hypot(t.x - u.x, t.z - u.z) < t.r + u.r - 0.02) bad.push(`tower × tower: ${t.name} × ${u.name}`);
    for (const t of circles.trees) {
      for (const p of polys) if (circleToPoly(t, p.pts) < t.r - 0.05) bad.push(`tree ${t.name} × ${p.name}`);
      for (const u of circles.towers) if (Math.hypot(t.x - u.x, t.z - u.z) < t.r + u.r - 0.05) bad.push(`tree ${t.name} × tower ${u.name}`);
      for (const u of circles.trees) if (t !== u && Math.hypot(t.x - u.x, t.z - u.z) < (t.r + u.r) * 0.75) bad.push(`tree × tree: ${t.name} × ${u.name}`);
      for (const u of circles.pavilion) if (Math.hypot(t.x - u.x, t.z - u.z) < t.r + u.r) bad.push(`tree × pavilion`);
    }
    for (const l of circles.lamps) {
      for (const p of polys) if (circleToPoly(l, p.pts) < l.r) bad.push(`lamp ${l.name} × ${p.name}`);
      for (const u of circles.pavilion) if (Math.hypot(l.x - u.x, l.z - u.z) < l.r + u.r) bad.push(`lamp ${l.name} inside the pavilion`);
    }
    for (const u of circles.pavilion) for (const p of polys) if (circleToPoly(u, p.pts) < u.r) bad.push(`pavilion × ${p.name}`);
    // houses stand off the paved plaza (the Taste scene's table, gateway and character are on it)
    for (const p of polys) for (const [x, z] of p.pts) if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.radius + 1.2) bad.push(`house corner on the plaza: ${p.name}`);
    expect(bad, bad.join('\n')).toEqual([]);
    // the Taste scene's own solids sit inside the plaza and clear of the pavilion and lamps
    const taste = solidsOf('odzina').fps;
    for (const f of taste) {
      if (f.name.includes(':kitchen')) continue; // the covered kitchen stands inside the pavilion on purpose
      for (const c of [...circles.pavilion, ...circles.lamps]) {
        const dx = Math.max(f.x0 - c.x, 0, c.x - f.x1);
        const dz = Math.max(f.z0 - c.z, 0, c.z - f.z1);
        expect(Math.hypot(dx, dz), `${fmt(f)} × ${c.name}`).toBeGreaterThan(c.r);
      }
    }
    town.dispose();
  });
});
