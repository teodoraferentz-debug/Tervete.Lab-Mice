import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../util';
import { loadMap } from './loaders';
import { canvasTexture } from './procedural';

/**
 * Rūķīšu ciems, the Dwarf Town of Tērvete, as a place to stand in: a paved round plaza with lamp posts and an octagonal
 * pavilion, ringed by about forty small steep-roofed cottages (plaster walls in cream, rose, mint and brick, roofs in
 * brick red, brown and slate, some with a round tower under a pointed hat, chimneys, arched doors), garden beds at the
 * doors, round trees between the houses and pine forest all around. Modelled from an aerial photograph of the real
 * village, at dwarf scale: walls about 1.9 m, so you stand taller than the doors.
 *
 * Everything repeated is drawn with a handful of instanced meshes (walls, roofs, gables, windows, doors, towers,
 * chimneys, lamps, flowers, trees) so a Quest 2 can draw the whole village in a few dozen calls.
 */

/** The plaza's centre and size (metres, the player starts near its middle, facing -Z). */
export const PLAZA = { x: 0, z: -1, radius: 9 };

const WALLS = ['#f2e3c4', '#f7efe0', '#ecc2ae', '#a9c9a6', '#e3a98a', '#a8bfce', '#f1d98f', '#eed6dc', '#f4ecd8'];
const BRICK_WALLS = ['#b2422f', '#4f7f4a'];
const ROOFS = ['#a8402d', '#8e3326', '#6e2a24', '#6b4a35', '#8a5a3b', '#46535c'];
const TRIM = ['#f6f1e4', '#2f5a3a', '#6e3b22'];

type Kind = 'wall' | 'gable' | 'roof' | 'frame' | 'pane' | 'door' | 'chimney' | 'tower' | 'hat' | 'pole' | 'lantern' | 'bed' | 'flower' | 'column' | 'disc';

interface Instance {
  m: Matrix4;
  color: Color;
}

const UP = new Vector3(0, 1, 0);

/** A steep gable roof of two slopes: ridge along z, eaves at x = ±0.5, apex at y = 1, one unit deep. */
function roofGeometry(): BufferGeometry {
  const pos = [
    // left slope
    -0.5, 0, -0.5, 0, 1, -0.5, -0.5, 0, 0.5, 0, 1, -0.5, 0, 1, 0.5, -0.5, 0, 0.5,
    // right slope
    0.5, 0, 0.5, 0, 1, 0.5, 0.5, 0, -0.5, 0, 1, 0.5, 0, 1, -0.5, 0.5, 0, -0.5,
  ];
  const uv = [
    0, 0, 0, 3, 1, 0, 0, 3, 1, 3, 1, 0,
    0, 0, 0, 3, 1, 0, 0, 3, 1, 3, 1, 0,
  ];
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** The two triangular ends under a gable roof (front and back), as thin plaster. */
function gableGeometry(): BufferGeometry {
  const pos = [-0.5, 0, 0.5, 0.5, 0, 0.5, 0, 1, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5, 0, 1, -0.5];
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0.5, 1, 0, 0, 1, 0, 0.5, 1], 2));
  g.computeVertexNormals();
  return g;
}

