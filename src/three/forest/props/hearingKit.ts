import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mulberry32 } from '../../util';
import { canvasTexture, signTexture } from '../procedural';
import { bakeStatic } from '../bake';
import { alignUp, matte, mesh, metal, planks } from '../propKit';

/**
 * The pieces of the Old Pine Park music clearing (all procedural, nothing to license): skin drums on tripods, a
 * rainbow xylophone, a tower of tubular bells, a wooden giant who dances to the music, and four carved animal
 * posts. Everything is built with its origin on the floor, in metres.
 */

export const RAINBOW = ['#e07a5f', '#f2cc8f', '#e2aa18', '#81b29a', '#4fa3b5', '#6c8ebf', '#a67bc9', '#c9739b'];

/** A cylinder strut between two points. */
function strut(a: Vector3, b: Vector3, radius: number, mat: Material): Mesh {
  const len = a.distanceTo(b);
  const m = mesh(new CylinderGeometry(radius, radius, len, 8), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  alignUp(m, b.clone().sub(a));
  return m;
}

// ── drum ──────────────────────────────────────────────────────────────────────

export interface Drum {
  group: Group;
  /** The skin: what you hit, and what bounces. */
  skin: Mesh;
  skinY: number;
}

/** A barrel drum on a wooden tripod, its top at about `top` metres. */
export function buildDrum(r: number, h: number, top: number, tint: string): Drum {
  const g = new Group();
  const wood = planks(tint, 1.4, 1);
  const standH = top - h;
  const shell = mesh(new CylinderGeometry(r, r * 0.88, h, 28), wood, 0, standH + h / 2, 0);
  g.add(shell);
  for (const k of [0.28, 0.72]) g.add(mesh(new TorusGeometry(r * (0.88 + 0.12 * k) , 0.011, 6, 28), matte('#5b3a22', 0.7), 0, standH + h * k, 0).rotateX(Math.PI / 2));
  const skinY = top + 0.012;
  const skin = mesh(new CylinderGeometry(r * 1.03, r * 1.03, 0.024, 28), matte('#efe0bf', 0.95), 0, skinY, 0);
  g.add(skin);
  g.add(mesh(new TorusGeometry(r * 1.03, 0.016, 6, 28), planks('#8a6240', 1, 1), 0, top + 0.01, 0).rotateX(Math.PI / 2));
  const legMat = planks('#a47c55', 0.4, 1);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    g.add(strut(new Vector3(Math.cos(a) * r * 0.55, standH + 0.04, Math.sin(a) * r * 0.55), new Vector3(Math.cos(a) * r * 1.35, 0, Math.sin(a) * r * 1.35), 0.018, legMat));
  }
  return { group: g, skin, skinY };
}

// ── xylophone ─────────────────────────────────────────────────────────────────

export interface Xylophone {
  group: Group;
  bars: Mesh[];
  baseY: number;
}

/** A rainbow xylophone on four legs, about 0.9 m wide with its keys at `top` metres. */
export function buildXylophone(top: number): Xylophone {
  const g = new Group();
  const S = 1.35;
  const inner = new Group();
  inner.scale.setScalar(S);
  const y0 = top / S;
  const rail = planks('#bf9d78', 0.4, 0.3);
  for (const z of [-0.09, 0.09]) inner.add(mesh(new BoxGeometry(0.66, 0.025, 0.028), rail, 0, y0 + 0.0125, z));
  const bars: Mesh[] = [];
  RAINBOW.forEach((tint, i) => {
    const len = 0.34 - i * 0.021;
    const bar = mesh(new RoundedBoxGeometry(0.062, 0.022, len, 2, 0.006), matte(tint, 0.55, { envMapIntensity: 0.8 }), -0.2625 + i * 0.075, y0 + 0.037, 0);
    inner.add(bar);
    bars.push(bar);
  });
  const legMat = planks('#b08a62', 0.3, 1.2);
  for (const x of [-0.29, 0.29]) {
    for (const z of [-0.1, 0.1]) inner.add(strut(new Vector3(x, 0, z * 1.25), new Vector3(x * 0.9, y0, z), 0.014, legMat));
  }
  inner.add(strut(new Vector3(-0.27, y0 * 0.35, 0), new Vector3(0.27, y0 * 0.35, 0), 0.01, legMat));
  g.add(inner);
  return { group: g, bars, baseY: y0 + 0.037 };
}

