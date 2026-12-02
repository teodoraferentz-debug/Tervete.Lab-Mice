import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Quaternion, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { easeOutCubic, mulberry32 } from '../util';
import type { Interactable } from './interaction';
import { loadMap } from './loaders';
import { ellipsoid, flat, inked } from './toonKit';
import type { SoundKind } from './types';

/**
 * Animals of the Latvian forest in the clearing (storybook style, like the characters): roe deer by the river, a
 * red squirrel on a log, a hedgehog, a hare, and a great spotted woodpecker on a pine trunk, plus a few birds
 * circling overhead. They go about their business (grazing, flicking a tail, tapping) and each reacts when you
 * point at it and press: the deer snort and lift their heads, the squirrel scampers, the hedgehog curls up, the
 * hare thumps and bounds away, the woodpecker taps.
 */

interface Animal {
  group: Object3D;
  item: Interactable;
  update(time: number, dt: number, motion: number): void;
  poke(): void;
}

const ink = (g: BufferGeometry, m: MeshStandardMaterial, t = 0.01) => inked(g, m, t);
const eyes = (parent: Group, x: number, y: number, z: number, r: number): void => {
  const m = new MeshBasicMaterial({ color: '#0d0a08' });
  for (const s of [-1, 1]) {
    const e = new Mesh(new SphereGeometry(r, 8, 6), m);
    e.position.set(s * x, y, z);
    parent.add(e);
  }
};

// ── roe deer ──────────────────────────────────────────────────────────────────

function deer(x: number, z: number, yaw: number, grazing: boolean, label: string, sound: (k: SoundKind) => void): Animal {
  const root = new Group();
  root.position.set(x, 0, z);
  root.rotation.y = yaw;
  const g = new Group();
  g.scale.setScalar(0.95);
  root.add(g);
  const coat = flat('#a9693a');
  const dark = flat('#5d4228');
  const white = flat('#f2ebda');
  const black = flat('#171210');
  const body = ink(ellipsoid(0.19, 0.21, 0.43), coat);
  body.position.y = 0.68;
  g.add(body);
  const rump = new Mesh(ellipsoid(0.1, 0.12, 0.05), white);
  rump.position.set(0, 0.7, -0.42);
  g.add(rump);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = ink(new CylinderGeometry(0.026, 0.017, 0.6, 8), dark, 0.007);
      leg.position.set(sx * 0.1, 0.3, sz * 0.27);
      g.add(leg);
      const hoof = new Mesh(new SphereGeometry(0.02, 6, 4), black);
      hoof.position.set(sx * 0.1, 0.01, sz * 0.27 + 0.01);
      g.add(hoof);
    }
  }
  const neck = new Group();
  neck.position.set(0, 0.8, 0.33);
  const neckMesh = ink(ellipsoid(0.07, 0.075, 0.25), coat, 0.009);
  neckMesh.position.z = 0.17;
  neck.add(neckMesh);
  const head = new Group();
  head.position.z = 0.38;
  const skull = ink(ellipsoid(0.065, 0.07, 0.13), coat, 0.008);
  skull.position.z = 0.07;
  head.add(skull);
  const nose = new Mesh(new SphereGeometry(0.022, 8, 6), black);
  nose.position.set(0, -0.015, 0.2);
  head.add(nose);
  const ears: Object3D[] = [];
  for (const s of [-1, 1]) {
    const ear = ink(new ConeGeometry(0.035, 0.12, 6), coat, 0.007);
    ear.position.set(s * 0.065, 0.08, 0.0);
    ear.rotation.z = -s * 0.7;
    ears.push(ear);
    head.add(ear);
  }
  eyes(head, 0.052, 0.025, 0.07, 0.014);
  neck.add(head);
  g.add(neck);

  let next = 3 + (Math.abs(x + z) % 4);
  let dip = grazing;
  let alertUntil = -1;
  let flick = 0;
  const item: Interactable = { id: `deer-${label}`, object: root, kind: 'press', label, accent: '#e2aa18', onPress: () => animal.poke() };
  const animal: Animal = {
    group: root,
    item,
    poke() {
      alertUntil = lastTime + 3;
      flick = 1;
      sound('snort');
    },
    update(time, dt, motion) {
      lastTime = time;
      if (time > next) {
        next = time + 5 + Math.abs(Math.sin(time * 1.7)) * 7;
        dip = !dip;
      }
      const alert = time < alertUntil;
      const target = alert ? -0.95 : dip ? 0.98 : -0.55;
      neck.rotation.x += (target - neck.rotation.x) * (motion ? 1 - Math.exp(-dt * 2.2) : 1);
      flick = Math.max(0, flick - dt * 1.5);
      const jitter = motion ? Math.sin(time * 9 + x) * 0.05 * (flick + (Math.sin(time * 0.7 + z) > 0.93 ? 1 : 0)) : 0;
      ears.forEach((e, i) => (e.rotation.x = jitter * (i ? 1 : -1)));
      g.position.y = Math.sin(time * 1.5 + x) * 0.002 * motion;
    },
  };
  let lastTime = 0;
  return animal;
}