/** An arched door: a box with a half-round top, 1 unit wide and 1 high, thin in z. */
function doorGeometry(): BufferGeometry {
  const body = new BoxGeometry(1, 0.62, 0.12).translate(0, 0.31, 0);
  const arch = new CylinderGeometry(0.5, 0.5, 0.12, 14, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(0, 0.62, 0);
  arch.scale(1, 0.76, 1);
  return mergeGeometries([body.toNonIndexed(), arch.toNonIndexed()]);
}

/** Plaster: a quiet speckle so flat walls do not look like paint, tinted per house by the instance colour. */
function plasterTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    const r = mulberry32(3);
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = `rgba(${r() > 0.5 ? '120,100,80' : '255,255,255'},${0.03 + r() * 0.07})`;
      ctx.beginPath();
      ctx.arc(r() * w, r() * h, 0.6 + r() * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** Rows of rounded clay tiles in light grey (the roof colour comes from the instance). */
function tileTexture() {
  const t = canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#d9d9d9';
    ctx.fillRect(0, 0, w, h);
    const rows = 8;
    const cols = 6;
    const r = mulberry32(9);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const cx = (x + (y % 2 ? 0.5 : 0)) * (w / cols);
        const cy = y * (h / rows);
        const shade = 205 + Math.floor(r() * 50);
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.beginPath();
        ctx.roundRect(cx + 1, cy + 1, w / cols - 2, h / rows + 3, 7);
        ctx.fill();
        ctx.strokeStyle = 'rgba(40,30,25,.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  });
  t.wrapS = t.wrapT = 1000; // RepeatWrapping
  return t;
}

/** The pavement: concentric bands of two stones with a rosette in the middle and radial joints, like the plaza. */
function pavementTexture() {
  return canvasTexture(1024, 1024, (ctx, w) => {
    const c = w / 2;
    const r = mulberry32(21);
    ctx.fillStyle = '#d5cfc1';
    ctx.fillRect(0, 0, w, w);
    const bands = 9;
    for (let i = bands; i >= 1; i--) {
      const rad = (i / bands) * c;
      ctx.fillStyle = i % 2 ? '#cfc8b8' : '#ddd8cb';
      ctx.beginPath();
      ctx.arc(c, c, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(95,88,76,.55)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // scalloped inner rings
    for (const [ringR, n] of [[0.32, 14], [0.56, 22], [0.8, 30]] as const) {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        ctx.strokeStyle = 'rgba(95,88,76,.5)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(c + Math.cos(a) * ringR * c, c + Math.sin(a) * ringR * c, (c * 0.1) + ringR * 14, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // radial joints
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      ctx.strokeStyle = 'rgba(95,88,76,.32)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * c * 0.1, c + Math.sin(a) * c * 0.1);
      ctx.lineTo(c + Math.cos(a) * c * 0.98, c + Math.sin(a) * c * 0.98);
      ctx.stroke();
    }
    // a warm rosette in the middle
    ctx.fillStyle = '#c9a97d';
    ctx.beginPath();
    ctx.arc(c, c, c * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8c6d49';
    ctx.lineWidth = 6;
    ctx.stroke();
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = `rgba(${r() > 0.5 ? '90,80,70' : '255,255,255'},${0.04 + r() * 0.09})`;
      ctx.beginPath();
      ctx.arc(r() * w, r() * w, 1 + r() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

class Parts {
  private readonly lists = new Map<Kind, Instance[]>();

  put(kind: Kind, base: Matrix4, local: Vector3, scale: Vector3, color: string, yaw = 0): void {
    const m = new Matrix4().compose(local, new Quaternion().setFromAxisAngle(UP, yaw), scale);
    m.premultiply(base);
    const list = this.lists.get(kind) ?? [];
    list.push({ m, color: new Color(color) });
    this.lists.set(kind, list);
  }

  build(kind: Kind, geo: BufferGeometry, mat: Material, parent: Group): InstancedMesh | null {
    const list = this.lists.get(kind);
    if (!list?.length) return null;
    const mesh = new InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => {
      mesh.setMatrixAt(i, it.m);
      mesh.setColorAt(i, it.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  }
}

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

interface HouseSpec {
  w: number;
  d: number;
  floors: number;
  h: number;
  wall: string;
  roof: string;
  trim: string;
  rh: number;
  tower: boolean;
  towerSide: number;
  chimney: boolean;
  special?: 'brick' | 'green';
  /** The circle of ground it claims. */
  radius: number;
}

export class DwarfTown {
  readonly group = new Group();
  /** How many cottages were placed. */
  houses = 0;

  constructor(seed = 11) {
    const rnd = mulberry32(seed);
    const parts = new Parts();

    // lawn all around and the paved plaza
    const lawn = new Mesh(
      new CircleGeometry(95, 64),
      new MeshStandardMaterial({ map: loadMap('ground-diff', { srgb: true, repeatX: 56 }), normalMap: loadMap('ground-nor', { repeatX: 56 }), roughness: 1, color: '#86b05f', envMapIntensity: 0.3 }),
    );
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.y = 0.004;
    lawn.receiveShadow = true;
    this.group.add(lawn);
    const paveTex = pavementTexture();
    const plaza = new Mesh(new CircleGeometry(PLAZA.radius, 72), new MeshStandardMaterial({ map: paveTex, color: '#b4afa2', roughness: 0.95, envMapIntensity: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(PLAZA.x, 0.012, PLAZA.z);
    plaza.receiveShadow = true;
    this.group.add(plaza);
    // a low kerb around the plaza
    const kerb = new Mesh(new CylinderGeometry(PLAZA.radius + 0.18, PLAZA.radius + 0.22, 0.07, 72, 1, true), new MeshStandardMaterial({ color: '#a8a291', roughness: 1, side: DoubleSide }));
    kerb.position.set(PLAZA.x, 0.035, PLAZA.z);
    this.group.add(kerb);

    // ── the cottages ────────────────────────────────────────────────────────
    // Every house (and the pavilion) claims a circle on the ground; a new one is only accepted where its circle is free,
    // so no two houses, trees or lamps ever overlap.
    const claimed: Array<{ x: number; z: number; r: number }> = [];
    const pav = { x: PLAZA.x + 4.6, z: PLAZA.z - 4.2 };
    claimed.push({ x: pav.x, z: pav.z, r: 2.4 });
    const free = (x: number, z: number, r: number): boolean => claimed.every((c) => Math.hypot(c.x - x, c.z - z) >= c.r + r);
    const tryHouse = (x: number, z: number, spec: HouseSpec): boolean => {
      if (!free(x, z, spec.radius)) return false;
      // the doorstep (and the flower beds in front of it) must stay off the plaza
      if (Math.hypot(x - PLAZA.x, z - PLAZA.z) - (spec.d / 2 + 1.3) < PLAZA.radius + 0.8) return false;
      claimed.push({ x, z, r: spec.radius });
      this.house(parts, rnd, x, z, spec);
      return true;
    };
    // the two big foreground houses of the photograph come first: a brick-red one with green doors and a green one
    for (const [side, kind] of [[-1, 'brick'], [1, 'green']] as const) {
      const a = (side * 27 * Math.PI) / 180;
      for (let k = 0; k < 20; k++) {
        const spec = this.spec(rnd, 0, 0.3, kind);
        if (tryHouse(PLAZA.x + Math.sin(a) * (14.6 + k * 0.2), PLAZA.z - Math.cos(a) * (14.6 + k * 0.2), spec)) break;
      }
    }
    const rings = [
      { r: 13.8, n: 12, tall: 0.18, tower: 0.28, offset: 0.1 },
      { r: 21.0, n: 18, tall: 0.3, tower: 0.2, offset: 0.55 },
      { r: 28.5, n: 14, tall: 0.3, tower: 0.15, offset: 0.2 },
    ];
    for (const ring of rings) {
      for (let i = 0; i < ring.n; i++) {
        for (let attempt = 0; attempt < 14; attempt++) {
          const a = ((i + ring.offset + (rnd() - 0.5) * 0.3) / ring.n) * Math.PI * 2;
          const r = ring.r + (rnd() - 0.5) * 2.2;
          const spec = this.spec(rnd, ring.tall, ring.tower);
          if (tryHouse(PLAZA.x + Math.sin(a) * r, PLAZA.z - Math.cos(a) * r, spec)) break;
        }
      }
    }
    this.houses = claimed.length - 1;

    // ── lamp posts and the pavilion ──────────────────────────────────────────
    const ident = new Matrix4();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.2;
      const x = PLAZA.x + Math.sin(a) * (PLAZA.radius - 0.9);
      const z = PLAZA.z - Math.cos(a) * (PLAZA.radius - 0.9);
      if (Math.hypot(x - pav.x, z - pav.z) < 2.9) continue; // not inside the pavilion
      parts.put('pole', ident, v3(x, 1.2, z), v3(0.06, 2.4, 0.06), '#2c2b29');
      parts.put('lantern', ident, v3(x, 2.5, z), v3(0.2, 0.3, 0.2), '#ffd592');
      parts.put('hat', ident, v3(x, 2.78, z), v3(0.32, 0.22, 0.32), '#2c2b29');
    }
    parts.put('disc', ident, v3(pav.x, 0.12, pav.z), v3(3.3, 0.2, 3.3), '#b9ad98');
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      parts.put('column', ident, v3(pav.x + Math.sin(a) * 1.45, 1.1, pav.z - Math.cos(a) * 1.45), v3(0.1, 2.0, 0.1), '#6b4a32');
    }
    parts.put('hat', ident, v3(pav.x, 2.1, pav.z), v3(3.9, 2.4, 3.9), '#6e2a24');
    parts.put('column', ident, v3(pav.x, 3.55, pav.z), v3(0.07, 0.8, 0.07), '#2c2b29');

    // ── build the instanced meshes ──────────────────────────────────────────
    const plaster = new MeshStandardMaterial({ map: plasterTexture(), roughness: 0.92, envMapIntensity: 0.4 });
    const tiles = new MeshStandardMaterial({ map: tileTexture(), roughness: 0.8, envMapIntensity: 0.5, side: DoubleSide });
    const wood = new MeshStandardMaterial({ roughness: 0.8, envMapIntensity: 0.4 });
    const glass = new MeshStandardMaterial({ color: '#39505c', roughness: 0.25, metalness: 0.2, emissive: '#223a44', emissiveIntensity: 0.4 });
    const boxGeo = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    parts.build('wall', boxGeo, plaster, this.group);
    parts.build('gable', gableGeometry(), new MeshStandardMaterial({ map: plasterTexture(), roughness: 0.92, side: DoubleSide }), this.group);
    parts.build('roof', roofGeometry(), tiles, this.group);
    parts.build('frame', new BoxGeometry(1, 1, 0.1), wood, this.group);
    parts.build('pane', new BoxGeometry(1, 1, 0.12), glass, this.group);
    parts.build('door', doorGeometry(), wood, this.group);
    parts.build('chimney', boxGeo, new MeshStandardMaterial({ color: '#ffffff', roughness: 1, map: tileTexture() }), this.group);
    parts.build('tower', new CylinderGeometry(0.5, 0.5, 1, 16).translate(0, 0.5, 0), plaster, this.group);
    parts.build('hat', new ConeGeometry(0.5, 1, 14).translate(0, 0.5, 0), tiles, this.group);
    parts.build('pole', new CylinderGeometry(0.5, 0.6, 1, 6), new MeshStandardMaterial({ roughness: 0.6, metalness: 0.4 }), this.group);
    parts.build('lantern', new SphereGeometry(0.5, 8, 6), new MeshBasicMaterial({ color: '#ffffff' }), this.group);
    parts.build('column', new CylinderGeometry(0.5, 0.5, 1, 8), new MeshStandardMaterial({ roughness: 0.85 }), this.group);
    parts.build('disc', new CylinderGeometry(0.5, 0.5, 1, 24), new MeshStandardMaterial({ roughness: 0.95 }), this.group);
    parts.build('bed', new SphereGeometry(0.5, 7, 5).scale(1, 0.5, 1), new MeshLambertMaterial({ color: '#ffffff' }), this.group);
    parts.build('flower', new SphereGeometry(0.5, 5, 4), new MeshLambertMaterial({ color: '#ffffff' }), this.group);

    // ── trees ─────────────────────────────────────────────────────────────────
    this.trees(rnd, claimed);
  }

  /** Chooses a cottage's size, colours and parts. `radius` is the ground circle it claims (house, beds and tower). */
  private spec(rnd: () => number, tallChance: number, towerChance: number, special?: 'brick' | 'green'): HouseSpec {
    const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
    const w = 3.0 + rnd() * 1.4;
    const d = 3.0 + rnd() * 1.3;
    const floors = rnd() < tallChance ? 2 : 1;
    const wall = special === 'brick' ? BRICK_WALLS[0]! : special === 'green' ? BRICK_WALLS[1]! : rnd() < 0.12 ? pick(BRICK_WALLS) : pick(WALLS);
    const tower = rnd() < towerChance;
    return {
      w,
      d,
      floors,
      h: floors === 2 ? 3.5 : 1.9,
      wall,
      roof: special ? '#6e2a24' : pick(ROOFS),
      trim: special === 'green' ? TRIM[0]! : special === 'brick' ? TRIM[1]! : pick(TRIM),
      rh: 0,
      tower,
      towerSide: rnd() < 0.5 ? -1 : 1,
      chimney: rnd() < 0.55,
      special,
      radius: Math.hypot(w, d) / 2 + 0.65 + (tower ? 0.6 : 0),
    };
  }

  /** One cottage at (x, z), its front turned toward the plaza. */
  private house(parts: Parts, rnd: () => number, x: number, z: number, spec: HouseSpec): void {
    const yaw = Math.atan2(PLAZA.x - x, PLAZA.z - z);
    const base = new Matrix4().compose(v3(x, 0, z), new Quaternion().setFromAxisAngle(UP, yaw), v3(1, 1, 1));
    const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
    const { w, d, floors, h, wall, roof, trim, special } = spec;

    parts.put('wall', base, v3(0, 0, 0), v3(w, h, d), wall);
    const rh = Math.min(w * 0.62, 2.7) * (1.05 + rnd() * 0.3);
    parts.put('gable', base, v3(0, h, 0), v3(w, rh, d), wall);
    parts.put('roof', base, v3(0, h - 0.05, 0), v3(w + 0.7, rh + 0.1, d + 0.8), roof);
    // door and windows on the front (+z)
    parts.put('door', base, v3(0, 0.0, d / 2 + 0.03), v3(0.72, 1.28, 1), special ? '#2f5a3a' : '#5b3a22');
    for (const sx of [-1, 1]) {
      for (let f = 0; f < floors; f++) {
        const wx = sx * w * 0.3;
        const wy = 0.95 + f * 1.55;
        parts.put('frame', base, v3(wx, wy + 0.3, d / 2 + 0.02), v3(0.62, 0.78, 1), trim);
        parts.put('pane', base, v3(wx, wy + 0.3, d / 2 + 0.03), v3(0.46, 0.62, 1), '#ffffff');
      }
    }
    // a window high in the gable
    if (rh > 1.2) {
      parts.put('frame', base, v3(0, h + rh * 0.3 + 0.2, d / 2 + 0.02), v3(0.5, 0.6, 1), trim);
      parts.put('pane', base, v3(0, h + rh * 0.3 + 0.2, d / 2 + 0.03), v3(0.36, 0.46, 1), '#ffffff');
    }
    // a chimney on the back slope, sometimes a round tower at a front corner
    if (spec.chimney) parts.put('chimney', base, v3(w * 0.22, h + rh * 0.35, -d * 0.18), v3(0.38, rh * 0.75, 0.38), '#9b4a34');
    if (spec.tower) {
      const side = spec.towerSide;
      const tr = 0.95;
      const th = h + 1.1;
      parts.put('tower', base, v3(side * (w / 2 - 0.1), 0, d / 2 - 0.1), v3(tr * 2, th, tr * 2), wall);
      parts.put('hat', base, v3(side * (w / 2 - 0.1), th - 0.05, d / 2 - 0.1), v3(tr * 2.4, 2.6, tr * 2.4), roof);
      parts.put('frame', base, v3(side * (w / 2 - 0.1), th * 0.62, d / 2 + tr - 0.08), v3(0.42, 0.55, 1), trim);
      parts.put('pane', base, v3(side * (w / 2 - 0.1), th * 0.62, d / 2 + tr - 0.06), v3(0.3, 0.42, 1), '#ffffff');
    }
    // flower beds at the door (on the side away from a tower)
    for (const sx of [-1, 1]) {
      if (spec.tower && sx === spec.towerSide) continue;
      parts.put('bed', base, v3(sx * (w * 0.5 + 0.2), 0, d / 2 + 0.7), v3(1.1, 0.5, 0.9), '#4f7f3a');
      for (let k = 0; k < 4; k++) parts.put('flower', base, v3(sx * (w * 0.5 + 0.2) + (rnd() - 0.5) * 0.8, 0.28, d / 2 + 0.7 + (rnd() - 0.5) * 0.6), v3(0.16, 0.14, 0.16), pick(['#d8344a', '#f08aa3', '#f6d34a', '#ffffff']));
    }
  }

  private trees(rnd: () => number, claimed: ReadonlyArray<{ x: number; z: number; r: number }>): void {
    // round garden trees in the gaps between the houses, and pine forest beyond them: nothing grows inside a house
    const parts = new Parts();
    const ident = new Matrix4();
    const greens = ['#5f8f4a', '#7aa655', '#4f7f45', '#8ab063'];
    const placed: Array<{ x: number; z: number; r: number }> = [];
    const clear = (x: number, z: number, r: number): boolean =>
      claimed.every((c) => Math.hypot(c.x - x, c.z - z) >= c.r + r) && placed.every((c) => Math.hypot(c.x - x, c.z - z) >= c.r + r);
    for (let tries = 0; tries < 400 && placed.length < 26; tries++) {
      const a = rnd() * Math.PI * 2;
      const rr = 16 + rnd() * 18;
      const x = PLAZA.x + Math.sin(a) * rr;
      const z = PLAZA.z - Math.cos(a) * rr;
      const s = 0.8 + rnd() * 0.6;
      const crown = 1.6 * s;
      if (!clear(x, z, crown + 0.3)) continue;
      placed.push({ x, z, r: crown });
      parts.put('column', ident, v3(x, 0.9 * s, z), v3(0.28 * s, 1.8 * s, 0.28 * s), '#6b4a32');
      parts.put('bed', ident, v3(x, 2.5 * s, z), v3(3.2 * s, 3.6 * s, 3.2 * s), greens[Math.floor(rnd() * greens.length)]!);
    }
    parts.build('column', new CylinderGeometry(0.5, 0.5, 1, 7), new MeshLambertMaterial({ color: '#ffffff' }), this.group);
    parts.build('bed', new SphereGeometry(0.5, 8, 6), new MeshLambertMaterial({ color: '#ffffff' }), this.group);

    const pines = new Parts();
    const crown = mergeGeometries([new ConeGeometry(2.2, 3.6, 8), new ConeGeometry(1.7, 3.2, 8).translate(0, 2.3, 0), new ConeGeometry(1.1, 2.6, 8).translate(0, 4.3, 0)]);
    for (let i = 0; i < 150; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 37 + rnd() * 50;
      const s = 0.9 + rnd() * 0.9;
      const x = PLAZA.x + Math.sin(a) * r;
      const z = PLAZA.z - Math.cos(a) * r;
      if (!clear(x, z, 2.2 * s)) continue;
      pines.put('column', ident, v3(x, 4.5 * s, z), v3(0.5 * s, 9 * s, 0.5 * s), '#6b5a48');
      pines.put('hat', ident, v3(x, 6.2 * s, z), v3(s, s * (0.9 + rnd() * 0.4), s), '#2a4a38');
    }
    pines.build('column', new CylinderGeometry(0.5, 0.6, 1, 6), new MeshLambertMaterial({ color: '#ffffff' }), this.group);
    pines.build('hat', crown, new MeshLambertMaterial({ color: '#ffffff' }), this.group);
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose?.();
    });
  }
}