// ── bell tower ────────────────────────────────────────────────────────────────

export interface BellTower {
  group: Group;
  /** The bell meshes (what you hit) and the pivots that swing. */
  bells: Mesh[];
  pivots: Group[];
}

/** A tall post with seven tubular bells, the biggest at the bottom, each on a little blue bracket. */
export function buildBellTower(): BellTower {
  const g = new Group();
  const post = mesh(new BoxGeometry(0.16, 2.3, 0.16), planks('#b99a76', 0.4, 2), 0, 1.15, 0);
  g.add(post);
  g.add(mesh(new BoxGeometry(0.2, 0.05, 0.2), planks('#a07a55', 0.4, 0.4), 0, 2.32, 0));
  const blue = matte('#4f8fa8', 0.5);
  const steel = new MeshStandardMaterial({ color: '#cfd6da', roughness: 0.28, metalness: 0.9, envMapIntensity: 1.3, side: DoubleSide });
  const bells: Mesh[] = [];
  const pivots: Group[] = [];
  for (let i = 0; i < 7; i++) {
    const y = 0.62 + i * 0.235;
    const r = 0.1 - i * 0.0075;
    g.add(mesh(new BoxGeometry(0.024, 0.024, 0.26), blue, 0, y, 0.2));
    g.add(mesh(new BoxGeometry(0.19, 0.03, 0.03), blue, 0, y, 0.1));
    const pivot = new Group();
    pivot.position.set(0, y - 0.012, 0.31);
    const profile = [new Vector2(0.01, 0), new Vector2(r * 0.34, -0.01), new Vector2(r * 0.6, -0.07), new Vector2(r * 0.88, -0.15), new Vector2(r * 1.02, -0.2), new Vector2(r * 1.16, -0.225), new Vector2(r * 1.1, -0.235), new Vector2(r * 0.84, -0.212), new Vector2(r * 0.52, -0.16), new Vector2(r * 0.24, -0.06), new Vector2(0.008, -0.012)];
    const bell = mesh(new LatheGeometry(profile, 20), steel);
    pivot.add(bell);
    pivot.add(mesh(new SphereGeometry(0.018, 8, 6), metal('#9aa3a8'), 0, -0.2, 0));
    g.add(pivot);
    bells.push(bell);
    pivots.push(pivot);
  }
  return { group: g, bells, pivots };
}

// ── the giant ─────────────────────────────────────────────────────────────────

export interface Giant {
  group: Group;
  /** Rotated and bobbed to dance. */
  body: Group;
  head: Group;
  armL: Group;
  armR: Group;
  lids: Mesh[];
  glows: Mesh[];
  /** Everything you can point at. */
  hit: Mesh;
}