// ── red squirrel on a log ──────────────────────────────────────────────────────

function squirrel(x: number, z: number, sound: (k: SoundKind) => void): { animal: Animal; log: Group } {
  const log = new Group();
  log.position.set(x, 0, z);
  const bark = new MeshStandardMaterial({ map: loadMap('bark-diff', { srgb: true, repeatX: 3, repeatY: 1 }), color: '#b7a590', roughness: 1 });
  const trunk = new Mesh(new CylinderGeometry(0.11, 0.12, 1.5, 12).rotateZ(Math.PI / 2), bark);
  trunk.position.y = 0.11;
  trunk.castShadow = true;
  log.add(trunk);

  const root = new Group();
  root.position.set(-0.35, 0.2, 0);
  root.rotation.y = 0.5;
  const s = new Group();
  s.scale.setScalar(1.6);
  root.add(s);
  const fur = flat('#b4521e');
  const belly = flat('#efe3c9');
  const body = ink(ellipsoid(0.05, 0.08, 0.06), fur, 0.007);
  body.position.set(0, 0.09, 0);
  body.rotation.x = -0.25;
  s.add(body);
  const chest = new Mesh(ellipsoid(0.034, 0.055, 0.03), belly);
  chest.position.set(0, 0.1, 0.04);
  s.add(chest);
  const head = new Group();
  head.position.set(0, 0.19, 0.035);
  head.add(ink(ellipsoid(0.04, 0.04, 0.045), fur, 0.006));
  const snout = new Mesh(new SphereGeometry(0.012, 6, 4), flat('#1a1210'));
  snout.position.set(0, -0.008, 0.045);
  head.add(snout);
  for (const sx of [-1, 1]) {
    const ear = ink(new ConeGeometry(0.014, 0.05, 5), fur, 0.005);
    ear.position.set(sx * 0.03, 0.042, -0.005);
    head.add(ear);
  }
  eyes(head, 0.022, 0.012, 0.032, 0.007);
  s.add(head);
  const tail = new Group();
  tail.position.set(0, 0.07, -0.05);
  const tailMesh = ink(ellipsoid(0.04, 0.13, 0.05), flat('#9a4418'), 0.006);
  tailMesh.position.set(0, 0.11, -0.04);
  tailMesh.rotation.x = -0.35;
  tail.add(tailMesh);
  s.add(tail);
  log.add(root);

  let run = -1;
  const item: Interactable = { id: 'squirrel', object: root, kind: 'press', label: 'Red squirrel', accent: '#e2aa18', onPress: () => animal.poke() };
  let lastTime = 0;
  const animal: Animal = {
    group: root,
    item,
    poke() {
      run = lastTime;
      sound('squirrel');
    },
    update(time, dt, motion) {
      lastTime = time;
      tail.rotation.z = Math.sin(time * 2.1) * 0.18 * motion;
      tail.rotation.x = Math.sin(time * 1.3) * 0.08 * motion;
      head.rotation.y = Math.sin(time * 0.8) * 0.35 * motion;
      // when poked it scampers along the log to the far end and back
      const k = run < 0 ? -1 : (time - run) / 2.2;
      if (k >= 1) run = -1;
      const along = k < 0 ? 0 : k < 0.45 ? easeOutCubic(k / 0.45) : k < 0.6 ? 1 : 1 - easeOutCubic((k - 0.6) / 0.4);
      root.position.x = -0.35 + along * 0.8;
      root.position.y = 0.2 + (k >= 0 && k < 1 ? Math.abs(Math.sin(k * 22)) * 0.04 : 0);
      void dt;
    },
  };
  return { animal, log };
}

// ── hedgehog ──────────────────────────────────────────────────────────────────

