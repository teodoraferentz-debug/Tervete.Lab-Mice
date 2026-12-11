import {
  AdditiveBlending,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
} from 'three';
import { easeInOut } from '../../util';
import { canvasTexture } from '../procedural';
import type { Interactable } from '../interaction';
import { glowSprite } from '../propKit';
import type { Cues, SceneCtx, SoundKind } from '../types';
import { BaseProps } from './base';
import { Gateway } from './dressing';
import {
  buildBellTower,
  buildBoard,
  buildCarvedPost,
  buildDrum,
  buildGiant,
  buildStationSign,
  buildTrail,
  buildXylophone,
  RAINBOW,
  type AnimalKind,
} from './hearingKit';
import { bakeStatic } from '../bake';
import { facingPath, PATH, standBefore, STATIONS, type StandSpot } from '../trails';

const TEAL = '#4fa3b5';
/** The carved animals are built at 1.5× (see hearingKit); they return to it after a call. */
const FIGURE_SCALE = 1.5;

type Family = 'drums' | 'xylophone' | 'bells';
const FAMILY_COLOR: Record<Family, string> = { drums: '#e07a5f', xylophone: '#e2aa18', bells: '#9ad7e6' };

/** Where the giant stands (on the far bank of the river) and where a note flying to him lands. */
const GIANT_AT = new Vector3(STATIONS.giant.x, 0, STATIONS.giant.z);
const GIANT_SCALE = 2.4;
const GIANT_CHEST = new Vector3(GIANT_AT.x, 1.53 * GIANT_SCALE, GIANT_AT.z + 0.55 * GIANT_SCALE);

/** The animal posts line the path in pairs, turned toward the listening spot on the path between them. */
const LISTEN = STATIONS.animals;
const AVENUE: Array<[number, number]> = [
  [LISTEN.x - 2.5, LISTEN.z + 1.3],
  [LISTEN.x + 2.5, LISTEN.z + 1.3],
  [LISTEN.x - 2.5, LISTEN.z - 1.3],
  [LISTEN.x + 2.5, LISTEN.z - 1.3],
];
const arcSpot = (i: number): [number, number] => AVENUE[i]!;

interface AnimalSpec {
  kind: AnimalKind;
  name: string;
  english: string;
  sound: SoundKind;
  at: [number, number];
  label: string;
  color: string;
  /** How long its call lasts (seconds), for the figure's animation. */
  length: number;
}

/** Four animals of the Latvian forest, carved on posts. The labels say what each one's call is for. */
export const ANIMALS: readonly AnimalSpec[] = [
  { kind: 'wolf', name: 'Vilks', english: 'Wolf', sound: 'howl', at: arcSpot(0), label: 'Vilks, the wolf: howls to call its pack', color: '#9aa7b5', length: 2.6 },
  { kind: 'lynx', name: 'Lūsis', english: 'Lynx', sound: 'yowl', at: arcSpot(1), label: 'Lūsis, the lynx: a rare, soft yowl', color: '#d9a85f', length: 1.8 },
  { kind: 'bear', name: 'Lācis', english: 'Bear', sound: 'growl', at: arcSpot(2), label: 'Lācis, the bear: a deep growl', color: '#a67c58', length: 1.3 },
  { kind: 'deer', name: 'Stirna', english: 'Roe deer', sound: 'bark', at: arcSpot(3), label: 'Stirna, the roe deer: barks to warn the others', color: '#c98b4a', length: 1.0 },
];

interface Ripple {
  mesh: Mesh;
  age: number;
  life: number;
  grow: number;
}

/** A note of music flying from an instrument to the giant. When it lands, he gets a little more awake. */
interface Note {
  sprite: Sprite;
  age: number;
  life: number;
  from: Vector3;
  gain: number;
  arc: number;
  active: boolean;
  seed: number;
}