/** A big, kind giant carved from a pine trunk: moss for hair and beard, a round nose, eyes that open with the music. */
export function buildGiant(): Giant {
  const g = new Group();
  const bark = planks('#8a6a49', 0.8, 2);
  const barkDark = planks('#6a4d33', 0.8, 2);
  const moss = matte('#5f7f45', 0.95, { flatShading: true });
  const mossLight = matte('#8aa467', 0.95, { flatShading: true });

  // legs and feet
  for (const sx of [-1, 1]) {
    g.add(mesh(new CylinderGeometry(0.21, 0.25, 0.95, 14), barkDark, sx * 0.3, 0.475, 0));
    g.add(mesh(new RoundedBoxGeometry(0.34, 0.14, 0.52, 3, 0.05), bark, sx * 0.3, 0.07, 0.08));
  }
  // body, pivoting at the hips so the whole torso can sway and twist
  const body = new Group();
  body.position.set(0, 0.95, 0);
  g.add(body);
  body.add(mesh(new CylinderGeometry(0.5, 0.62, 1.15, 18), bark, 0, 0.58, 0));
  const belly = mesh(new SphereGeometry(0.46, 16, 12), bark, 0, 0.42, 0.18);
  belly.scale.set(1, 0.9, 0.8);
  body.add(belly);
  body.add(mesh(new CylinderGeometry(0.63, 0.63, 0.08, 18), planks('#4a3322', 0.5, 0.2), 0, 0.5, 0)); // a belt
  for (const [x, y, z, s] of [[-0.42, 1.14, 0.05, 0.2], [0.4, 1.12, -0.05, 0.22], [0, 0.96, -0.46, 0.26], [-0.2, 0.2, 0.5, 0.15]] as const) {
    const m = mesh(new IcosahedronGeometry(s, 1), x > 0 ? mossLight : moss, x, y, z);
    m.scale.y = 0.7;
    body.add(m);
  }

  // arms hang from the shoulders and swing from there
  const makeArm = (sx: number): Group => {
    const arm = new Group();
    arm.position.set(sx * 0.62, 1.05, 0);
    arm.add(mesh(new CylinderGeometry(0.12, 0.15, 0.72, 12), bark, 0, -0.36, 0));
    arm.add(mesh(new SphereGeometry(0.18, 12, 10), barkDark, 0, -0.78, 0));
    for (const f of [-1, 0, 1]) arm.add(mesh(new CylinderGeometry(0.035, 0.03, 0.12, 6), bark, f * 0.07, -0.93, 0.02));
    body.add(arm);
    return arm;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // head
  const head = new Group();
  head.position.set(0, 1.42, 0.02);
  body.add(head);
  const skull = mesh(new SphereGeometry(0.42, 20, 16), bark, 0, 0, 0);
  skull.scale.set(1, 0.95, 0.95);
  head.add(skull);
  head.add(mesh(new SphereGeometry(0.14, 12, 10), planks('#9b7550', 0.5, 0.5), 0, -0.05, 0.42)); // the round nose
  const brow = mesh(new RoundedBoxGeometry(0.66, 0.1, 0.2, 2, 0.04), barkDark, 0, 0.14, 0.33);
  brow.rotation.x = -0.12;
  head.add(brow);
  for (const sx of [-1, 1]) {
    const ear = mesh(new ConeGeometry(0.09, 0.28, 8), bark, sx * 0.44, 0.0, 0);
    ear.rotation.z = -sx * Math.PI / 2;
    head.add(ear);
  }
  const white = matte('#f4ecd8', 0.5);
  const dark = matte('#1d130c', 0.6);
  const lids: Mesh[] = [];
  const glows: Mesh[] = [];
  for (const sx of [-1, 1]) {
    const eye = mesh(new SphereGeometry(0.085, 12, 10), white, sx * 0.16, 0.05, 0.36);
    head.add(eye);
    head.add(mesh(new SphereGeometry(0.04, 8, 6), dark, sx * 0.16, 0.05, 0.435));
    const glow = new Mesh(new SphereGeometry(0.094, 10, 8), new MeshBasicMaterial({ color: '#ffc861', transparent: true, opacity: 0, fog: false }));
    glow.position.copy(eye.position);
    head.add(glow);
    glows.push(glow);
    // the eyelid: a bark-coloured cap that covers the eye until the music wakes him
    const lid = mesh(new SphereGeometry(0.1, 12, 10), bark, sx * 0.16, 0.05, 0.36);
    head.add(lid);
    lids.push(lid);
  }
  const smile = mesh(new TorusGeometry(0.15, 0.018, 6, 16, Math.PI), dark, 0, -0.16, 0.36);
  smile.rotation.z = Math.PI;
  head.add(smile);
  // moss hair, beard and a few sprouting twigs
  for (const [x, y, z, s] of [[0, 0.4, -0.02, 0.24], [-0.24, 0.34, -0.05, 0.19], [0.25, 0.33, 0, 0.2], [0, 0.3, -0.25, 0.22]] as const) {
    const tuft = mesh(new IcosahedronGeometry(s, 1), x >= 0 ? mossLight : moss, x, y, z);
    tuft.scale.y = 0.75;
    head.add(tuft);
  }
  for (const [x, z, h] of [[-0.18, 0.28, 0.34], [-0.06, 0.36, 0.42], [0.08, 0.37, 0.4], [0.2, 0.3, 0.33], [0, 0.24, 0.46]] as const) {
    const tuft = mesh(new ConeGeometry(0.085, h, 7), moss, x, -0.4 - h * 0.35, z);
    tuft.rotation.x = Math.PI;
    head.add(tuft);
  }
  const rnd = mulberry32(42);
  for (let i = 0; i < 3; i++) {
    const twig = mesh(new CylinderGeometry(0.008, 0.014, 0.28, 5), barkDark, (rnd() - 0.5) * 0.3, 0.58, (rnd() - 0.5) * 0.2);
    twig.rotation.z = (rnd() - 0.5) * 0.8;
    head.add(twig);
    twig.add(mesh(new SphereGeometry(0.035, 6, 5), mossLight, 0, 0.15, 0));
  }

  const hit = new Mesh(new CylinderGeometry(0.9, 0.9, 3.2, 8), new MeshBasicMaterial({ visible: false }));
  hit.position.y = 1.6;
  g.add(hit);
  return { group: g, body, head, armL, armR, lids, glows, hit };
}

// ── carved animals ────────────────────────────────────────────────────────────

export type AnimalKind = 'wolf' | 'lynx' | 'bear' | 'deer';

export interface CarvedPost {
  group: Group;
  /** The carved animal and the part of it that moves while it calls. */
  figure: Group;
  head: Group;
  ears: Mesh[];
}

const ell = (rx: number, ry: number, rz: number, mat: Material, x: number, y: number, z: number): Mesh => {
  const m = mesh(new SphereGeometry(1, 14, 10), mat, x, y, z);
  m.scale.set(rx, ry, rz);
  return m;
};

/** A log with a carved animal on top, and a painted name plate: Vilks, Lūsis, Lācis, Stirna. */
export function buildCarvedPost(kind: AnimalKind, name: string, english: string, accent: string): CarvedPost {
  const g = new Group();
  const barkMat = planks('#6e4f33', 0.5, 1.5);
  const stump = mesh(new CylinderGeometry(0.2, 0.24, 1.0, 14), barkMat, 0, 0.5, 0);
  g.add(stump);
  g.add(mesh(new CylinderGeometry(0.23, 0.23, 0.04, 14), planks('#c9a577', 0.3, 0.3), 0, 1.02, 0));
  const plate = new Mesh(new BoxGeometry(0.36, 0.15, 0.03), [matte('#4a2e1a'), matte('#4a2e1a'), matte('#4a2e1a'), matte('#4a2e1a'), new MeshStandardMaterial({ map: signTexture(name, english, accent, 512, 192), roughness: 0.85 }), matte('#4a2e1a')]);
  plate.position.set(0, 0.62, 0.225);
  plate.rotation.x = -0.07;
  g.add(plate);

  const palette = { wolf: '#8d8f93', lynx: '#c79a5e', bear: '#6b4a32', deer: '#b5763f' }[kind];
  const coat = matte(palette, 0.85, { flatShading: true });
  const shade = matte(kind === 'deer' ? '#f2e6d0' : kind === 'wolf' ? '#cfcfcf' : kind === 'lynx' ? '#efe1c4' : '#4a3222', 0.85, { flatShading: true });
  const ink = matte('#1b120c', 0.7);

  const figure = new Group();
  figure.position.y = 1.04;
  figure.rotation.y = -1.0; // three-quarter view: the head turns toward the player
  figure.scale.setScalar(1.5);
  g.add(figure);
  const big = kind === 'bear' ? 1.15 : kind === 'wolf' ? 1.0 : kind === 'deer' ? 1.0 : 0.85;
  const bodyLen = kind === 'deer' ? 0.28 : kind === 'bear' ? 0.3 : 0.27;
  const legH = kind === 'deer' ? 0.2 : kind === 'bear' ? 0.1 : kind === 'wolf' ? 0.14 : 0.12;
  const bodyY = legH + (kind === 'bear' ? 0.17 : 0.1);
  figure.add(ell(bodyLen * big, (kind === 'bear' ? 0.19 : kind === 'deer' ? 0.1 : 0.13) * big, (kind === 'bear' ? 0.17 : 0.1) * big, coat, 0, bodyY, 0));
  if (kind !== 'bear') figure.add(ell(bodyLen * 0.8 * big, 0.06 * big, 0.085 * big, shade, 0.02, bodyY - 0.06, 0));
  for (const [x, z] of [[-0.19, -0.06], [-0.19, 0.06], [0.19, -0.06], [0.19, 0.06]] as const) {
    figure.add(mesh(new CylinderGeometry(kind === 'bear' ? 0.06 : 0.036, kind === 'bear' ? 0.065 : 0.03, legH + 0.04, 8), coat, x * big, (legH + 0.04) / 2, z * big));
  }
  // the head sits on a raised neck at the front (+X is "forward"), and swings up to call
  const head = new Group();
  const neckUp = kind === 'deer' ? 0.28 : kind === 'wolf' ? 0.16 : 0.1;
  head.position.set(bodyLen * big * 0.85, bodyY + neckUp * 0.7, 0);
  figure.add(head);
  const neck = mesh(new CylinderGeometry(0.05 * big, 0.07 * big, neckUp + 0.1, 8), coat);
  neck.position.set(bodyLen * big * 0.74, bodyY + neckUp * 0.4, 0);
  neck.rotation.z = -0.5;
  figure.add(neck);
  const skullR = (kind === 'bear' ? 0.115 : kind === 'deer' ? 0.07 : 0.085) * big;
  head.add(ell(skullR, skullR * 0.9, skullR * 0.9, coat, 0, 0, 0));
  const snoutLen = kind === 'wolf' ? 0.17 : kind === 'deer' ? 0.16 : kind === 'bear' ? 0.09 : 0.06;
  const snout = mesh(new ConeGeometry(skullR * (kind === 'lynx' ? 0.8 : 0.62), snoutLen, 8), kind === 'deer' ? coat : shade, skullR * 0.9 + snoutLen * 0.35, -skullR * 0.2, 0);
  snout.rotation.z = -Math.PI / 2;
  head.add(snout);
  head.add(mesh(new SphereGeometry(0.014 * big, 6, 5), ink, skullR * 0.9 + snoutLen * 0.78, -skullR * 0.15, 0));
  for (const sz of [-1, 1]) head.add(mesh(new SphereGeometry(0.012 * big, 6, 5), ink, skullR * 0.55, skullR * 0.2, sz * skullR * 0.65));
  const ears: Mesh[] = [];
  for (const sz of [-1, 1]) {
    const round = kind === 'bear';
    const ear = round ? ell(0.04, 0.04, 0.025, coat, -skullR * 0.1, skullR * 0.85, sz * skullR * 0.7) : mesh(new ConeGeometry(kind === 'deer' ? 0.04 : 0.035 * big, kind === 'deer' ? 0.14 : 0.1 * big, 6), coat, -skullR * 0.1, skullR * 1.05, sz * skullR * 0.6);
    if (!round) ear.rotation.x = sz * 0.28;
    head.add(ear);
    ears.push(ear);
    if (kind === 'lynx') {
      const tuft = mesh(new CylinderGeometry(0.004, 0.012, 0.05, 5), ink, -skullR * 0.1, skullR * 1.36, sz * skullR * 0.72);
      head.add(tuft);
    }
  }
  if (kind === 'deer') {
    for (const sz of [-1, 1]) {
      const a = new Vector3(0, skullR * 0.8, sz * skullR * 0.35);
      const b = new Vector3(-0.02, skullR * 0.8 + 0.12, sz * skullR * 0.5);
      head.add(strut(a, b, 0.006, matte('#cdb99a', 0.7)));
      head.add(strut(b.clone().add(new Vector3(0, -0.03, 0)), b.clone().add(new Vector3(0.05, 0.04, sz * 0.015)), 0.005, matte('#cdb99a', 0.7)));
    }
  }
  // tail
  const tail = kind === 'wolf'
    ? mesh(new ConeGeometry(0.05, 0.3, 8), coat, -bodyLen * big - 0.07, bodyY - 0.06, 0)
    : kind === 'deer'
      ? ell(0.03, 0.045, 0.03, shade, -bodyLen * big - 0.01, bodyY + 0.03, 0)
      : kind === 'bear'
        ? ell(0.04, 0.04, 0.04, coat, -bodyLen * big - 0.02, bodyY + 0.02, 0)
        : mesh(new CylinderGeometry(0.03, 0.026, 0.1, 8), coat, -bodyLen * big - 0.03, bodyY, 0);
  if (kind === 'wolf') tail.rotation.z = Math.PI / 2 + 0.7;
  if (kind === 'lynx') tail.rotation.z = Math.PI / 2 + 0.3;
  figure.add(tail);

  return { group: g, figure, head, ears };
}

// ── signs ─────────────────────────────────────────────────────────────────────

/** A painted instruction board on two posts: bold dark lines on pale plywood, with a small pictogram. */
export function buildBoard(lines: readonly string[], icon: 'music' | 'ears', accent: string): Group {
  const g = new Group();
  const W = 0.62;
  const H = 0.8;
  const tex = canvasTexture(512, 660, (ctx, w, h) => {
    const rnd = mulberry32(lines.join('').length * 17);
    ctx.fillStyle = '#e8cfa4';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      ctx.strokeStyle = `rgba(150,105,60,${0.06 + rnd() * 0.1})`;
      ctx.lineWidth = 1 + rnd() * 2;
      const y = rnd() * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 10, w * 0.7, y + (rnd() - 0.5) * 10, w, y + (rnd() - 0.5) * 8);
      ctx.stroke();
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.fillStyle = '#2b1a0e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 52px "Cormorant Garamond", Georgia, serif';
    lines.forEach((line, i) => ctx.fillText(line, w / 2, 96 + i * 62));
    // the pictogram
    const cx = w / 2;
    const cy = h - 170;
    ctx.strokeStyle = '#2b1a0e';
    ctx.fillStyle = '#2b1a0e';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    if (icon === 'music') {
      ctx.beginPath();
      ctx.moveTo(cx - 90, cy - 70);
      ctx.lineTo(cx + 90, cy - 70);
      ctx.stroke();
      [-60, -20, 20, 60].forEach((x, i) => {
        ctx.beginPath();
        ctx.moveTo(cx + x, cy - 70);
        ctx.lineTo(cx + x, cy - 10 + (i % 2) * 28);
        ctx.stroke();
        ctx.fillRect(cx + x - 9, cy - 10 + (i % 2) * 28, 18, 38);
      });
      ctx.beginPath();
      ctx.moveTo(cx - 128, cy + 78);
      ctx.lineTo(cx - 76, cy + 20);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx - 132, cy + 82, 11, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.ellipse(cx, cy, 52, 70, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx + 4, cy + 4, 24, 36, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.arc(cx + 78, cy - 6, 20 + i * 20, -0.9, 0.9);
        ctx.stroke();
      }
    }
  });
  const edge = matte('#6a4a2c');
  const board = new Mesh(new BoxGeometry(W, H, 0.04), [edge, edge, edge, edge, new MeshStandardMaterial({ map: tex, roughness: 0.85 }), edge]);
  board.position.y = 1.18;
  board.castShadow = true;
  g.add(board);
  const post = planks('#b99a76', 0.3, 2);
  for (const sx of [-1, 1]) g.add(mesh(new BoxGeometry(0.07, 1.6, 0.07), post, sx * (W / 2 - 0.02), 0.8, -0.05));
  return g;
}