function hedgehog(x: number, z: number, sound: (k: SoundKind) => void): Animal {
  const root = new Group();
  root.position.set(x, 0, z);
  root.rotation.y = 0.9;
  const s = new Group();
  s.scale.setScalar(1.7);
  root.add(s);
  const fur = flat('#6f563a');
  const skin = flat('#dcc09a');
  const body = ink(ellipsoid(0.1, 0.085, 0.15), fur, 0.008);
  body.position.y = 0.09;
  s.add(body);
  // spines: small cones over the back and sides
  const rnd = mulberry32(41);
  const cones: BufferGeometry[] = [];
  for (let i = 0; i < 110; i++) {
    const a = rnd() * Math.PI * 2;
    const e = 0.15 + rnd() * 1.25; // elevation from the horizon, upper half only
    const dir = new Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    if (dir.z > 0.62) continue; // keep the face clear
    const c = new ConeGeometry(0.011, 0.07, 4);
    c.translate(0, 0.035, 0);
    c.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir));
    c.translate(dir.x * 0.1, 0.09 + dir.y * 0.085, dir.z * 0.15);
    cones.push(c);
  }
  const spines = new Mesh(mergeGeometries(cones), flat('#3f3022'));
  spines.castShadow = true;
  s.add(spines);
  const face = new Group();
  face.position.set(0, 0.07, 0.15);
  const snout = ink(new ConeGeometry(0.045, 0.11, 8).rotateX(Math.PI / 2), skin, 0.006);
  snout.position.z = 0.04;
  face.add(snout);
  const nose = new Mesh(new SphereGeometry(0.014, 6, 4), flat('#15100c'));
  nose.position.set(0, 0, 0.1);
  face.add(nose);
  eyes(face, 0.03, 0.025, 0.04, 0.009);
  s.add(face);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const foot = new Mesh(new SphereGeometry(0.025, 6, 4), skin);
    foot.position.set(sx * 0.06, 0.02, sz * 0.08);
    s.add(foot);
  }

  let curled = -1;
  const item: Interactable = { id: 'hedgehog', object: root, kind: 'press', label: 'Hedgehog', accent: '#e2aa18', onPress: () => animal.poke() };
  let lastTime = 0;
  const animal: Animal = {
    group: root,
    item,
    poke() {
      curled = lastTime;
      sound('snuffle');
    },
    update(time, dt, motion) {
      lastTime = time;
      const k = curled < 0 ? 0 : Math.min(1, (time - curled) / 0.35) * (time - curled < 3.2 ? 1 : Math.max(0, 1 - (time - curled - 3.2) / 0.5));
      if (curled >= 0 && time - curled > 3.8) curled = -1;
      s.scale.set(1.7 * (1 - 0.1 * k), 1.7 * (1 + 0.22 * k), 1.7 * (1 - 0.3 * k));
      face.scale.setScalar(Math.max(0.001, 1 - k));
      face.position.z = 0.15 - 0.1 * k;
      // snuffling about when left alone
      s.rotation.y = Math.sin(time * 0.6 + x) * 0.25 * motion * (1 - k);
      face.rotation.x = Math.sin(time * 5) * 0.05 * motion * (1 - k);
      void dt;
    },
  };
  return animal;
}

// ── hare ──────────────────────────────────────────────────────────────────────

