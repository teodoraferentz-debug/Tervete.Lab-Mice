import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Sprite,
  TorusGeometry,
  type Texture,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Interactable } from '../interaction';
import { bakeStatic } from '../bake';
import { canvasTexture } from '../procedural';
import { coneGeometry, glowSprite, matte, mesh, planks, TABLE } from '../propKit';
import { facingPath, HIDDEN_ANIMALS, PATH, SIDE_STATIONS, standBefore, type Spot, type StandSpot } from '../trails';
import type { Cues, PropSet, SceneCtx, SoundKind } from '../types';
import { BaseProps } from './base';
import { buildStationSign, buildTrail } from './hearingKit';

/**
 * The extra stations along the Sight, Smell and Touch trails (the first station of each trail is its table at the start).
 * Every station is a small, self-contained activity: it stands to one side of the path, has a sign, a beacon that fades
 * once it is done, and finishes only when the visitor has done it. A trail is done when all its stations are.
 */

// ── helpers ─────────────────────────────────────────────────────────────────

/** A plane whose picture can be redrawn (counters, hints). */
export function liveSign(w: number, h: number, width: number, height: number): { mesh: Mesh; draw: (fn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) => void } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  const m = new Mesh(new BoxGeometry(width, height, 0.04), [matte('#4a2e1a'), matte('#4a2e1a'), matte('#4a2e1a'), matte('#4a2e1a'), new MeshStandardMaterial({ map: tex, roughness: 0.85 }), matte('#4a2e1a')]);
  return {
    mesh: m,
    draw: (fn) => {
      if (ctx) fn(ctx, w, h);
      tex.needsUpdate = true;
    },
  };
}

export function board(ctx: CanvasRenderingContext2D, w: number, h: number, color = '#e8cfa4'): void {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#6a4a2c';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, w - 12, h - 12);
}

/** Writes one line centred on a board, shrinking it until it fits. */
export function say(ctx: CanvasRenderingContext2D, w: number, h: number, text: string, px = 40, weight = 800): void {
  ctx.fillStyle = '#2b1a0e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = px;
  ctx.font = `${weight} ${size}px "Nunito", Arial, sans-serif`;
  while (ctx.measureText(text).width > w - 40 && size > 14) {
    size -= 2;
    ctx.font = `${weight} ${size}px "Nunito", Arial, sans-serif`;
  }
  ctx.fillText(text, w / 2, h / 2 + 3);
}

export type Icon = 'pine' | 'mint' | 'juniper' | 'moss' | 'cone' | 'stone' | 'spruce' | 'oak' | 'berry' | 'honey' | 'cranberry' | 'lemon' | 'pretzel' | 'pickle' | 'mushroom' | 'cheese';