// ── the trail ─────────────────────────────────────────────────────────────────

/**
 * A path of packed earth along `points` (x, z), `width` metres wide, a hand's width above the floor, with a teal-capped
 * stake every couple of metres to show the way (the colour-coded trails were what testers followed).
 */
export function buildTrail(points: ReadonlyArray<readonly [number, number]>, accent: string, width = 1.1): Group {
  const g = new Group();
  g.userData.trail = true; // a path on the ground, not an obstacle: the layout test treats it separately
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal');
  const n = Math.max(12, Math.round(curve.getLength() * 6));
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const rnd = mulberry32(5);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);
    const nx = -tan.z;
    const nz = tan.x;
    const w = (width / 2) * (0.9 + rnd() * 0.25);
    pos.push(p.x + nx * w, 0.012, p.z + nz * w, p.x - nx * w, 0.012, p.z - nz * w);
    uv.push(0, t * curve.getLength() * 0.8, 1, t * curve.getLength() * 0.8);
    if (i < n) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const earth = canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#9a7b52';
    ctx.fillRect(0, 0, w, h);
    const r = mulberry32(11);
    for (let i = 0; i < 520; i++) {
      ctx.fillStyle = `rgba(${r() > 0.5 ? '60,40,22' : '190,160,115'},${0.08 + r() * 0.18})`;
      ctx.beginPath();
      ctx.arc(r() * w, r() * h, 1 + r() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  earth.wrapS = earth.wrapT = 1000; // RepeatWrapping
  const mat = new MeshStandardMaterial({ map: earth, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const ribbon = new Mesh(geo, mat);
  ribbon.receiveShadow = true;
  g.add(ribbon);
  // way-marking stakes along the edge
  const total = curve.getLength();
  const stakes = Math.floor(total / 2.2);
  const wood = planks('#a47c55', 0.2, 1);
  const cap = new MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.35, roughness: 0.6 });
  for (let i = 0; i < stakes; i++) {
    const t = (i + 0.5) / stakes;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);
    const side = i % 2 ? 1 : -1;
    const sx = p.x - tan.z * side * (width / 2 + 0.18);
    const sz = p.z + tan.x * side * (width / 2 + 0.18);
    g.add(mesh(new CylinderGeometry(0.025, 0.03, 0.5, 6), wood, sx, 0.25, sz));
    g.add(mesh(new SphereGeometry(0.055, 8, 6), cap, sx, 0.53, sz, false));
  }
  bakeStatic(g);
  return g;
}

/** A short post with a painted board: a station's name and what to do there. */
export function buildStationSign(title: string, sub: string, accent: string): Group {
  const g = new Group();
  const edge = matte('#4a2e1a');
  const board = new Mesh(new BoxGeometry(0.7, 0.26, 0.04), [edge, edge, edge, edge, new MeshStandardMaterial({ map: signTexture(title, sub, accent, 640, 240), roughness: 0.85 }), edge]);
  board.position.y = 1.0;
  board.rotation.x = -0.12;
  board.castShadow = true;
  g.add(board);
  const post = planks('#b99a76', 0.2, 2);
  for (const sx of [-0.26, 0.26]) g.add(mesh(new BoxGeometry(0.06, 1.0, 0.06), post, sx, 0.5, -0.04));
  return g;
}