function hare(x: number, z: number, sound: (k: SoundKind) => void): Animal {
  const root = new Group();
  root.position.set(x, 0, z);
  root.rotation.y = -2.4;
  const s = new Group();
  s.scale.setScalar(1.5);
  root.add(s);
  const fur = flat('#a68253');
  const belly = flat('#eadfc6');
  const haunch = ink(ellipsoid(0.1, 0.12, 0.15), fur, 0.008);
  haunch.position.set(0, 0.13, -0.05);
  s.add(haunch);
  const chest = ink(ellipsoid(0.07, 0.11, 0.09), fur, 0.007);
  chest.position.set(0, 0.2, 0.09);
  chest.rotation.x = 0.3;
  s.add(chest);
  const tail = new Mesh(new SphereGeometry(0.03, 8, 6), flat('#f4eee0'));
  tail.position.set(0, 0.14, -0.2);
  s.add(tail);
  const head = new Group();
  head.position.set(0, 0.31, 0.16);
  const skull = ink(ellipsoid(0.05, 0.055, 0.085), fur, 0.006);
  skull.position.z = 0.03;
  head.add(skull);
  const nose = new Mesh(new SphereGeometry(0.012, 6, 4), flat('#2b1d17'));
  nose.position.set(0, -0.005, 0.115);
  head.add(nose);
  eyes(head, 0.038, 0.025, 0.045, 0.011);
  const ears: Object3D[] = [];
  for (const sx of [-1, 1]) {
    const ear = ink(ellipsoid(0.02, 0.11, 0.012), fur, 0.005);
    ear.position.set(sx * 0.03, 0.12, -0.01);
    ear.rotation.z = -sx * 0.18;
    ear.rotation.x = -0.15;
    ears.push(ear);
    head.add(ear);
  }
  s.add(head);
  for (const sx of [-1, 1]) {
    const leg = new Mesh(ellipsoid(0.015, 0.1, 0.02), belly);
    leg.position.set(sx * 0.035, 0.1, 0.12);
    s.add(leg);
  }

  let bound = -1;
  const home = new Vector3(x, 0, z);
  const dir = new Vector3(Math.sin(root.rotation.y + Math.PI), 0, Math.cos(root.rotation.y + Math.PI)); // away from where it looks
  const item: Interactable = { id: 'hare', object: root, kind: 'press', label: 'Brown hare', accent: '#e2aa18', onPress: () => animal.poke() };
  let lastTime = 0;
  const animal: Animal = {
    group: root,
    item,
    poke() {
      bound = lastTime;
      sound('thump');
    },
    update(time, dt, motion) {
      lastTime = time;
      ears.forEach((e, i) => (e.rotation.x = -0.15 + Math.sin(time * 1.1 + i * 2) * 0.12 * motion + (Math.sin(time * 0.37) > 0.96 ? 0.5 : 0)));
      head.rotation.y = Math.sin(time * 0.5 + x) * 0.3 * motion;
      // when poked: it bounds a few metres away, waits, and hops back
      const k = bound < 0 ? -1 : (time - bound) / 7;
      if (k >= 1) bound = -1;
      let off = 0;
      let hop = 0;
      if (k >= 0) {
        if (k < 0.2) {
          off = easeOutCubic(k / 0.2);
          hop = Math.abs(Math.sin((k / 0.2) * Math.PI * 3)) * 0.16;
        } else if (k < 0.7) off = 1;
        else {
          off = 1 - easeOutCubic((k - 0.7) / 0.3);
          hop = Math.abs(Math.sin(((k - 0.7) / 0.3) * Math.PI * 3)) * 0.16;
        }
      }
      root.position.set(home.x + dir.x * 3.2 * off, hop, home.z + dir.z * 3.2 * off);
      void dt;
    },
  };
  return animal;
}

// ── woodpecker on a trunk ──────────────────────────────────────────────────────

function woodpecker(x: number, z: number, sound: (k: SoundKind) => void): { animal: Animal; trunk: Mesh } {
  const bark = new MeshStandardMaterial({ map: loadMap('bark-diff', { srgb: true, repeatX: 2, repeatY: 6 }), color: '#a89684', roughness: 1 });
  const trunk = new Mesh(new CylinderGeometry(0.2, 0.26, 8, 14), bark);
  trunk.position.set(x, 4, z);
  trunk.castShadow = true;

  const root = new Group();
  root.position.set(x, 1.95, z + 0.2);
  const b = new Group();
  b.scale.setScalar(1.5);
  root.add(b);
  const black = flat('#1b1b1e');
  const white = flat('#f1ece2');
  const red = flat('#c4261f');
  const body = ink(ellipsoid(0.04, 0.095, 0.035), black, 0.006);
  b.add(body);
  const front = new Mesh(ellipsoid(0.034, 0.08, 0.02), white);
  front.position.set(0, 0, 0.02);
  b.add(front);
  const wing = new Mesh(ellipsoid(0.028, 0.06, 0.01), white);
  wing.position.set(0.03, -0.01, -0.005);
  b.add(wing);
  const tail = ink(new ConeGeometry(0.025, 0.1, 5), black, 0.005);
  tail.position.set(0, -0.14, -0.012);
  tail.rotation.x = Math.PI + 0.25;
  b.add(tail);
  const head = new Group();
  head.position.set(0, 0.105, 0.012);
  head.add(ink(new SphereGeometry(0.035, 12, 9), white, 0.005));
  const cap = new Mesh(new SphereGeometry(0.03, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), black);
  cap.position.set(0, 0.012, -0.004);
  head.add(cap);
  const nape = new Mesh(new SphereGeometry(0.014, 8, 6), red);
  nape.position.set(0, 0.012, -0.03);
  head.add(nape);
  const beak = ink(new ConeGeometry(0.011, 0.07, 6).rotateX(Math.PI / 2), flat('#262322'), 0.004);
  beak.position.set(0, -0.002, 0.07);
  head.add(beak);
  eyes(head, 0.02, 0.01, 0.027, 0.006);
  b.add(head);

  let burstUntil = -1;
  let next = 4;
  const item: Interactable = { id: 'woodpecker', object: root, kind: 'press', label: 'Great spotted woodpecker', accent: '#e2aa18', onPress: () => animal.poke() };
  let lastTime = 0;
  const animal: Animal = {
    group: root,
    item,
    poke() {
      burstUntil = lastTime + 0.9;
      next = lastTime + 9;
      sound('peck');
    },
    update(time, dt, motion) {
      lastTime = time;
      if (time > next) {
        next = time + 8 + Math.abs(Math.sin(time)) * 6;
        burstUntil = time + 0.9;
        sound('peck');
      }
      const pecking = time < burstUntil && motion > 0;
      head.rotation.x = pecking ? Math.max(0, Math.sin(time * 78)) * 0.5 : Math.sin(time * 0.9) * 0.04 * motion;
      b.position.z = pecking ? Math.max(0, Math.sin(time * 78)) * 0.012 : 0;
      b.rotation.z = Math.sin(time * 0.6) * 0.03 * motion;
      void dt;
    },
  };
  return { animal, trunk };
}