/** A small picture for the guessing cards. */
export function drawIcon(ctx: CanvasRenderingContext2D, id: Icon, cx: number, cy: number, s: number): void {
  ctx.lineWidth = Math.max(3, s * 0.06);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2b1a0e';
  const fill = (c: string) => (ctx.fillStyle = c);
  if (id === 'pine' || id === 'spruce') {
    fill(id === 'pine' ? '#3f7a45' : '#2f5f43');
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.5 + i * s * 0.28);
      ctx.lineTo(cx - s * (0.3 + i * 0.12), cy - s * 0.1 + i * s * 0.28);
      ctx.lineTo(cx + s * (0.3 + i * 0.12), cy - s * 0.1 + i * s * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    fill('#6b4a32');
    ctx.fillRect(cx - s * 0.05, cy + s * 0.45, s * 0.1, s * 0.15);
  } else if (id === 'oak') {
    fill('#6b8f3f');
    ctx.beginPath();
    ctx.ellipse(cx, cy - s * 0.1, s * 0.4, s * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    fill('#6b4a32');
    ctx.fillRect(cx - s * 0.06, cy + s * 0.2, s * 0.12, s * 0.4);
  } else if (id === 'mint') {
    fill('#5fb36a');
    for (const a of [-0.7, 0, 0.7]) {
      ctx.save();
      ctx.translate(cx, cy + s * 0.3);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.32, s * 0.15, s * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else if (id === 'juniper') {
    fill('#4a5aa8');
    for (const [dx, dy] of [[-0.2, 0.12], [0.2, 0.12], [0, -0.2]] as const) {
      ctx.beginPath();
      ctx.arc(cx + dx * s, cy + dy * s, s * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (id === 'moss') {
    fill('#6fa14a');
    for (const [dx, dy, r] of [[-0.2, 0.05, 0.22], [0.15, 0, 0.26], [0, -0.15, 0.2]] as const) {
      ctx.beginPath();
      ctx.arc(cx + dx * s, cy + dy * s, r * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.stroke();
  } else if (id === 'cone') {
    fill('#8a5a32');
    ctx.beginPath();
    ctx.ellipse(cx, cy, s * 0.25, s * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 3;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.22, cy + i * s * 0.14);
      ctx.lineTo(cx + s * 0.22, cy + i * s * 0.14 + s * 0.06);
      ctx.stroke();
    }
  } else if (id === 'berry' || id === 'cranberry') {
    fill(id === 'berry' ? '#3f4fa0' : '#c2283a');
    for (const [dx, dy] of [[-0.18, 0.12], [0.18, 0.12], [0, -0.14]] as const) {
      ctx.beginPath();
      ctx.arc(cx + dx * s, cy + dy * s, s * 0.19, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    fill('#5fa05a');
    ctx.beginPath();
    ctx.ellipse(cx, cy - s * 0.38, s * 0.14, s * 0.07, 0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'honey') {
    fill('#e0a22a');
    ctx.beginPath();
    ctx.roundRect(cx - s * 0.26, cy - s * 0.18, s * 0.52, s * 0.5, s * 0.08);
    ctx.fill();
    ctx.stroke();
    fill('#8a5a32');
    ctx.fillRect(cx - s * 0.3, cy - s * 0.3, s * 0.6, s * 0.12);
    fill('#2b1a0e');
    ctx.fillRect(cx - s * 0.1, cy - s * 0.02, s * 0.2, s * 0.12);
  } else if (id === 'lemon') {
    fill('#f1d23a');
    ctx.beginPath();
    ctx.ellipse(cx, cy, s * 0.4, s * 0.28, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    fill('#5fa05a');
    ctx.beginPath();
    ctx.ellipse(cx + s * 0.34, cy - s * 0.2, s * 0.1, s * 0.05, -0.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'pretzel') {
    ctx.strokeStyle = '#8a5a2a';
    ctx.lineWidth = s * 0.1;
    ctx.beginPath();
    ctx.arc(cx - s * 0.16, cy - s * 0.05, s * 0.22, 0, Math.PI * 2);
    ctx.arc(cx + s * 0.16, cy - s * 0.05, s * 0.22, 0, Math.PI * 2);
    ctx.moveTo(cx - s * 0.2, cy + s * 0.15);
    ctx.lineTo(cx + s * 0.2, cy + s * 0.4);
    ctx.moveTo(cx + s * 0.2, cy + s * 0.15);
    ctx.lineTo(cx - s * 0.2, cy + s * 0.4);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (const [dx, dy] of [[-0.3, -0.2], [0.3, -0.2], [0, 0.1]] as const) ctx.fillRect(cx + dx * s, cy + dy * s, s * 0.05, s * 0.05);
  } else if (id === 'pickle') {
    fill('#6fa14a');
    ctx.beginPath();
    ctx.ellipse(cx, cy, s * 0.16, s * 0.4, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    fill('#3f6a30');
    for (const [dx, dy] of [[-0.04, -0.1], [0.06, 0.05], [-0.06, 0.18]] as const) ctx.fillRect(cx + dx * s, cy + dy * s, s * 0.04, s * 0.04);
  } else if (id === 'mushroom') {
    fill('#e8dcc0');
    ctx.fillRect(cx - s * 0.1, cy - s * 0.02, s * 0.2, s * 0.42);
    ctx.strokeRect(cx - s * 0.1, cy - s * 0.02, s * 0.2, s * 0.42);
    fill('#9a6a3a');
    ctx.beginPath();
    ctx.ellipse(cx, cy - s * 0.05, s * 0.4, s * 0.26, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (id === 'cheese') {
    fill('#f1c94a');
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.4, cy + s * 0.25);
    ctx.lineTo(cx + s * 0.4, cy + s * 0.25);
    ctx.lineTo(cx + s * 0.4, cy - s * 0.1);
    ctx.lineTo(cx - s * 0.4, cy + s * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    fill('#d8a52a');
    for (const [dx, dy] of [[-0.2, 0.15], [0.1, 0.12], [0.28, 0.0]] as const) {
      ctx.beginPath();
      ctx.arc(cx + dx * s, cy + dy * s, s * 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    fill('#8c8f94');
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.4, cy + s * 0.25);
    ctx.lineTo(cx - s * 0.25, cy - s * 0.25);
    ctx.lineTo(cx + s * 0.2, cy - s * 0.32);
    ctx.lineTo(cx + s * 0.42, cy + s * 0.1);
    ctx.lineTo(cx + s * 0.2, cy + s * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function cardTexture(icon: Icon, label: string) {
  return canvasTexture(256, 320, (ctx, w, h) => {
    board(ctx, w, h);
    drawIcon(ctx, icon, w / 2, h * 0.43, 150);
    ctx.fillStyle = '#2b1a0e';
    ctx.font = '800 38px "Nunito", "Trebuchet MS", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, w / 2, h - 26);
  });
}

/** A card you can point at: a thin wooden board with a picture. */
export function card(icon: Icon, label: string): Mesh {
  const edge = matte('#6a4a2c');
  return new Mesh(new BoxGeometry(0.5, 0.62, 0.04), [edge, edge, edge, edge, new MeshStandardMaterial({ map: cardTexture(icon, label), roughness: 0.85 }), edge]);
}

/** Rising colour: a little cloud of glowing specks, fading as it climbs (a scent, or sparks of joy). */
export class Puff {
  readonly points: Points;
  private readonly seeds: Float32Array;
  private age = -1;
  constructor(glow: Texture, color: string, private readonly count = 28) {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    this.seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.seeds[i * 3] = (Math.random() - 0.5) * 0.4;
      this.seeds[i * 3 + 1] = Math.random();
      this.seeds[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
    }
    this.points = new Points(geo, new PointsMaterial({ size: 0.12, map: glow, color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false }));
    this.points.frustumCulled = false;
    this.points.visible = false;
  }
  start(): void {
    this.age = 0;
    this.points.visible = true;
  }
  update(dt: number, motion: number): void {
    if (this.age < 0) return;
    this.age += dt;
    const k = this.age / 3;
    if (k >= 1) {
      this.age = -1;
      this.points.visible = false;
      return;
    }
    const pos = this.points.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < this.count; i++) {
      const rise = (k * 1.4 + this.seeds[i * 3 + 1]! * 0.4) * (motion ? 1 : 0.6);
      pos.setXYZ(i, this.seeds[i * 3]! * (1 + k * 2) + Math.sin(this.age * 2 + i) * 0.05 * motion, rise, this.seeds[i * 3 + 2]! * (1 + k * 2));
    }
    pos.needsUpdate = true;
    (this.points.material as PointsMaterial).opacity = Math.sin(k * Math.PI) * 0.9;
  }
  reset(): void {
    this.age = -1;
    this.points.visible = false;
  }
}

// ── the station base ────────────────────────────────────────────────────────

/** A station beside the path: content in `root` (positioned, turned to face the path), a sign and a beacon. */
export abstract class TrailStation extends BaseProps {
  protected finished = false;
  protected readonly root = new Group();
  /** The station's own things (the new Taste stations build into this; the sign is beside it). */
  protected readonly content = new Group();
  private readonly beacon: Sprite;
  protected readonly hintable: Interactable[] = [];
  protected touched = false;
  protected now = 0;
  /** How far in front of the station a visitor stands to do it (metres): wide stations want more room to see all of it. */
  protected standDistance = 1.3;
  private readonly title: string;

  constructor(ctx: SceneCtx, readonly at: Spot, color: string, title: string, sub: string, face?: number) {
    super(ctx);
    this.title = title;
    this.root.position.set(at.x, 0, at.z);
    this.root.rotation.y = face ?? facingPath(at.x);
    this.group.userData.split = true; // the station itself and anything placed away from it are measured separately
    this.group.add(this.root);
    this.root.add(this.content);
    this.appear(this.root, 0.6);
    const sign = buildStationSign(title, sub, color);
    sign.position.set(1.5, 0, 1.6);
    sign.rotation.y = -0.2;
    this.root.add(sign);
    this.beacon = glowSprite(ctx.glow, color, 0.9, 0);
    this.beacon.position.set(at.x, 2.7, at.z);
    this.group.add(this.beacon);
  }

  /** Where to teleport to do this station: in front of it, turned toward it. */
  standSpots(): StandSpot[] {
    return [standBefore(this.at, this.root.rotation.y, this.standDistance, this.title)];
  }

  /** A sound that comes from this station (about a metre above its centre), so it is heard from where it is. */
  protected snd(kind: SoundKind, index?: number): void {
    this.ctx.sound(kind, index, this.root.getWorldPosition(new Vector3()).add(new Vector3(0, 1, 0)));
  }

  protected finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.snd('chime', 3);
    setTimeout(() => this.snd('chime', 5), 260);
  }

  get completed(): boolean {
    return this.finished;
  }

  /** Hints pulse on the first thing to try until the station has been touched. */
  protected touch(): void {
    this.touched = true;
  }

  /**
   * Merges the station's still parts to save draw calls (call it last in a station's constructor). What can be pointed at
   * stays whole, and so does anything a station has marked `userData.dynamic`.
   */
  protected bake(): void {
    bakeStatic(this.root, this.items.map((i) => i.object));
  }

  protected abstract run(t: number, time: number, motion: number): void;
  protected abstract resetStation(): void;

  protected tick(t: number, cues: Cues, time: number, motion: number): void {
    this.now = time;
    const activity = cues.activity ?? Infinity;
    const want = !this.finished && t >= activity + 2 ? 0.5 + Math.sin(time * 2.4) * 0.2 * motion : 0;
    const m = this.beacon.material;
    m.opacity += (want - m.opacity) * 0.08;
    this.beacon.scale.setScalar(0.9 + Math.sin(time * 2.4) * 0.08 * motion);
    for (const item of this.hintable) item.hint = !this.touched && !this.finished && t >= activity + 2.5 && this.isShownDeep(item.object);
    this.run(t, time, motion);
  }

  private isShownDeep(obj: Object3D): boolean {
    for (let o: Object3D | null = obj; o; o = o.parent) if (this.isShown(o)) return true;
    return false;
  }

  protected onReset(): void {
    this.finished = false;
    this.touched = false;
    this.beacon.material.opacity = 0;
    this.resetStation();
  }
}

// ── Sight 2: the bug hotel ──────────────────────────────────────────────────

const BUGS: Array<{ name: string; body: string; spot: [number, number] }> = [
  { name: 'Ladybird', body: '#d8342a', spot: [-0.42, 1.45] },
  { name: 'Honey bee', body: '#f2c230', spot: [0.1, 1.38] },
  { name: 'Ground beetle', body: '#2f7a62', spot: [0.44, 1.05] },
  { name: 'Butterfly', body: '#8a55b8', spot: [-0.38, 0.95] },
  { name: 'Ladybird', body: '#d8342a', spot: [0.38, 0.55] },
  { name: 'Bumblebee', body: '#e8a92c', spot: [-0.05, 0.62] },
  { name: 'Ant', body: '#7a3b22', spot: [-0.43, 0.38] },
];

/** A bug hotel to look into: find and tap every bug, then say how many live there. */
export class BugHotel extends TrailStation {
  private readonly bugs: Array<{ group: Group; found: boolean; phase: number; pop: number }> = [];
  private readonly counter = liveSign(256, 96, 0.9, 0.34);
  private readonly answers: Array<{ mesh: Mesh; n: number; shake: number; item: Interactable }> = [];
  private found = 0;
  private readonly puff: Puff;

  constructor(ctx: SceneCtx, at: Spot) {
    super(ctx, at, '#d8342a', 'Bug hotel', 'Count who lives here');
    const content = new Group();
    this.root.add(content);
    // the hotel: a frame of twelve little rooms packed with logs, canes, cones and straw
    const wood = planks('#a58260', 0.5, 1.4);
    content.add(mesh(new BoxGeometry(1.4, 0.06, 0.4), wood, 0, 0.03, 0));
    content.add(mesh(new BoxGeometry(1.4, 0.08, 0.46), planks('#6e4f33', 0.5, 0.3), 0, 1.73, 0));
    for (const x of [-0.7, -0.23, 0.23, 0.7]) content.add(mesh(new BoxGeometry(0.05, 1.7, 0.4), wood, x, 0.88, 0));
    for (const y of [0.45, 0.88, 1.3]) content.add(mesh(new BoxGeometry(1.4, 0.04, 0.4), wood, 0, y, 0));
    const fill: Record<string, BufferGeometry[]> = { logs: [], canes: [], cones: [], straw: [] };
    const kinds = ['logs', 'canes', 'straw', 'cones', 'straw', 'logs', 'cones', 'logs', 'canes', 'straw', 'cones', 'canes'];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        const kind = kinds[r * 3 + c]!;
        const cx = (c - 1) * 0.465;
        const cy = 0.24 + r * 0.43;
        for (let i = 0; i < 6; i++) {
          const g =
            kind === 'cones'
              ? new SphereGeometry(0.07, 6, 5).scale(1, 1.3, 1)
              : kind === 'straw'
                ? new BoxGeometry(0.34, 0.025, 0.3)
                : new CylinderGeometry(kind === 'logs' ? 0.06 : 0.02, kind === 'logs' ? 0.06 : 0.02, 0.32, 8).rotateX(Math.PI / 2);
          const ox = ((i % 3) - 1) * (kind === 'logs' ? 0.12 : 0.1);
          const oy = (Math.floor(i / 3) - 0.5) * (kind === 'logs' ? 0.15 : 0.12) + (kind === 'straw' ? i * 0.012 : 0);
          fill[kind]!.push(g.translate(cx + (kind === 'straw' ? 0 : ox), cy + oy, 0));
        }
      }
    }
    const mats: Record<string, Material> = { logs: planks('#8a6a45', 0.3, 0.3), canes: matte('#c9b377', 0.8), cones: matte('#6a4426', 0.9), straw: matte('#d6b85a', 0.9) };
    for (const [k, list] of Object.entries(fill)) content.add(mesh(mergeGeometries(list.map((g) => g.toNonIndexed())), mats[k]!, 0, 0, 0));

    // the bugs, each a few bright shapes, sitting on the front of the hotel
    BUGS.forEach((b, i) => {
      const g = new Group();
      g.userData.dynamic = true; // each bug wiggles
      g.position.set(b.spot[0], b.spot[1], 0.24);
      const body = mesh(new SphereGeometry(0.075, 10, 8).scale(1, 0.8, 1.2), matte(b.body, 0.5), 0, 0, 0);
      g.add(body);
      g.add(mesh(new SphereGeometry(0.045, 8, 6), matte('#241810', 0.6), 0, 0.02, 0.085));
      if (/bee/i.test(b.name)) for (const z of [-0.02, 0.03]) g.add(mesh(new BoxGeometry(0.15, 0.02, 0.025), matte('#241810', 0.6), 0, 0.035, z));
      if (/Ladybird/.test(b.name)) for (const [x, z] of [[-0.03, -0.02], [0.03, 0.03]] as const) g.add(mesh(new SphereGeometry(0.015, 5, 4), matte('#1a1210', 0.6), x, 0.06, z));
      if (/Butterfly/.test(b.name)) for (const s of [-1, 1]) g.add(mesh(new BoxGeometry(0.14, 0.01, 0.12), matte('#c88ae0', 0.5), s * 0.12, 0.02, 0));
      const hit = new Mesh(new SphereGeometry(0.15, 8, 6), new MeshBasicMaterial({ visible: false }));
      g.add(hit);
      content.add(g);
      const rec = { group: g, found: false, phase: i * 1.3, pop: 0 };
      this.bugs.push(rec);
      const item = this.add({
        id: `bug-${i}`,
        object: hit,
        kind: 'press',
        label: 'A bug! Tap it to count it',
        accent: b.body,
        onPress: () => this.tapBug(i),
      });
      if (i === 0) this.hintable.push(item);
    });
    this.counter.mesh.position.set(0, 1.97, 0.05);
    content.add(this.counter.mesh);
    this.drawCounter();

    // the answers: three round buttons, shown once every bug has been found
    [6, 7, 8].forEach((n, i) => {
      const tex = canvasTexture(128, 128, (ctx, w, h) => {
        ctx.fillStyle = '#f0dfb8';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#2b1a0e';
        ctx.font = '900 84px "Nunito", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(n), w / 2, h / 2 + 4);
      });
      const disc = new Mesh(new CylinderGeometry(0.2, 0.2, 0.05, 24), [matte('#6a4a2c'), new MeshStandardMaterial({ map: tex, roughness: 0.8 }), matte('#6a4a2c')]);
      disc.rotation.x = Math.PI / 2;
      disc.position.set((i - 1) * 0.5, 0.95, 0.9);
      disc.visible = false;
      content.add(disc);
      const rec = { mesh: disc, n, shake: 0, item: null as unknown as Interactable };
      rec.item = this.add({
        id: `answer-${n}`,
        object: disc,
        kind: 'press',
        label: `${n} bugs`,
        accent: '#d8342a',
        enabled: () => this.found === BUGS.length && !this.finished,
        onPress: () => {
          if (n === BUGS.length) {
            this.snd('chime', i);
            this.finish();
          } else {
            rec.shake = 0.0001;
            this.snd('drop');
          }
        },
      });
      this.answers.push(rec);
    });
    this.puff = new Puff(ctx.glow, '#ffd27a');
    this.root.add(this.puff.points);
    this.puff.points.position.set(0, 1.0, 0.4);
    this.bake();
  }

  private drawCounter(): void {
    this.counter.draw((ctx, w, h) => {
      board(ctx, w, h);
      say(ctx, w, h, this.found < BUGS.length ? `Bugs found: ${this.found}` : this.finished ? 'Seven bugs live here!' : 'How many live here?');
    });
  }

  private tapBug(i: number): void {
    const b = this.bugs[i]!;
    this.touch();
    if (b.found) return;
    b.found = true;
    b.pop = 0.0001;
    this.found++;
    this.snd('pick');
    this.puff.start();
    for (const a of this.answers) a.mesh.visible = this.found === BUGS.length;
    this.drawCounter();
  }

  protected run(_t: number, time: number, motion: number): void {
    const dt = 1 / 60;
    this.puff.update(dt, motion);
    this.bugs.forEach((b) => {
      b.group.position.x += Math.sin(time * 2.2 + b.phase) * 0.0006 * motion;
      b.group.rotation.z = Math.sin(time * 3 + b.phase) * 0.12 * motion;
      if (b.pop > 0) {
        b.pop += dt;
        b.group.scale.setScalar(1 + Math.sin(Math.min(1, b.pop / 0.4) * Math.PI) * 0.6 * motion);
        if (b.pop > 0.45) {
          b.pop = 0;
          b.group.scale.setScalar(1);
        }
      }
      b.group.children[0]!.scale.y = b.found ? 0.5 : 0.8; // a counted bug is shown with a small tick above
    });
    for (const a of this.answers) {
      if (a.shake > 0) {
        a.shake += dt;
        a.mesh.position.x = (this.answers.indexOf(a) - 1) * 0.5 + Math.sin(a.shake * 50) * 0.03 * (1 - a.shake / 0.4);
        if (a.shake > 0.4) a.shake = 0;
      }
    }
    if (this.finished) this.drawCounterOnce();
  }

  private drawn = false;
  private drawCounterOnce(): void {
    if (this.drawn) return;
    this.drawn = true;
    this.drawCounter();
  }

  protected resetStation(): void {
    this.found = 0;
    this.drawn = false;
    for (const b of this.bugs) {
      b.found = false;
      b.pop = 0;
      b.group.scale.setScalar(1);
    }
    for (const a of this.answers) a.mesh.visible = false;
    this.puff.reset();
    this.drawCounter();
  }
}

// ── Sight 3: spot the hidden animals ────────────────────────────────────────

type Hidden = { kind: 'fox' | 'owl' | 'hare'; spot: Spot; label: string; color: string };

const HIDDEN: Hidden[] = [
  { kind: 'fox', spot: HIDDEN_ANIMALS.fox, label: 'A fox!', color: '#d8742c' },
  { kind: 'owl', spot: HIDDEN_ANIMALS.owl, label: 'An owl on the trunk!', color: '#a68a62' },
  { kind: 'hare', spot: HIDDEN_ANIMALS.hare, label: 'A hare in the grass!', color: '#b8a58a' },
];

/** A viewing platform at the edge of the forest: three animals hide among the plants; point at each one you spot. */
export class SpotAnimals extends TrailStation {
  private readonly animals: Array<{ group: Group; shrub: Mesh; found: boolean; pop: number; ring: Mesh }> = [];
  private readonly sign = liveSign(256, 96, 0.9, 0.34);
  private count = 0;

  constructor(ctx: SceneCtx, at: Spot) {
    super(ctx, at, '#d8742c', 'Lookout', 'Spot three hidden animals');
    this.standDistance = 1.6; // you stand in front of the platform and look out over it
    const content = new Group();
    this.root.add(content);
    const wood = planks('#b08a62', 0.6, 0.5);
    content.add(mesh(new BoxGeometry(2.0, 0.3, 1.5), wood, 0, 0.15, 0));
    for (const x of [-0.95, 0.95]) for (const z of [-0.7, 0.7]) content.add(mesh(new CylinderGeometry(0.04, 0.04, 1.0, 8), wood, x, 0.8, z));
    content.add(mesh(new BoxGeometry(2.0, 0.05, 0.06), wood, 0, 1.25, -0.7));
    content.add(mesh(new BoxGeometry(0.06, 0.05, 1.4), wood, -0.95, 1.25, 0));
    content.add(mesh(new BoxGeometry(0.06, 0.05, 1.4), wood, 0.95, 1.25, 0));
    // binoculars on a post
    content.add(mesh(new CylinderGeometry(0.03, 0.04, 0.6, 8), wood, 0.4, 0.6, 0.0));
    for (const x of [-0.05, 0.05]) content.add(mesh(new CylinderGeometry(0.045, 0.05, 0.22, 10).rotateX(Math.PI / 2), matte('#2e3a40', 0.5), 0.4 + x, 0.98, -0.05));
    this.sign.mesh.position.set(0, 1.6, -0.7);
    content.add(this.sign.mesh);
    this.drawSign();

    HIDDEN.forEach((h, i) => {
      const g = new Group();
      g.position.set(h.spot.x, 0, h.spot.z);
      g.rotation.y = Math.atan2(at.x - h.spot.x, at.z - h.spot.z);
      const fur = matte(h.color, 0.9, { flatShading: true });
      const dark = matte('#1d130c', 0.7);
      if (h.kind === 'fox') {
        g.add(mesh(new SphereGeometry(0.2, 10, 8).scale(1.5, 0.8, 0.8), fur, 0, 0.3, 0));
        g.add(mesh(new SphereGeometry(0.11, 10, 8), fur, 0.28, 0.42, 0));
        g.add(mesh(new CylinderGeometry(0, 0.07, 0.2, 6).rotateZ(-Math.PI / 2), matte('#f3e6d0', 0.9), 0.42, 0.4, 0));
        for (const z of [-0.06, 0.06]) g.add(mesh(new CylinderGeometry(0, 0.045, 0.14, 5), dark, 0.25, 0.56, z));
        g.add(mesh(new SphereGeometry(0.12, 8, 6).scale(2, 0.7, 0.7), matte('#f3e6d0', 0.9), -0.42, 0.28, 0));
      } else if (h.kind === 'owl') {
        g.add(mesh(new CylinderGeometry(0.2, 0.26, 2.6, 8), planks('#6a5038', 0.4, 2), 0, 1.3, -0.25)); // the trunk it sits on
        g.add(mesh(new SphereGeometry(0.18, 10, 8).scale(1, 1.3, 0.9), fur, 0, 2.55, 0.05));
        for (const x of [-0.07, 0.07]) {
          g.add(mesh(new SphereGeometry(0.05, 8, 6), matte('#f5e9a8', 0.4), x, 2.62, 0.17));
          g.add(mesh(new SphereGeometry(0.025, 6, 5), dark, x, 2.62, 0.21));
        }
        g.add(mesh(new CylinderGeometry(0, 0.025, 0.06, 4).rotateX(Math.PI / 2), matte('#d8a43a', 0.6), 0, 2.56, 0.2));
      } else {
        g.add(mesh(new SphereGeometry(0.18, 10, 8).scale(1.4, 0.9, 0.9), fur, 0, 0.22, 0));
        g.add(mesh(new SphereGeometry(0.1, 10, 8), fur, 0.24, 0.3, 0));
        for (const z of [-0.04, 0.04]) g.add(mesh(new SphereGeometry(0.04, 6, 5).scale(0.5, 2.6, 0.7), fur, 0.2, 0.5, z));
        g.add(mesh(new SphereGeometry(0.05, 6, 5), matte('#f3e6d0', 0.9), -0.28, 0.24, 0));
      }
      // the plants it hides behind
      const shrub = mesh(new SphereGeometry(0.5, 8, 6).scale(1.2, 0.8, 0.9), matte('#4f7f3a', 0.95), 0.5, 0.28, h.kind === 'owl' ? 0.2 : 0.1);
      shrub.userData.noBake = true; // the plants part when it is found
      g.add(shrub);
      const ring = new Mesh(new TorusGeometry(0.5, 0.02, 6, 28), new MeshBasicMaterial({ color: h.color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = h.kind === 'owl' ? 2.5 : 0.05;
      g.add(ring);
      const hit = new Mesh(new SphereGeometry(h.kind === 'owl' ? 0.35 : 0.45, 8, 6), new MeshBasicMaterial({ visible: false }));
      hit.position.y = h.kind === 'owl' ? 2.5 : 0.3;
      g.add(hit);
      bakeStatic(g);
      this.group.add(g);
      this.appear(g, 0.4 + i * 0.2);
      this.animals.push({ group: g, shrub, found: false, pop: 0, ring });
      const item = this.add({
        id: `hidden-${h.kind}`,
        object: hit,
        kind: 'press',
        label: 'Something is hiding here…',
        accent: h.color,
        onPress: () => this.spot(i),
      });
      if (i === 0) this.hintable.push(item);
    });
    this.bake();
  }

  private drawSign(): void {
    this.sign.draw((ctx, w, h) => {
      board(ctx, w, h);
      say(ctx, w, h, this.count >= HIDDEN.length ? 'All three spotted!' : `Spotted: ${this.count} of ${HIDDEN.length}`);
    });
  }

  private spot(i: number): void {
    this.touch();
    const a = this.animals[i]!;
    if (a.found) return;
    a.found = true;
    a.pop = 0.0001;
    this.count++;
    this.snd(i === 1 ? 'chirp' : 'snuffle');
    this.drawSign();
    if (this.count === HIDDEN.length) this.finish();
  }

  protected run(): void {
    const dt = 1 / 60;
    this.animals.forEach((a, i) => {
      if (a.found) {
        a.shrub.position.x += (1.1 - a.shrub.position.x) * 0.05; // the plants part
        (a.ring.material as MeshBasicMaterial).opacity = 0.55 + Math.sin(this.now * 2 + i) * 0.15;
      }
      if (a.pop > 0) {
        a.pop += dt;
        a.group.scale.setScalar(1 + Math.sin(Math.min(1, a.pop / 0.5) * Math.PI) * 0.12);
        if (a.pop > 0.55) {
          a.pop = 0;
          a.group.scale.setScalar(1);
        }
      }
    });
  }

  protected resetStation(): void {
    this.count = 0;
    HIDDEN.forEach((_, i) => {
      const a = this.animals[i]!;
      a.found = false;
      a.pop = 0;
      a.shrub.position.x = 0.5;
      (a.ring.material as MeshBasicMaterial).opacity = 0;
    });
    this.drawSign();
  }
}

// ── Smell 2 and Touch 2: guess what it is ───────────────────────────────────

interface Subject {
  /** What you notice (shown on the sign when you open it). */
  clue: string;
  /** The colour of its scent cloud, or of the light in its hole. */
  color: string;
  /** Which card is the right answer. */
  answer: number;
}
interface CardSpec {
  icon: Icon;
  label: string;
}
interface MatchConfig {
  kind: 'logs' | 'box';
  title: string;
  sub: string;
  accent: string;
  subjects: Subject[];
  cards: CardSpec[];
}

export const SNIFF_LOGS: MatchConfig = {
  kind: 'logs',
  title: 'Sniff-log boxes',
  sub: 'Open one, then guess',
  accent: '#a67bc9',
  subjects: [
    { clue: 'Resinous and sharp, like a pine wood', color: '#e8b04a', answer: 0 },
    { clue: 'Fresh and cool, a herbal tea', color: '#6fd08a', answer: 1 },
    { clue: 'Dark, sweet and a little spicy', color: '#7a86e8', answer: 2 },
  ],
  cards: [
    { icon: 'pine', label: 'Pine resin' },
    { icon: 'mint', label: 'Wild mint' },
    { icon: 'juniper', label: 'Juniper' },
  ],
};

export const MYSTERY_BOX: MatchConfig = {
  kind: 'box',
  title: 'Mystery box',
  sub: 'Reach in, feel, guess',
  accent: '#c98f5a',
  subjects: [
    { clue: 'Soft, damp and springy', color: '#8ad06a', answer: 0 },
    { clue: 'Prickly, with overlapping scales', color: '#e0a060', answer: 1 },
    { clue: 'Cool, hard and a little gritty', color: '#a8b0c0', answer: 2 },
  ],
  cards: [
    { icon: 'moss', label: 'Moss' },
    { icon: 'cone', label: 'Pine cone' },
    { icon: 'stone', label: 'Stone' },
  ],
};

/** Three things to examine (sniff-log boxes, or the holes of a mystery box) and three cards to name them with. */
export class MatchStation extends TrailStation {
  private readonly subjects: Array<{ lid: Mesh; solved: boolean; open: number; hole: Mesh; reveal: Object3D; shake: number }> = [];
  private readonly cardMeshes: Array<{ mesh: Mesh; shake: number; baseX: number }> = [];
  private readonly clueSign = liveSign(384, 112, 1.5, 0.42);
  private selected = -1;
  private readonly puffs: Puff[] = [];
  private solvedCount = 0;

  constructor(
    ctx: SceneCtx,
    at: Spot,
    private readonly cfg: MatchConfig,
  ) {
    super(ctx, at, cfg.accent, cfg.title, cfg.sub);
    const content = new Group();
    this.root.add(content);
    const wood = planks('#a98764', 0.5, 1);
    if (cfg.kind === 'box') {
      content.add(mesh(new BoxGeometry(1.9, 0.9, 0.7), wood, 0, 0.75, 0));
      for (const x of [-0.85, 0.85]) for (const z of [-0.28, 0.28]) content.add(mesh(new BoxGeometry(0.08, 0.3, 0.08), wood, x, 0.15, z));
    } else {
      content.add(mesh(new BoxGeometry(2.0, 0.12, 0.7), wood, 0, 0.06, 0));
    }
    cfg.subjects.forEach((s, i) => {
      const x = (i - 1) * 0.62;
      const holder = new Group();
      holder.position.set(x, 0, 0);
      let lid: Mesh;
      let hole: Mesh;
      if (cfg.kind === 'logs') {
        holder.add(mesh(new CylinderGeometry(0.2, 0.23, 0.55, 16), planks('#7a5a3a', 0.6, 1), 0, 0.4, 0));
        holder.add(mesh(new CylinderGeometry(0.16, 0.16, 0.02, 16), matte('#1a120c', 1), 0, 0.68, 0));
        lid = mesh(new CylinderGeometry(0.235, 0.235, 0.05, 16), planks('#9a7a55', 0.4, 0.3), 0, 0.71, 0);
        hole = new Mesh(new CylinderGeometry(0.15, 0.15, 0.01, 16), new MeshBasicMaterial({ color: s.color, transparent: true, opacity: 0 }));
        hole.position.set(0, 0.69, 0);
        holder.add(lid, hole);
        const answer = cfg.cards[s.answer]!;
        const reveal = card(answer.icon, answer.label); // shown above the open log once it is named
        reveal.scale.setScalar(0.5);
        reveal.userData.dynamic = true;
        reveal.position.set(0, 1.15, 0);
        reveal.visible = false;
        holder.add(reveal);
        this.subjects.push({ lid, solved: false, open: 0, hole, reveal, shake: 0 });
      } else {
        // a round hole in the front, with a cloth flap
        hole = new Mesh(new CylinderGeometry(0.16, 0.16, 0.05, 20).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: '#0d0907' }));
        hole.position.set(0, 0.78, 0.36);
        const glow = new Mesh(new TorusGeometry(0.17, 0.02, 6, 24), new MeshBasicMaterial({ color: s.color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false }));
        glow.position.set(0, 0.78, 0.375);
        lid = mesh(new BoxGeometry(0.38, 0.4, 0.02), matte('#8a3b2e', 0.95), 0, 0.82, 0.385); // the cloth flap
        holder.add(hole, glow, lid);
        // what is inside: shown on top once guessed
        const obj = i === 0 ? mesh(new SphereGeometry(0.17, 8, 6).scale(1.2, 0.7, 1), matte('#6fa14a', 0.95), 0, 1.28, 0) : i === 1 ? mesh(coneGeometry(3), matte('#8a5a32', 0.9), 0, 1.3, 0) : mesh(new DodecahedronGeometry(0.15), matte('#8c8f94', 0.85), 0, 1.3, 0);
        obj.visible = false;
        obj.userData.dynamic = true;
        if (i === 1) obj.scale.setScalar(1.6);
        holder.add(obj);
        this.subjects.push({ lid, solved: false, open: 0, hole: glow, reveal: obj, shake: 0 });
      }
      content.add(holder);
      const item = this.add({
        id: `subject-${i}`,
        object: lid,
        kind: 'press',
        label: cfg.kind === 'logs' ? 'A log with a lid: lift it and sniff' : 'A hole: reach in and feel',
        accent: s.color,
        enabled: () => !this.subjects[i]!.solved,
        onPress: () => this.examine(i),
      });
      if (i === 0) this.hintable.push(item);
      if (cfg.kind === 'logs') this.puffs.push(new Puff(ctx.glow, s.color));
      if (cfg.kind === 'logs') {
        this.puffs[i]!.points.position.set(x, 0.75, 0);
        content.add(this.puffs[i]!.points);
      }
    });
    // the clue, and the cards to guess with
    this.clueSign.mesh.position.set(0, cfg.kind === 'box' ? 1.7 : 1.35, -0.1);
    content.add(this.clueSign.mesh);
    cfg.cards.forEach((c, j) => {
      const m = card(c.icon, c.label);
      const baseX = (j - 1) * 0.62;
      m.position.set(baseX, 0.55, 1.15);
      m.rotation.x = -0.35;
      content.add(m);
      this.cardMeshes.push({ mesh: m, shake: 0, baseX });
      this.add({
        id: `card-${j}`,
        object: m,
        kind: 'press',
        label: `${c.label}?`,
        accent: cfg.accent,
        onPress: () => this.guess(j),
      });
    });
    this.drawClue();
    this.bake();
  }

  private drawClue(): void {
    this.clueSign.draw((ctx, w, h) => {
      board(ctx, w, h);
      const text = this.finished
        ? 'You named them all!'
        : this.selected >= 0
          ? this.cfg.subjects[this.selected]!.clue
          : this.cfg.kind === 'logs'
            ? 'Lift a lid, then pick the right card'
            : 'Reach into a hole, then pick the right card';
      say(ctx, w, h, text, 36, 700);
    });
  }

  private examine(i: number): void {
    this.touch();
    const s = this.subjects[i]!;
    if (s.solved) return;
    this.selected = i;
    s.open = Math.max(s.open, 0.0001);
    this.snd(this.cfg.kind === 'logs' ? 'basket' : 'rustle');
    this.puffs[i]?.start();
    this.drawClue();
  }

  private guess(j: number): void {
    this.touch();
    const card = this.cardMeshes[j]!;
    if (this.selected < 0) {
      card.shake = 0.0001;
      this.snd('tick');
      return;
    }
    const s = this.subjects[this.selected]!;
    if (this.cfg.subjects[this.selected]!.answer === j) {
      s.solved = true;
      s.open = 1;
      this.solvedCount++;
      s.reveal.visible = true;
      this.snd('chime', j);
      this.selected = -1;
      if (this.solvedCount === this.cfg.subjects.length) this.finish();
    } else {
      card.shake = 0.0001;
      this.snd('drop');
    }
    this.drawClue();
  }

  protected run(_t: number, time: number, motion: number): void {
    const dt = 1 / 60;
    for (const p of this.puffs) p.update(dt, motion);
    this.subjects.forEach((s, i) => {
      const target = this.selected === i || s.solved ? 1 : 0;
      s.open += (target - s.open) * 0.12;
      if (this.cfg.kind === 'logs') {
        s.lid.position.y = 0.71 + s.open * 0.35;
        s.lid.rotation.z = s.open * 0.9;
        s.lid.position.x = s.open * 0.12;
        (s.hole.material as MeshBasicMaterial).opacity = s.open * (0.55 + Math.sin(time * 3) * 0.1 * motion);
      } else {
        s.lid.rotation.x = -s.open * 1.2;
        (s.hole.material as MeshBasicMaterial).opacity = s.open * 0.8;
        if (s.reveal.visible) s.reveal.position.y = 1.28 + Math.sin(time * 2 + i) * 0.03 * motion;
      }
    });
    for (const c of this.cardMeshes) {
      if (c.shake > 0) {
        c.shake += dt;
        c.mesh.position.x = c.baseX + Math.sin(c.shake * 50) * 0.04 * (1 - c.shake / 0.4);
        if (c.shake > 0.4) {
          c.shake = 0;
          c.mesh.position.x = c.baseX;
        }
      }
    }
  }

  protected resetStation(): void {
    this.selected = -1;
    this.solvedCount = 0;
    for (const s of this.subjects) {
      s.solved = false;
      s.open = 0;
      s.reveal.visible = false;
      (s.hole.material as MeshBasicMaterial).opacity = 0;
    }
    for (const p of this.puffs) p.reset();
    this.drawClue();
  }
}

// ── Smell 3: rub and sniff ──────────────────────────────────────────────────

const RUBS: Array<{ name: string; icon: Icon; color: string; note: string; bark: string }> = [
  { name: 'Pine', icon: 'pine', color: '#e8b04a', note: 'Warm, sweet and resinous', bark: '#8a5a38' },
  { name: 'Spruce', icon: 'spruce', color: '#6fd08a', note: 'Sharp, fresh, like a forest morning', bark: '#6a4c34' },
  { name: 'Oak', icon: 'oak', color: '#c9964a', note: 'Deep, woody and a little sweet', bark: '#5a4632' },
];

/** Rub the needles and bark between your hands: friction warms them, and the tree's own perfume wakes up. */
export class RubStation extends TrailStation {
  private readonly trees: Array<{ item: Interactable; holder: Group; home: Vector3; rub: number; done: boolean; bar: Mesh; puff: Puff; held: Vector3 | null; lastAt: number }> = [];
  private readonly sign = liveSign(384, 112, 1.6, 0.44);
  private lastNote = 'Grab a bundle and rub it back and forth';

  constructor(ctx: SceneCtx, at: Spot) {
    super(ctx, at, '#a67bc9', 'Rub and sniff', 'Rub it until it warms up');
    this.standDistance = 1.5;
    const content = new Group();
    this.root.add(content);
    RUBS.forEach((r, i) => {
      const x = (i - 1) * 1.0;
      content.add(mesh(new CylinderGeometry(0.17, 0.21, 1.2, 12), planks(r.bark, 0.6, 2), x, 0.6, -0.1));
      content.add(mesh(new CylinderGeometry(0.0, 0.3, 0.3, 8), matte(i === 2 ? '#6b8f3f' : '#2f6a43', 0.9, { flatShading: true }), x, 1.35, -0.1));
      // a little board with the tree's picture, a bundle to rub, and a progress bar
      const c = card(r.icon, r.name);
      c.scale.setScalar(0.62);
      c.position.set(x, 1.0, 0.1);
      content.add(c);
      const holder = new Group();
      const home = new Vector3(x, 0.78, 0.62);
      holder.position.copy(home);
      const needles = i < 2;
      if (needles) {
        for (let k = 0; k < 12; k++) holder.add(mesh(new CylinderGeometry(0.006, 0.006, 0.22, 4), matte(i === 0 ? '#4f8a45' : '#2f5f43', 0.9), (k - 6) * 0.008, 0, (k % 3) * 0.006).rotateZ(Math.PI / 2 + (k % 5) * 0.03));
        holder.add(mesh(new CylinderGeometry(0.018, 0.018, 0.05, 6), matte('#8a5a32', 0.9), 0.0, 0, 0));
      } else holder.add(mesh(new BoxGeometry(0.2, 0.05, 0.12), planks('#5a4632', 0.3, 0.3), 0, 0, 0));
      content.add(holder);
      const hit = new Mesh(new SphereGeometry(0.16, 8, 6), new MeshBasicMaterial({ visible: false }));
      holder.add(hit);
      const bar = new Mesh(new BoxGeometry(1, 0.05, 0.03), new MeshBasicMaterial({ color: r.color }));
      bar.position.set(x - 0.3, 1.45, 0.12);
      bar.userData.noBake = true;
      bar.scale.x = 0.001;
      content.add(bar);
      const puff = new Puff(ctx.glow, r.color, 36);
      puff.points.position.set(x, 1.2, 0.3);
      content.add(puff.points);
      const rec = { item: null as unknown as Interactable, holder, home, rub: 0, done: false, bar, puff, held: null as Vector3 | null, lastAt: 0 };
      rec.item = this.add({
        id: `rub-${i}`,
        object: holder,
        kind: 'grab',
        label: `${r.name}: rub it between your hands`,
        accent: r.color,
        onGrab: () => {
          this.touch();
          rec.held = null;
          this.snd('pick');
        },
        onHeld: (world) => this.rubbing(i, world),
        onRelease: () => {
          rec.held = null;
          return false; // back to its place
        },
      });
      if (i === 0) this.hintable.push(rec.item);
      this.trees.push(rec);
    });
    this.sign.mesh.position.set(0, 1.85, -0.1);
    content.add(this.sign.mesh);
    this.drawSign();
    this.bake();
  }

  private drawSign(): void {
    this.sign.draw((ctx, w, h) => {
      board(ctx, w, h);
      say(ctx, w, h, this.finished ? 'Three forest perfumes woken!' : this.lastNote, 34, 700);
    });
  }

  private rubbing(i: number, world: Vector3): void {
    const t = this.trees[i]!;
    const now = performance.now() / 1000;
    if (t.held && !t.done) {
      const dt = Math.max(0.001, now - t.lastAt);
      const d = world.distanceTo(t.held);
      const speed = d / dt;
      if (speed > 0.45 && d < 0.5) {
        t.rub += d;
        if (Math.floor(t.rub * 6) % 3 === 0) this.snd('rustle');
        if (t.rub >= 1.5) {
          t.done = true;
          this.lastNote = `${RUBS[i]!.name}: ${RUBS[i]!.note}`;
          this.snd('chime', i + 1);
          t.puff.start();
          if (this.trees.every((x) => x.done)) this.finish();
          this.drawSign();
        }
      }
    }
    t.held = world.clone();
    t.lastAt = now;
  }

  protected run(): void {
    const dt = 1 / 60;
    this.trees.forEach((t, i) => {
      t.puff.update(dt, 1);
      t.bar.scale.x = Math.max(0.001, Math.min(1, t.rub / 1.5) * 0.6);
      t.bar.position.x = (i - 1) * 1.0 - 0.3 + t.bar.scale.x / 2;
    });
  }

  protected resetStation(): void {
    this.lastNote = 'Grab a bundle and rub it back and forth';
    for (const t of this.trees) {
      t.rub = 0;
      t.done = false;
      t.held = null;
      t.puff.reset();
      t.bar.scale.x = 0.001;
    }
    this.drawSign();
  }
}

// ── Touch 3: build a shelter ────────────────────────────────────────────────

const BRANCHES = 7;
const MOSSES = 3;

/** A lean-to to build from loose parts: lay branches against the ridge pole, then moss over them. */
export class ShelterStation extends TrailStation {
  private readonly slots: Array<{ pos: Vector3; rot: number; kind: 'branch' | 'moss'; filled: boolean; ghost: Mesh }> = [];
  private readonly pieces: Array<{ holder: Group; kind: 'branch' | 'moss'; home: Vector3; homeRot: Vector3; placed: number; item: Interactable }> = [];
  private readonly sign = liveSign(256, 96, 0.9, 0.34);
  private placed = 0;

  constructor(ctx: SceneCtx, at: Spot) {
    super(ctx, at, '#c98f5a', 'Build a shelter', 'Branches first, then moss');
    this.standDistance = 1.8; // the shelter is wide
    const content = new Group();
    this.root.add(content);
    const bark = planks('#7a5a3a', 0.4, 2);
    // the frame: two forked posts and a ridge pole
    for (const x of [-1.5, 1.5]) {
      content.add(mesh(new CylinderGeometry(0.06, 0.08, 1.55, 8), bark, x, 0.78, 0));
      content.add(mesh(new SphereGeometry(0.09, 8, 6), bark, x, 1.5, 0));
    }
    content.add(mesh(new CylinderGeometry(0.05, 0.05, 3.3, 8).rotateZ(Math.PI / 2), bark, 0, 1.5, 0));
    // where the branches go (ghosts), leaning from the ridge down to the ground behind
    const ghostMat = () => new MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.28, blending: AdditiveBlending, depthWrite: false, fog: false });
    const lean = Math.atan2(0.95, 1.5);
    for (let i = 0; i < BRANCHES; i++) {
      const x = -1.2 + i * 0.4;
      const ghost = new Mesh(new CylinderGeometry(0.035, 0.045, 1.75, 6), ghostMat());
      ghost.position.set(x, 0.75, -0.48);
      ghost.rotation.x = lean;
      content.add(ghost);
      this.slots.push({ pos: new Vector3(x, 0.75, -0.48), rot: lean, kind: 'branch', filled: false, ghost });
    }
    for (let i = 0; i < MOSSES; i++) {
      const x = -0.8 + i * 0.8;
      const ghost = new Mesh(new SphereGeometry(0.28, 8, 6).scale(1.5, 0.5, 1), ghostMat());
      ghost.position.set(x, 1.12, -0.62);
      ghost.visible = false;
      content.add(ghost);
      this.slots.push({ pos: new Vector3(x, 1.12, -0.62), rot: 0, kind: 'moss', filled: false, ghost });
    }
    // loose parts on the ground at the side: branches to lay, moss to cover
    for (let i = 0; i < BRANCHES; i++) {
      const holder = new Group();
      holder.add(mesh(new CylinderGeometry(0.035, 0.045, 1.75, 6), planks('#8a6a45', 0.3, 2), 0, 0, 0));
      const home = new Vector3(2.05 + (i % 2) * 0.22, 0.06 + Math.floor(i / 2) * 0.07, 0.2 + i * 0.16 - 0.5);
      const homeRot = new Vector3(0, 0, Math.PI / 2 + (i - 3) * 0.05);
      holder.position.copy(home);
      holder.rotation.set(homeRot.x, homeRot.y, homeRot.z);
      content.add(holder);
      this.addPiece(holder, 'branch', home, homeRot, i);
    }
    for (let i = 0; i < MOSSES; i++) {
      const holder = new Group();
      holder.add(mesh(new SphereGeometry(0.22, 8, 6).scale(1.4, 0.55, 1), matte('#6fa14a', 0.95, { flatShading: true }), 0, 0, 0));
      const home = new Vector3(-2.0, 0.12, 0.2 + i * 0.4);
      holder.position.copy(home);
      content.add(holder);
      this.addPiece(holder, 'moss', home, new Vector3(), BRANCHES + i);
    }
    this.sign.mesh.position.set(0, 1.9, -0.05);
    content.add(this.sign.mesh);
    this.drawSign();
    this.bake();
  }

  private addPiece(holder: Group, kind: 'branch' | 'moss', home: Vector3, homeRot: Vector3, index: number): void {
    const hit = new Mesh(new SphereGeometry(kind === 'branch' ? 0.35 : 0.3, 6, 5), new MeshBasicMaterial({ visible: false }));
    holder.add(hit);
    const rec = { holder, kind, home, homeRot, placed: -1, item: null as unknown as Interactable };
    rec.item = this.add({
      id: `${kind}-${index}`,
      object: holder,
      kind: 'grab',
      label: kind === 'branch' ? 'A branch: lay it against the ridge pole' : 'Moss: lay it over the branches',
      accent: '#c98f5a',
      enabled: () => (kind === 'branch' || this.branchesDone()) && rec.placed < 0,
      onGrab: () => {
        this.touch();
        this.snd('pick');
      },
      onRelease: (world) => this.drop(rec, world),
    });
    if (index === 0) this.hintable.push(rec.item);
    this.pieces.push(rec as (typeof this.pieces)[number]);
  }

  private branchesDone(): boolean {
    return this.slots.filter((s) => s.kind === 'branch' && s.filled).length === BRANCHES;
  }

  private drop(p: (typeof this.pieces)[number], world: Vector3): boolean {
    const local = this.root.worldToLocal(world.clone());
    let best = -1;
    let bestD = 0.6;
    this.slots.forEach((s, i) => {
      if (s.filled || s.kind !== p.kind) return;
      if (s.kind === 'moss' && !this.branchesDone()) return;
      const d = s.pos.distanceTo(local);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best < 0) {
      this.snd('drop');
      return false;
    }
    const s = this.slots[best]!;
    s.filled = true;
    s.ghost.visible = false;
    p.placed = best;
    p.holder.position.copy(s.pos);
    p.holder.rotation.set(s.rot, 0, 0);
    this.placed++;
    this.snd('knock');
    if (this.branchesDone()) for (const sl of this.slots) if (sl.kind === 'moss' && !sl.filled) sl.ghost.visible = true;
    this.drawSign();
    if (this.placed === BRANCHES + MOSSES) this.finish();
    return true;
  }

  private drawSign(): void {
    this.sign.draw((ctx, w, h) => {
      board(ctx, w, h);
      const text = this.finished ? 'A snug shelter!' : this.branchesDone() ? 'Now cover it with moss' : `Branches: ${this.slots.filter((s) => s.kind === 'branch' && s.filled).length} of ${BRANCHES}`;
      say(ctx, w, h, text, 34);
    });
  }

  protected run(): void {
    for (const s of this.slots) {
      if (!s.filled && s.ghost.visible) (s.ghost.material as MeshBasicMaterial).opacity = 0.2 + Math.sin(this.now * 2.5 + s.pos.x * 3) * 0.1;
    }
    if (this.finished) this.drawSignOnce();
  }

  private drawn = false;
  private drawSignOnce(): void {
    if (this.drawn) return;
    this.drawn = true;
    this.drawSign();
  }

  protected resetStation(): void {
    this.placed = 0;
    this.drawn = false;
    for (const s of this.slots) {
      s.filled = false;
      s.ghost.visible = s.kind === 'branch';
    }
    for (const p of this.pieces) {
      p.placed = -1;
      p.holder.position.copy(p.home);
      p.holder.rotation.set(p.homeRot.x, p.homeRot.y, p.homeRot.z);
    }
    this.drawSign();
  }
}

// ── Smell 4: the take-home sachet ───────────────────────────────────────────

const SACHET_INGREDIENTS: Array<{ name: string; note: string; color: string; speck: string }> = [
  { name: 'Pine needles', note: 'Pine needles: resin and sunshine', color: '#3f7a45', speck: '#2f6a43' },
  { name: 'Cedar shavings', note: 'Cedar shavings: warm and woody', color: '#c98f5a', speck: '#b07a45' },
  { name: 'Chamomile', note: 'Chamomile: soft and apple-sweet', color: '#f1e3a0', speck: '#ffffff' },
  { name: 'Peppermint', note: 'Peppermint: cool and sharp', color: '#5fb36a', speck: '#3f9a55' },
  { name: 'Linden blossom', note: 'Linden blossom: sweet like honey', color: '#d8d070', speck: '#e8e08a' },
];

/** The Forest Mother's nose: the stamp's picture (a purple ink print, or on a wooden disc). */
function noseTexture(ink: string, background: string | null): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, 128, 128);
    }
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    // the bridge and the round tip of the nose
    ctx.beginPath();
    ctx.moveTo(52, 22);
    ctx.quadraticCurveTo(46, 70, 34, 84);
    ctx.lineTo(82, 84);
    ctx.quadraticCurveTo(66, 66, 66, 22);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(58, 88, 30, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    // the nostrils are left open
    ctx.globalCompositeOperation = 'destination-out';
    for (const x of [48, 68]) {
      ctx.beginPath();
      ctx.ellipse(x, 92, 5, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    if (background) {
      ctx.fillStyle = background;
      for (const x of [48, 68]) {
        ctx.beginPath();
        ctx.ellipse(x, 92, 5, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // three curls of scent
    ctx.fillStyle = ink;
    for (const [x, y] of [[94, 40], [104, 62], [96, 84]] as const) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + 10, y - 8, x - 10, y - 16, x, y - 24);
      ctx.stroke();
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/**
 * The end of the Smell trail: fill a small linen pouch with pine needles, cedar shavings and dried Latvian herbs, then
 * stamp it with the Forest Mother's nose: a keepsake that brings the smell of the pine forest home.
 */
export class SachetStation extends TrailStation {
  private readonly pinches: Array<{ holder: Group; home: Vector3; used: boolean; item: Interactable }> = [];
  private readonly sign = liveSign(384, 112, 1.6, 0.44);
  private readonly mouth = new Group();
  private readonly tied = new Group();
  private readonly heap: Mesh;
  private readonly decal: Mesh;
  private readonly stamp = new Group();
  private readonly stampHome = new Vector3(1.0, 0.92, 0.34);
  private readonly puff: Puff;
  private readonly mouthAt = new Vector3(0, 1.2, 0.3);
  private filled = 0;
  private note = '';
  private stampAge = -1;
  private lastTime = 0;

  constructor(ctx: SceneCtx, at: Spot) {
    super(ctx, at, '#a67bc9', 'Take-home sachet', 'Fill it, then stamp it');
    const content = new Group();
    this.root.add(content);
    const wood = planks('#8a6a45', 1, 1);
    // a table to work at, and a board behind it for the sign
    content.add(mesh(new BoxGeometry(2.5, 0.06, 0.9), wood, 0, 0.8, 0.05));
    for (const x of [-1.15, 1.15]) for (const z of [-0.3, 0.4]) content.add(mesh(new BoxGeometry(0.08, 0.78, 0.08), wood, x, 0.39, z));
    for (const x of [-1.2, 1.2]) content.add(mesh(new CylinderGeometry(0.05, 0.06, 1.8, 8), planks('#6a4a2c', 0.4, 2), x, 0.9, -0.5));
    this.sign.mesh.position.set(0, 1.75, -0.5);
    content.add(this.sign.mesh);

    // five bowls with a pinch of each ingredient to pick up
    SACHET_INGREDIENTS.forEach((ing, i) => {
      const x = (i - 2) * 0.46;
      content.add(mesh(new CylinderGeometry(0.17, 0.12, 0.1, 12), planks('#5a4632', 0.5, 0.5), x, 0.88, -0.2));
      content.add(mesh(new SphereGeometry(0.15, 10, 6).scale(1, 0.4, 1), matte(ing.color, 0.95, { flatShading: true }), x, 0.92, -0.2));
      const holder = new Group();
      const home = new Vector3(x, 1.0, -0.2);
      holder.position.copy(home);
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        holder.add(mesh(new SphereGeometry(0.028, 5, 4), matte(k % 3 === 0 ? ing.speck : ing.color, 0.9), Math.cos(a * 2) * 0.05, (k % 3) * 0.022, Math.sin(a * 2) * 0.05, false));
      }
      const hit = new Mesh(new SphereGeometry(0.15, 8, 6), new MeshBasicMaterial({ visible: false }));
      holder.add(hit);
      content.add(holder);
      const rec = { holder, home, used: false, item: null as unknown as Interactable };
      rec.item = this.add({
        id: `sachet-${i}`,
        object: holder,
        kind: 'grab',
        label: `${ing.name}: drop a pinch into the pouch`,
        accent: ing.color,
        enabled: () => !rec.used,
        onGrab: () => {
          this.touch();
          this.snd('pick');
        },
        onRelease: (world) => this.drop(i, world),
      });
      if (i === 0) this.hintable.push(rec.item);
      this.pinches.push(rec);
    });

    // the pouch: a linen bag, open at the top until it is full and tied
    const linen = matte('#d9c9a3', 0.95);
    const pouch = new Group();
    pouch.position.set(0, 0.83, 0.3);
    pouch.add(mesh(new SphereGeometry(0.17, 14, 10).scale(1, 1.05, 0.62), linen, 0, 0.18, 0));
    pouch.add(mesh(new CylinderGeometry(0.115, 0.09, 0.07, 14, 1, true), matte('#cdbb92', 0.95, { side: DoubleSide }), 0, 0.335, 0)); // the gathered top
    this.mouth.add(mesh(new TorusGeometry(0.1, 0.014, 6, 16).rotateX(Math.PI / 2), matte('#c4b283', 0.95), 0, 0.36, 0));
    this.mouth.add(mesh(new CylinderGeometry(0.09, 0.09, 0.01, 14), matte('#2a1c10', 1), 0, 0.352, 0, false));
    this.mouth.userData.noBake = true;
    pouch.add(this.mouth);
    this.heap = mesh(new SphereGeometry(0.095, 10, 6).scale(1, 0.55, 1), matte('#3f7a45', 0.95, { flatShading: true }), 0, 0.355, 0, false);
    this.heap.userData.noBake = true;
    this.heap.visible = false;
    pouch.add(this.heap);
    this.tied.add(mesh(new CylinderGeometry(0.03, 0.09, 0.14, 10), linen, 0, 0.42, 0));
    this.tied.add(mesh(new TorusGeometry(0.05, 0.01, 5, 12).rotateX(Math.PI / 2), matte('#8a5a32', 0.9), 0, 0.4, 0));
    for (const s of [-1, 1]) this.tied.add(mesh(new SphereGeometry(0.03, 6, 5).scale(1.3, 0.8, 0.8), matte('#8a5a32', 0.9), s * 0.04, 0.5, 0));
    this.tied.userData.noBake = true;
    this.tied.visible = false;
    pouch.add(this.tied);
    this.decal = new Mesh(new PlaneGeometry(0.17, 0.17), new MeshBasicMaterial({ map: noseTexture('#7a4fa0', null), transparent: true, depthWrite: false, fog: false }));
    this.decal.position.set(0, 0.2, 0.17 * 0.65 + 0.012);
    this.decal.userData.noBake = true;
    this.decal.visible = false;
    pouch.add(this.decal);
    content.add(pouch);
    this.puff = new Puff(ctx.glow, '#a67bc9', 30);
    this.puff.points.position.set(0, 1.05, 0.3);
    content.add(this.puff.points);

    // the stamp: a wooden handle with the nose on top
    this.stamp.position.copy(this.stampHome);
    this.stamp.add(mesh(new CylinderGeometry(0.075, 0.075, 0.035, 12), planks('#6a4a2c', 0.5, 0.5), 0, 0, 0));
    this.stamp.add(mesh(new CylinderGeometry(0.03, 0.04, 0.12, 8), planks('#8a6a45', 0.4, 0.6), 0, 0.075, 0));
    this.stamp.add(mesh(new CylinderGeometry(0.06, 0.06, 0.03, 12), matte('#e8cfa4', 0.8), 0, 0.15, 0));
    const face = new Mesh(new CircleGeometry(0.052, 14).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: noseTexture('#7a4fa0', '#e8cfa4'), fog: false }));
    face.position.y = 0.166;
    face.userData.noBake = true;
    this.stamp.add(face);
    const hit = new Mesh(new SphereGeometry(0.16, 8, 6), new MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.08;
    this.stamp.add(hit);
    content.add(this.stamp);
    this.add({
      id: 'sachet-stamp',
      object: this.stamp,
      kind: 'press',
      label: "Stamp it with the Forest Mother's nose",
      accent: '#a67bc9',
      enabled: () => this.filled === SACHET_INGREDIENTS.length && this.stampAge < 0 && !this.finished,
      onPress: () => this.pressStamp(),
    });
    this.drawSign();
    this.bake();
  }

  private drop(i: number, world: Vector3): boolean {
    const p = this.pinches[i]!;
    const local = this.root.worldToLocal(world.clone());
    if (p.used || local.distanceTo(this.mouthAt) > 0.5) {
      this.snd('drop');
      return false;
    }
    p.used = true;
    p.holder.position.copy(p.home);
    p.holder.visible = false;
    this.filled++;
    const ing = SACHET_INGREDIENTS[i]!;
    this.note = ing.note;
    (this.heap.material as MeshStandardMaterial).color.set(ing.color);
    this.heap.visible = true;
    this.heap.scale.setScalar(0.35 + (0.65 * this.filled) / SACHET_INGREDIENTS.length);
    this.snd('rustle');
    this.snd('chime', i);
    if (this.filled === SACHET_INGREDIENTS.length) {
      this.mouth.visible = false;
      this.heap.visible = false;
      this.tied.visible = true; // full: the drawstring is pulled tight
      this.snd('knock');
    }
    this.drawSign();
    return true;
  }

  private pressStamp(): void {
    this.touch();
    this.stampAge = 0;
    this.snd('pick');
  }

  private drawSign(): void {
    this.sign.draw((ctx, w, h) => {
      board(ctx, w, h);
      const n = SACHET_INGREDIENTS.length;
      const text = this.finished
        ? 'Your keepsake is ready: take the forest home!'
        : this.filled === n
          ? "Tied! Now stamp it with the Forest Mother's nose"
          : this.filled === 0
            ? 'Fill the pouch: drop a pinch of each in'
            : `${this.filled} of ${n}: ${this.note}`;
      say(ctx, w, h, text, 32, 700);
    });
  }

  protected run(_t: number, time: number, motion: number): void {
    const dt = Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    this.puff.update(dt, motion);
    if (this.stampAge < 0) return;
    this.stampAge += dt;
    const a = this.stampAge;
    // up and over to the pouch (0–0.45 s), press (to 0.65), hold, then back to the table (0.8–1.4)
    const over = new Vector3(0, 1.03, 0.3 + 0.17 * 0.65 + 0.012 + 0.2);
    const down = new Vector3(0, 1.03, 0.3 + 0.17 * 0.65 + 0.012 + 0.012);
    const ease = (k: number) => k * k * (3 - 2 * k);
    let pos: Vector3;
    let tilt: number;
    if (a < 0.45) {
      const k = ease(a / 0.45);
      pos = this.stampHome.clone().lerp(over, k);
      tilt = k;
    } else if (a < 0.65) {
      pos = over.clone().lerp(down, ease((a - 0.45) / 0.2));
      tilt = 1;
    } else if (a < 0.8) {
      pos = down;
      tilt = 1;
      if (!this.decal.visible) {
        this.decal.visible = true; // the print is made
        this.snd('knock');
        this.puff.start();
      }
    } else {
      const k = ease(Math.min(1, (a - 0.8) / 0.6));
      pos = down.clone().lerp(this.stampHome, k);
      tilt = 1 - k;
    }
    this.stamp.position.copy(pos);
    this.stamp.rotation.x = tilt * (Math.PI / 2);
    if (a >= 1.4) {
      this.stampAge = -1;
      this.stamp.position.copy(this.stampHome);
      this.stamp.rotation.x = 0;
      this.finish();
      this.drawSign();
    }
  }

  protected resetStation(): void {
    this.filled = 0;
    this.note = '';
    this.stampAge = -1;
    for (const p of this.pinches) {
      p.used = false;
      p.holder.visible = true;
      p.holder.position.copy(p.home);
    }
    this.mouth.visible = true;
    this.tied.visible = false;
    this.heap.visible = false;
    this.decal.visible = false;
    this.stamp.position.copy(this.stampHome);
    this.stamp.rotation.x = 0;
    this.puff.reset();
    this.drawSign();
  }
}

// ── the trail: a scene's own props plus its stations ────────────────────────

/**
 * A scene's first activity (it is built around a table, or a stand, in front of the player) plus the stations further along
 * the path: done when all of them are. The entrance stays clear for the statue, the sign and the gateway: the first
 * activity is moved to its own spot beside the path, with a sign like every other station, and faces the path.
 */
export class TrailProps implements PropSet {
  readonly group = new Group();
  readonly gateway: { group: Object3D } | undefined;
  /** Where the first activity stands: its frame (the table's centre is the origin, the player stands on +Z). */
  private readonly frame = new Group();
  private readonly firstTitle: string;

  constructor(
    readonly base: PropSet,
    private readonly stations: PropSet[],
    accent: string,
    first: { title: string; sub: string },
  ) {
    this.firstTitle = first.title;
    this.gateway = (base as unknown as { gateway?: { group: Object3D } }).gateway;
    this.group.userData.split = true;
    this.frame.userData.split = true;
    base.group.userData.split = true;
    // the base was built in front of the player, with the table at (TABLE.x, TABLE.z): carry that spot to the station
    base.group.position.set(-TABLE.x, 0, -TABLE.z);
    this.frame.position.set(SIDE_STATIONS.first.x, 0, SIDE_STATIONS.first.z);
    this.frame.rotation.y = facingPath(SIDE_STATIONS.first.x);
    this.frame.add(base.group);
    const sign = buildStationSign(first.title, first.sub, accent);
    sign.position.set(1.5, 0, 1.6);
    sign.rotation.y = -0.2;
    this.frame.add(sign);
    if (this.gateway) this.group.add(this.gateway.group); // the gateway stays at the entrance
    this.group.add(this.frame);
    this.group.add(buildTrail(PATH, accent));
    for (const s of stations) this.group.add(s.group);
  }

  get items(): Interactable[] {
    return [...this.base.items, ...this.stations.flatMap((s) => s.items)];
  }

  /** In front of the first activity, then of each station along the path. */
  standSpots(): StandSpot[] {
    const first = SIDE_STATIONS.first;
    return [standBefore(first, this.frame.rotation.y, 1.4, this.firstTitle), ...this.stations.flatMap((s) => s.standSpots?.() ?? [])];
  }

  get completed(): boolean {
    return this.base.completed && this.stations.every((s) => s.completed);
  }

  /** What the first activity floats as a caption (the magnifier's reading, the scent wheel's family), in scene metres. */
  callout(): { text: string; at: Vector3 } | null {
    const c = (this.base as unknown as { callout?: () => { text: string; at: Vector3 } | null }).callout?.();
    if (!c) return null;
    this.base.group.updateMatrix();
    this.frame.updateMatrix();
    return { text: c.text, at: c.at.clone().applyMatrix4(this.base.group.matrix).applyMatrix4(this.frame.matrix) };
  }

  update(t: number, cues: Cues, time: number, motion: number): void {
    this.base.update(t, cues, time, motion);
    for (const s of this.stations) s.update(t, cues, time, motion);
  }

  reset(): void {
    this.base.reset();
    for (const s of this.stations) s.reset();
  }

  dispose(): void {
    this.base.dispose();
    for (const s of this.stations) s.dispose();
  }
}

/** Gives a scene its stations along the trail (Hearing and Taste build their own). */
export function withTrail(id: string, base: PropSet, ctx: SceneCtx): PropSet {
  switch (id) {
    case 'skats':
      return new TrailProps(base, [new BugHotel(ctx, SIDE_STATIONS.second), new SpotAnimals(ctx, SIDE_STATIONS.third)], '#d8a22c', { title: 'Detective table', sub: 'Look closely' });
    case 'deguntins':
      return new TrailProps(base, [new MatchStation(ctx, SIDE_STATIONS.second, SNIFF_LOGS), new RubStation(ctx, SIDE_STATIONS.third), new SachetStation(ctx, SIDE_STATIONS.fourth)], '#a67bc9', { title: 'Scent wheel', sub: 'Spin it and breathe in' });
    case 'plaukstina':
      return new TrailProps(base, [new MatchStation(ctx, SIDE_STATIONS.second, MYSTERY_BOX), new ShelterStation(ctx, SIDE_STATIONS.third)], '#c98f5a', { title: 'Touch panel', sub: 'Open the hatches and feel' });
    default:
      return base;
  }
}