function noteTexture() {
  return canvasTexture(96, 96, (ctx, w) => {
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(w * 0.82)}px Georgia, serif`;
    ctx.fillText('♪', w / 2, w / 2 + 4);
  });
}

/**
 * Sprīdītis & Lutausis · Old Pine Park: a music clearing. Drums, a rainbow xylophone and a tower of bells stand
 * around you; every sound you make flies to a wooden giant who wakes up and dances to it. Behind the gateway four
 * carved animals each tell you their sound. The scene is done when the giant has danced and you have met all four.
 */
export class AustinaProps extends BaseProps {
  private readonly gateway: Gateway;
  private readonly giant = buildGiant();
  private readonly drums: Array<{ skin: Mesh; baseY: number; hit: number }> = [];
  private readonly bars: Array<{ mesh: Mesh; base: number; hit: number }> = [];
  private readonly bells: Array<{ pivot: Group; swing: number; age: number }> = [];
  private readonly posts: Array<{ spec: AnimalSpec; figure: Group; head: Group; ears: Mesh[]; call: number; item: Interactable }> = [];
  private readonly hintable: Array<{ item: Interactable; family: Family }> = [];
  private readonly beacons: Array<{ sprite: Sprite; family: Family | 'animals' }> = [];
  private readonly ripples: Ripple[] = [];
  private readonly notes: Note[] = [];
  private readonly aura: Mesh[] = [];
  private readonly ringLevel = [0, 0, 0];
  private readonly used = new Set<Family>();
  private readonly heard = new Set<string>();
  private readonly noteTex = noteTexture();
  private lastFamily: Family | null = null;
  private anyPlay = false;
  /** How awake the giant is (0 asleep → 1 dancing flat out), and how smoothly it is shown. */
  private energy = 0;
  private dance = 0;
  private danced = false;
  private pop = 0;
  private grumble = 0;

  constructor(ctx: SceneCtx) {
    super(ctx);
    this.gateway = new Gateway(ctx, 'VECO PRIEŽU PARKS', 'Sprīdītis & Lutausis · Hearing', TEAL, -0.95);
    this.addGateway(this.gateway);

    this.buildTrailAndSigns();
    this.buildGiantSpot();
    this.buildInstruments();
    this.buildAnimals();

    // rings of layered sound (revealed at the moment): drums, xylophone and bells each add their own
    (['drums', 'xylophone', 'bells'] as const).forEach((family, i) => {
      const ringMesh = new Mesh(new TorusGeometry((0.62 + i * 0.22) * 4.4, 0.06, 8, 64), new MeshBasicMaterial({ color: FAMILY_COLOR[family], transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false }));
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.position.set(GIANT_AT.x, 3.2 * GIANT_SCALE + 0.6 + i * 1.0, GIANT_AT.z);
      this.aura.push(ringMesh);
      this.group.add(ringMesh);
    });
    for (let i = 0; i < 8; i++) {
      const r = new Mesh(new RingGeometry(0.9, 1, 40), new MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }));
      r.visible = false;
      this.ripples.push({ mesh: r, age: 0, life: 0, grow: 0 });
      this.group.add(r);
    }
    for (let i = 0; i < 14; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: this.noteTex, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
      sprite.scale.setScalar(0.22);
      sprite.visible = false;
      this.group.add(sprite);
      this.notes.push({ sprite, age: 0, life: 1, from: new Vector3(), gain: 0, arc: 0.5, active: false, seed: i * 1.7 });
    }
  }

  // ── building ───────────────────────────────────────────────────────────────

  /** A group standing at a station, turned to face the player's start spot. */
  private station(x: number, z: number, delay: number): Group {
    const g = new Group();
    g.position.set(x, 0, z);
    g.rotation.y = facingPath(x);
    g.userData.split = true; // a set of separate things (the layout test measures each one on its own)
    this.group.add(g);
    this.appear(g, delay);
    return g;
  }

  /** A glowing marker above a station that fades once you have been there, so you know where to turn next. */
  private beacon(x: number, y: number, z: number, color: string, family: Family | 'animals'): void {
    const sprite = glowSprite(this.ctx.glow, color, 0.9, 0);
    sprite.position.set(x, y, z);
    this.group.add(sprite);
    this.beacons.push({ sprite, family });
  }

  private buildTrailAndSigns(): void {
    this.group.add(buildTrail(PATH, TEAL));
    const music = buildBoard(['Help Sprīdītis', 'play music to', 'make the giant', 'dance'], 'music', TEAL);
    music.position.set(-1.4, 0, -0.9);
    music.rotation.y = 0.4;
    this.group.add(music);
    const bank = buildStationSign('The giant', 'He sleeps across the river', TEAL);
    bank.position.set(1.8, 0, STATIONS.bank.z + 0.6);
    bank.rotation.y = facingPath(1.8);
    this.group.add(bank);
  }

  private buildGiantSpot(): void {
    const giant = this.giant;
    giant.group.position.copy(GIANT_AT);
    giant.group.scale.setScalar(GIANT_SCALE);
    this.group.add(giant.group);
    this.add({
      id: 'giant',
      object: giant.hit,
      kind: 'press',
      label: 'The giant: play him some music',
      accent: TEAL,
      onPress: () => {
        this.grumble = 0.0001;
        this.ctx.sound('thump', 0, this.group.localToWorld(GIANT_AT.clone().add(new Vector3(0, 1.5, 0))));
      },
    });
  }

  private buildInstruments(): void {
    // rainbow xylophone: behind you on the left
    const xs = STATIONS.xylophone;
    const xg = this.station(xs.x, xs.z, 0.2);
    const xylo = buildXylophone(0.78);
    xg.add(xylo.group);
    xylo.bars.forEach((bar, i) => {
      this.bars.push({ mesh: bar, base: xylo.baseY, hit: 0 });
      const item = this.add({ id: `bar-${i}`, object: bar, kind: 'press', label: 'Rainbow xylophone: play me', accent: RAINBOW[i]!, onPress: () => this.strike('xylophone', 'note', i, bar, RAINBOW[i]!) });
      if (i === 4) this.hintable.push({ item, family: 'xylophone' });
    });
    const xsign = buildStationSign('Rainbow xylophone', 'Play the bars', TEAL);
    xsign.position.set(-1.0, 0, 0.8);
    xsign.rotation.y = 0.25;
    xg.add(xsign);
    this.beacon(xs.x, 2.5, xs.z, RAINBOW[2]!, 'xylophone');

    // three drums, biggest at the back: ahead on the left
    const ds = STATIONS.drums;
    const dg = this.station(ds.x, ds.z, 0.7);
    ([
      { r: 0.27, h: 0.32, top: 0.8, x: 0, z: -0.45, tint: '#b8895d' },
      { r: 0.21, h: 0.26, top: 0.78, x: -0.8, z: -0.05, tint: '#c49766' },
      { r: 0.16, h: 0.22, top: 0.76, x: 0.8, z: -0.05, tint: '#cfa270' },
    ] as const).forEach((d, i) => {
      const drum = buildDrum(d.r, d.h, d.top, d.tint);
      drum.group.position.set(d.x, 0, d.z);
      dg.add(drum.group);
      this.drums.push({ skin: drum.skin, baseY: drum.skinY, hit: 0 });
      const item = this.add({ id: `drum-${i}`, object: drum.skin, kind: 'press', label: 'Drum: hit me', accent: FAMILY_COLOR.drums, onPress: () => this.strike('drums', 'drum', i, drum.skin, FAMILY_COLOR.drums) });
      if (i === 0) this.hintable.push({ item, family: 'drums' });
    });
    const dsign = buildStationSign('Drums', 'Hit them', TEAL);
    dsign.position.set(1.2, 0, 0.9);
    dsign.rotation.y = -0.2;
    dg.add(dsign);
    this.beacon(ds.x, 2.5, ds.z, FAMILY_COLOR.drums, 'drums');

    // a tower of seven tubular bells: ahead on the right
    const bs = STATIONS.bells;
    const bg = this.station(bs.x, bs.z, 1.2);
    const tower = buildBellTower();
    bg.add(tower.group);
    for (const p of tower.pivots) p.userData.dynamic = true; // the bells swing
    tower.bells.forEach((bell, i) => {
      this.bells.push({ pivot: tower.pivots[i]!, swing: 0, age: 0 });
      const item = this.add({ id: `bell-${i}`, object: bell, kind: 'press', label: 'Tubular bell: ring me', accent: FAMILY_COLOR.bells, onPress: () => this.strike('bells', 'tubebell', i, bell, FAMILY_COLOR.bells) });
      if (i === 3) this.hintable.push({ item, family: 'bells' });
    });
    const bsign = buildStationSign('Bells of the forest', 'Ring them', TEAL);
    bsign.position.set(-0.9, 0, 0.9);
    bsign.rotation.y = 0.2;
    bg.add(bsign);
    this.beacon(bs.x, 2.9, bs.z, FAMILY_COLOR.bells, 'bells');
    for (const g of [xg, dg, bg]) this.bakeStation(g);
  }

  /** Merges a station's still parts (what is struck, and the swinging bells, stay whole). */
  private bakeStation(g: Group): void {
    const items = this.items.map((i) => i.object).filter((o) => {
      for (let n: import('three').Object3D | null = o; n; n = n.parent) if (n === g) return true;
      return false;
    });
    bakeStatic(g, items);
  }

  private buildAnimals(): void {
    ANIMALS.forEach((spec, i) => {
      const post = buildCarvedPost(spec.kind, spec.name, spec.english, spec.color);
      post.group.position.set(spec.at[0], 0, spec.at[1]);
      post.group.rotation.y = Math.atan2(LISTEN.x - spec.at[0], LISTEN.z - spec.at[1]);
      bakeStatic(post.group, [post.figure]);
      this.group.add(post.group);
      this.appear(post.group, 1.7 + i * 0.3);
      const item = this.add({
        id: `animal-${spec.kind}`,
        object: post.group,
        kind: 'press',
        label: spec.label,
        accent: spec.color,
        onPress: () => this.callAnimal(i),
      });
      this.posts.push({ spec, figure: post.figure, head: post.head, ears: post.ears, call: 0, item });
    });
    const sign = buildBoard(["Let's get to know", "Latvia's animals", 'through sound'], 'ears', '#a67c58');
    sign.position.set(LISTEN.x + 1.6, 0, LISTEN.z + 3.2);
    sign.rotation.y = facingPath(1.6);
    this.group.add(sign);
    this.appear(sign, 1.7);
    this.beacon(LISTEN.x, 3.2, LISTEN.z, '#d9a85f', 'animals');
  }

  // ── playing ────────────────────────────────────────────────────────────────

  private strike(family: Family, sound: SoundKind, index: number, target: Mesh, color: string): void {
    const at = target.getWorldPosition(new Vector3());
    this.ctx.sound(sound, index, at); // heard from the instrument itself
    this.anyPlay = true;
    this.used.add(family);
    if (family === 'drums') this.drums[index]!.hit = 0.0001;
    else if (family === 'xylophone') this.bars[index]!.hit = 0.0001;
    else {
      const b = this.bells[index]!;
      b.swing = 0.3;
      b.age = 0;
    }
    this.ripple(at.clone().add(new Vector3(0, 0.05, 0)), family === 'drums' ? 0.5 : 0.35, color);
    // a note flies to the giant; hitting a different kind of instrument than last time counts for more
    const note = this.notes.find((n) => !n.active) ?? this.notes[0]!;
    note.active = true;
    note.age = 0;
    note.from.copy(this.group.worldToLocal(at));
    const dist = note.from.distanceTo(GIANT_CHEST);
    note.life = 0.8 + dist * 0.07;
    note.arc = 0.5 + dist * 0.08;
    note.gain = this.lastFamily !== family ? 0.15 : 0.1;
    (note.sprite.material as SpriteMaterial).color.set(color);
    note.sprite.visible = true;
    this.lastFamily = family;
  }

  private callAnimal(i: number): void {
    const p = this.posts[i]!;
    p.call = 0.0001;
    this.heard.add(p.spec.kind);
    const at = p.figure.getWorldPosition(new Vector3());
    this.ctx.sound(p.spec.sound, 0, at.clone().add(new Vector3(0, 0.3, 0)));
    this.ripple(at.add(new Vector3(0, 0.2, 0)), 0.6, p.spec.color);
    p.item.hint = false;
  }

  /** A ring of light spreading from a point (faces the player). */
  private ripple(at: Vector3, size: number, color: string): void {
    const r = this.ripples.find((x) => x.life === 0) ?? this.ripples[0]!;
    r.mesh.position.copy(this.group.worldToLocal(at.clone()));
    r.mesh.rotation.set(0, 0, 0);
    r.mesh.scale.setScalar(0.05);
    (r.mesh.material as MeshBasicMaterial).color.set(color);
    r.mesh.visible = true;
    r.age = 0;
    r.life = 1.2;
    r.grow = size;
  }

  // ── per frame ──────────────────────────────────────────────────────────────

  protected tick(t: number, cues: Cues, time: number, motion: number): void {
    this.gateway.update(time, motion);
    const dt = 1 / 60;
    const activity = cues.activity ?? Infinity;

    // instruments bounce when they are struck
    for (const d of this.drums) {
      if (d.hit <= 0) continue;
      d.hit += dt;
      const k = Math.sin(Math.min(1, d.hit / 0.16) * Math.PI);
      d.skin.position.y = d.baseY - k * 0.012;
      d.skin.scale.y = 1 + k * 0.5;
      if (d.hit > 0.3) {
        d.hit = 0;
        d.skin.position.y = d.baseY;
        d.skin.scale.y = 1;
      }
    }
    for (const b of this.bars) {
      if (b.hit <= 0) continue;
      b.hit += dt;
      b.mesh.position.y = b.base - Math.sin(Math.min(1, b.hit / 0.18) * Math.PI) * 0.007;
      if (b.hit > 0.4) {
        b.hit = 0;
        b.mesh.position.y = b.base;
      }
    }
    for (const b of this.bells) {
      if (b.swing <= 0.002) {
        b.pivot.rotation.x = 0;
        continue;
      }
      b.age += dt;
      b.swing *= Math.exp(-dt * 1.3);
      b.pivot.rotation.x = Math.sin(b.age * 7.5) * b.swing * motion;
    }
    for (const r of this.ripples) {
      if (r.life === 0) continue;
      r.age += dt;
      const k = r.age / r.life;
      if (k >= 1) {
        r.life = 0;
        r.mesh.visible = false;
        continue;
      }
      r.mesh.scale.setScalar(0.05 + k * r.grow);
      (r.mesh.material as MeshBasicMaterial).opacity = (1 - k) * 0.8;
    }

    // notes fly to the giant's chest along an arc; each one that lands wakes him a little more
    for (const n of this.notes) {
      if (!n.active) continue;
      n.age += dt;
      const k = Math.min(1, n.age / n.life);
      const e = easeInOut(k);
      n.sprite.position.lerpVectors(n.from, GIANT_CHEST, e);
      n.sprite.position.y += Math.sin(k * Math.PI) * n.arc + Math.sin(time * 6 + n.seed) * 0.03 * motion;
      n.sprite.position.x += Math.sin(k * Math.PI * 2 + n.seed) * 0.08;
      (n.sprite.material as SpriteMaterial).opacity = Math.min(1, k * 8) * (1 - Math.max(0, k - 0.85) / 0.15);
      n.sprite.scale.setScalar(0.22 + Math.sin(k * Math.PI) * 0.16);
      if (k >= 1) {
        n.active = false;
        n.sprite.visible = false;
        this.energy = Math.min(1, this.energy + n.gain);
        this.pop = 0.0001;
        if (this.energy >= 1 && !this.danced) this.celebrate();
      }
    }
    this.energy = Math.max(0, this.energy - dt * 0.03);
    this.animateGiant(time, motion);

    // animals: the figure answers when it calls
    for (const p of this.posts) {
      if (p.call <= 0) continue;
      p.call += dt;
      const k = Math.min(1, p.call / p.spec.length);
      const swell = Math.sin(Math.min(1, k * 1.4) * Math.PI * 0.5) * (1 - Math.max(0, k - 0.8) / 0.2);
      if (p.spec.kind === 'wolf') p.head.rotation.z = swell * 0.75;
      else p.head.rotation.z = Math.sin(p.call * 14) * 0.12 * (1 - k) + swell * 0.18;
      p.figure.scale.setScalar(FIGURE_SCALE * (1 + Math.sin(Math.min(1, p.call / 0.25) * Math.PI) * 0.06 * motion));
      p.ears.forEach((ear, i) => (ear.rotation.z = Math.sin(p.call * 20 + i) * 0.25 * (1 - k)));
      if (p.call >= p.spec.length) {
        p.call = 0;
        p.head.rotation.z = 0;
        p.figure.scale.setScalar(FIGURE_SCALE);
      }
    }

    // hints: each station pulses (and has a beacon over it) until you have played it; the animals call you once you are playing
    for (const h of this.hintable) h.item.hint = !this.used.has(h.family) && t >= activity + 2.5 && this.isShownDeep(h.item.object);
    for (const p of this.posts) if (!this.heard.has(p.spec.kind)) p.item.hint = this.anyPlay && t >= activity + 14 && this.isShown(p.item.object);
    for (const b of this.beacons) {
      const done = b.family === 'animals' ? this.heard.size >= ANIMALS.length : this.used.has(b.family);
      const want = !done && t >= activity + 2 ? 0.5 + Math.sin(time * 2.4) * 0.2 * motion : 0;
      const m = b.sprite.material as SpriteMaterial;
      m.opacity += (want - m.opacity) * 0.08;
      b.sprite.scale.setScalar(0.9 + Math.sin(time * 2.4) * 0.08 * motion);
    }
    // each family of instruments you have used adds its ring of light
    this.aura.forEach((ringMesh, i) => {
      const family = (['drums', 'xylophone', 'bells'] as const)[i]!;
      this.ringLevel[i] = this.ringLevel[i]! + (((this.used.has(family) ? 1 : 0) - this.ringLevel[i]!) * (motion ? 0.05 : 1));
      const e = easeInOut(this.ringLevel[i]!);
      const pulse = 1 + Math.sin(time * 1.6 - i * 0.9) * 0.06 * motion;
      ringMesh.scale.setScalar((0.6 + e * 0.4) * pulse);
      (ringMesh.material as MeshBasicMaterial).opacity = e * (0.55 + Math.sin(time * 2 - i) * 0.15 * motion);
    });
    void cues;
  }

  /** Whether the instrument an item belongs to has popped in (items sit on children of the pop-in groups). */
  private isShownDeep(obj: import('three').Object3D): boolean {
    let o: import('three').Object3D | null = obj;
    while (o) {
      if (this.isShown(o)) return true;
      o = o.parent;
    }
    return false;
  }

  private animateGiant(time: number, motion: number): void {
    const g = this.giant;
    this.dance += (this.energy - this.dance) * (motion ? 0.06 : 1);
    const e = easeInOut(Math.min(1, this.dance));
    const amp = e * motion;
    const beat = time * 5.2;
    const sway = time * 2.6;
    // asleep: a slow breath
    g.group.scale.y = GIANT_SCALE * (1 + Math.sin(time * 1.1) * 0.006 * motion);
    // awake: sway, stomp, twist, arms up
    g.group.rotation.z = Math.sin(sway) * 0.08 * amp;
    g.group.position.y = Math.max(0, Math.sin(beat)) * 0.08 * amp;
    g.body.rotation.y = Math.sin(sway + 1) * 0.3 * amp;
    g.body.rotation.z = Math.sin(sway + 2) * 0.05 * amp;
    g.armL.rotation.z = -(0.08 + (0.95 + Math.sin(beat) * 0.5) * amp);
    g.armR.rotation.z = 0.08 + (0.95 + Math.sin(beat + 1.6) * 0.5) * amp;
    g.armL.rotation.x = Math.sin(sway) * 0.4 * amp;
    g.armR.rotation.x = Math.cos(sway) * 0.4 * amp;
    g.head.rotation.z = Math.sin(sway + 0.5) * 0.14 * amp;
    g.head.rotation.x = Math.sin(beat) * 0.07 * amp;
    // eyes open with the music (the lids slide up and shrink) and glow warmly
    const open = Math.min(1, e * 4);
    for (const lid of g.lids) {
      lid.scale.y = 1 - open * 0.92;
      lid.position.y = 0.05 + open * 0.07;
    }
    for (const glow of g.glows) (glow.material as MeshBasicMaterial).opacity = open * (0.35 + Math.sin(time * 3) * 0.1 * motion);
    // a note lands: a little pop; a poke: he grumbles and shakes
    if (this.pop > 0) {
      this.pop += 1 / 60;
      g.head.scale.setScalar(1 + Math.sin(Math.min(1, this.pop / 0.25) * Math.PI) * 0.06 * motion);
      if (this.pop > 0.3) {
        this.pop = 0;
        g.head.scale.setScalar(1);
      }
    }
    if (this.grumble > 0) {
      this.grumble += 1 / 60;
      g.group.rotation.z += Math.sin(this.grumble * 40) * 0.05 * (1 - Math.min(1, this.grumble / 0.5)) * motion;
      if (this.grumble > 0.5) this.grumble = 0;
    }
  }

  /** The giant has danced to the full: three stamps and a rising run of notes. */
  private celebrate(): void {
    this.danced = true;
    this.ripple(GIANT_AT.clone().add(new Vector3(0, 0.05, 0.4)), 2.6, TEAL);
    const there = this.group.localToWorld(GIANT_AT.clone().add(new Vector3(0, 2, 0)));
    this.ctx.sound('thump', 0, there);
    [0, 2, 4, 6].forEach((n, i) => setTimeout(() => this.ctx.sound('tubebell', n, there), 200 + i * 260));
  }

  /** In front of each instrument, among the carved animals, and on the river bank looking over at the giant. */
  standSpots(): StandSpot[] {
    const at = (s: { x: number; z: number }, dist: number, name: string) => standBefore(s, facingPath(s.x), dist, name);
    return [
      at(STATIONS.xylophone, 1.4, 'Rainbow xylophone'),
      at(STATIONS.drums, 1.4, 'Drums'),
      at(STATIONS.bells, 1.5, 'Bells of the forest'),
      { x: LISTEN.x, z: LISTEN.z, lookX: LISTEN.x, lookZ: LISTEN.z - 6, name: 'The carved animals' },
      { x: STATIONS.bank.x, z: STATIONS.bank.z, lookX: STATIONS.giant.x, lookZ: STATIONS.giant.z, name: 'The river bank' },
    ];
  }

  get completed(): boolean {
    return this.danced && this.heard.size >= ANIMALS.length;
  }

  protected onReset(): void {
    this.energy = 0;
    this.dance = 0;
    this.danced = false;
    this.anyPlay = false;
    this.lastFamily = null;
    this.pop = 0;
    this.grumble = 0;
    this.used.clear();
    this.heard.clear();
    this.ringLevel.fill(0);
    for (const d of this.drums) {
      d.hit = 0;
      d.skin.position.y = d.baseY;
      d.skin.scale.y = 1;
    }
    for (const b of this.bars) {
      b.hit = 0;
      b.mesh.position.y = b.base;
    }
    for (const b of this.bells) {
      b.swing = 0;
      b.pivot.rotation.x = 0;
    }
    for (const p of this.posts) {
      p.call = 0;
      p.head.rotation.z = 0;
      p.figure.scale.setScalar(FIGURE_SCALE);
    }
    for (const n of this.notes) {
      n.active = false;
      n.sprite.visible = false;
    }
    for (const r of this.ripples) {
      r.life = 0;
      r.mesh.visible = false;
    }
    this.aura.forEach((a) => ((a.material as MeshBasicMaterial).opacity = 0));
    for (const b of this.beacons) (b.sprite.material as SpriteMaterial).opacity = 0;
    this.animateGiant(0, 1);
  }
}