// ── birds overhead ────────────────────────────────────────────────────────────

function birds(count: number): { group: Group; update(time: number, motion: number): void } {
  const group = new Group();
  const wing = new MeshBasicMaterial({ color: '#2a2a2c', side: 2, fog: true });
  const flock: Array<{ g: Group; l: Mesh; r: Mesh; radius: number; height: number; speed: number; phase: number }> = [];
  for (let i = 0; i < count; i++) {
    const g = new Group();
    const geo = new ConeGeometry(0.16, 0.9, 3).rotateZ(Math.PI / 2).scale(0.5, 0.02, 1);
    const l = new Mesh(geo, wing);
    const r = new Mesh(geo, wing);
    l.position.x = -0.42;
    r.position.x = 0.42;
    g.add(l, r, new Mesh(new SphereGeometry(0.12, 6, 4), wing));
    group.add(g);
    flock.push({ g, l, r, radius: 16 + i * 4.5, height: 9 + (i % 3) * 2.2, speed: 0.12 + (i % 4) * 0.02, phase: i * 1.9 });
  }
  return {
    group,
    update(time, motion) {
      for (const b of flock) {
        const a = time * b.speed * (motion ? 1 : 0) + b.phase;
        b.g.position.set(Math.cos(a) * b.radius, b.height + Math.sin(a * 3) * 0.6, -6 + Math.sin(a) * b.radius);
        b.g.rotation.y = -a;
        const flap = motion ? Math.sin(time * 7 + b.phase) * 0.7 : 0;
        b.l.rotation.z = flap;
        b.r.rotation.z = -flap;
      }
    },
  };
}

export class Fauna {
  readonly group = new Group();
  readonly items: Interactable[] = [];
  private readonly animals: Animal[] = [];
  private readonly flock = birds(5);

  constructor(sound: (kind: SoundKind) => void) {
    const add = (a: Animal) => {
      this.animals.push(a);
      this.items.push(a.item);
      this.group.add(a.group);
    };
    // by the river
    add(deer(-6.3, -5.2, 2.6, true, 'Roe deer', sound));
    add(deer(-4.6, -6.1, 3.4, false, 'Roe deer', sound));
    // beside the stage
    const sq = squirrel(-3.2, -1.9, sound);
    this.group.add(sq.log);
    this.animals.push(sq.animal);
    this.items.push(sq.animal.item);
    add(hedgehog(-2.8, -0.45, sound));
    add(hare(3.3, -0.9, sound));
    const wp = woodpecker(-3.7, -3.6, sound);
    this.group.add(wp.trunk);
    this.animals.push(wp.animal);
    this.items.push(wp.animal.item);
    this.group.add(wp.animal.group, this.flock.group);
  }

  update(time: number, dt: number, motion: number): void {
    for (const a of this.animals) a.update(time, dt, motion);
    this.flock.update(time, motion);
  }
}

/** Places where animals and their props live, so nothing else grows there. */
export const FAUNA_SPOTS: Array<[number, number, number]> = [
  [-6.3, -5.2, 1.4],
  [-4.6, -6.1, 1.4],
  [-3.2, -1.9, 1.3],
  [-2.8, -0.45, 0.7],
  [3.3, -0.9, 1.4],
  [-3.7, -3.6, 0.8],
];
