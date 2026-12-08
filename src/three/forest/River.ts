import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  ConeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three';
import { mulberry32 } from '../util';

/** The river's course (x, z in the clearing's coordinates): a stream that winds past, a dozen paces to the left of the stage, and crosses the trail far ahead. */
export const RIVER_PATH: Array<[number, number]> = [
  [-80, -8],
  [-40, -8.5],
  [-18, -9],
  [-11, -11],
  [-9, -18],
  [-6, -23.5],
  [-2, -25.5],
  [4, -27.5],
  [12, -30.5],
  [26, -34],
  [48, -37],
  [80, -41],
];
const WIDTH = 3.6;
const SAMPLES = 120;

/** A normal map of small ripples, made from a random height field. */
function rippleNormals(): CanvasTexture {
  const size = 128;
  const rnd = mulberry32(8);
  const h = new Float32Array(size * size);
  for (let n = 0; n < 260; n++) {
    const cx = rnd() * size;
    const cy = rnd() * size;
    const rx = 3 + rnd() * 9;
    const ry = 2 + rnd() * 4;
    for (let y = -16; y <= 16; y++) {
      for (let x = -16; x <= 16; x++) {
        const d = (x / rx) ** 2 + (y / ry) ** 2;
        if (d < 1) h[(((cy + y) | 0) & (size - 1)) * size + (((cx + x) | 0) & (size - 1))]! += (1 - d) * 0.5;
      }
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const at = (xx: number, yy: number) => h[(yy & (size - 1)) * size + (xx & (size - 1))]!;
        const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2;
        const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
        const len = Math.hypot(dx, dy, 1);
        const i = (y * size + x) * 4;
        img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
        img.data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
        img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const t = new CanvasTexture(canvas);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Soft streaks of light on the surface (they slide along faster than the ripples). */
function streaks(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rnd = mulberry32(19);
    ctx.clearRect(0, 0, 128, 256);
    for (let i = 0; i < 46; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.14 + rnd() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(rnd() * 128, rnd() * 256, 1.5 + rnd() * 5, 5 + rnd() * 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/**
 * A river in the clearing: dark water that visibly flows (ripples and streaks sliding along the current), muddy
 * banks, stones and reeds along its edges. Its sound comes from the audio engine, placed at the nearest point.
 */
export class River {
  readonly group = new Group();
  private readonly ripples = rippleNormals();
  private readonly shine = streaks();
  private readonly points: Vector3[];

  constructor(seed = 77) {
    const curve = new CatmullRomCurve3(RIVER_PATH.map(([x, z]) => new Vector3(x, 0, z)), false, 'catmullrom', 0.5);
    this.points = curve.getSpacedPoints(SAMPLES);
    const strip = (w: number, y: number) => this.ribbon(w, y);

    const bank = new Mesh(strip(WIDTH + 1.8, 0.006), new MeshStandardMaterial({ color: '#3d3523', roughness: 1 }));
    bank.receiveShadow = true;
    const water = new Mesh(
      strip(WIDTH, 0.02),
      new MeshStandardMaterial({ color: '#2a5d63', transparent: true, opacity: 0.86, roughness: 0.06, metalness: 0, envMapIntensity: 2, normalMap: this.ripples, normalScale: new Vector2(0.7, 0.7) }),
    );
    const glint = new Mesh(
      strip(WIDTH * 0.96, 0.03),
      new MeshBasicMaterial({ map: this.shine, transparent: true, opacity: 0.4, blending: AdditiveBlending, depthWrite: false }),
    );
    this.ripples.repeat.set(1.4, this.points.length / 6);
    this.shine.repeat.set(1, this.points.length / 5);
    this.group.add(bank, water, glint);

    // Stones and reeds along both banks
    const rnd = mulberry32(seed);
    const stones = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshStandardMaterial({ color: '#7d7a70', roughness: 0.95, flatShading: true }), 90);
    const reeds = new InstancedMesh(new ConeGeometry(0.03, 1, 4), new MeshStandardMaterial({ color: '#6f8a3c', roughness: 0.9 }), 260);
    const m = new Matrix4();
    const q = new Quaternion();
    const s = new Vector3();
    const up = new Vector3(0, 1, 0);
    const place = (mesh: InstancedMesh, i: number, side: number, off: number, scale: Vector3, lift: number): void => {
      const k = Math.floor(rnd() * (this.points.length - 2)) + 1;
      const a = this.points[k - 1]!;
      const b = this.points[k + 1]!;
      const tan = b.clone().sub(a).setY(0).normalize();
      const nor = new Vector3(-tan.z, 0, tan.x);
      const p = this.points[k]!.clone().addScaledVector(nor, side * (WIDTH / 2 + off)).setY(lift);
      q.setFromAxisAngle(up, rnd() * 6.28);
      m.compose(p, q, s.copy(scale));
      mesh.setMatrixAt(i, m);
    };
    for (let i = 0; i < 90; i++) {
      const r = 0.1 + rnd() * 0.22;
      place(stones, i, rnd() > 0.5 ? 1 : -1, -0.1 + rnd() * 0.9, new Vector3(r * 1.3, r * 0.7, r), 0.02);
    }
    for (let i = 0; i < 260; i++) {
      const h = 0.5 + rnd() * 0.7;
      place(reeds, i, rnd() > 0.5 ? 1 : -1, 0.1 + rnd() * 0.8, new Vector3(1, h, 1), h / 2);
    }
    this.group.add(stones, reeds);
  }

  /** A strip of ground following the river's course. */
  private ribbon(width: number, y: number): BufferGeometry {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const pts = this.points;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)]!;
      const b = pts[Math.min(pts.length - 1, i + 1)]!;
      const tan = b.clone().sub(a).setY(0).normalize();
      const nor = new Vector3(-tan.z, 0, tan.x);
      const w = (width / 2) * (1 + 0.14 * Math.sin(i * 0.31));
      const l = pts[i]!.clone().addScaledVector(nor, w);
      const r = pts[i]!.clone().addScaledVector(nor, -w);
      pos.push(l.x, y, l.z, r.x, y, r.z);
      uv.push(0, i, 1, i);
      if (i < pts.length - 1) {
        const k = i * 2;
        idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); // facing up
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // normals must face up regardless of the winding
    const n = g.getAttribute('normal');
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    return g;
  }

  /** The water slides along its course. */
  update(time: number, motion: number): void {
    const t = motion ? time : 0;
    this.ripples.offset.y = -t * 0.35;
    this.shine.offset.y = -t * 0.9;
  }

  /** The nearest point of the river's centre line to a point (clearing coordinates). */
  nearest(p: Vector3): Vector3 {
    let best = this.points[0]!;
    let bestD = Infinity;
    for (const q of this.points) {
      const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
    return best.clone();
  }

  /** Distance from a point to the river's centre line (for keeping things out of the water). */
  distanceTo(x: number, z: number): number {
    let bestD = Infinity;
    for (const q of this.points) bestD = Math.min(bestD, (q.x - x) ** 2 + (q.z - z) ** 2);
    return Math.sqrt(bestD);
  }

  dispose(): void {
    this.ripples.dispose();
    this.shine.dispose();
  }
}
