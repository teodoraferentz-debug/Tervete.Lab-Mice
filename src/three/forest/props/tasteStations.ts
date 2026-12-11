import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Plane,
  Points,
  PointsMaterial,
  SphereGeometry,
  Vector3,
  type Object3D,
  type Ray,
  type Sprite,
} from 'three';
import { CHARACTERS } from '../../../content/characters';
import { TASTE_LINES } from '../../../content/tasteLines';
import { loadCharacter, poseCharacter, type CharacterRig } from '../characters3d';
import type { Interactable } from '../interaction';
import { bakeStatic } from '../bake';
import { canvasTexture } from '../procedural';
import { glowSprite, matte, mesh, planks } from '../propKit';
import { facing, standBefore, type Spot, type StandSpot } from '../trails';
import type { Cues, PropSet, SceneCtx } from '../types';
import { BaseProps } from './base';
import { buildStationSign } from './hearingKit';
import { board, card, liveSign, Puff, say, TrailStation, type Icon } from './trailStations';

/**
 * The Taste trail in the Dwarf Village: five activities at dwarf houses and stalls around the square, with the
 * necklace at the table in the middle as the sixth. Each is done by the visitor: sort foods by taste, bake bread on a
 * stick over the fire, make berry-and-oat balls in the covered kitchen, sort the ranger's mushrooms and fry the good
 * ones, and follow the ranger to three berry bushes. Nothing is tasted in VR; the recipe passport collects a stamp for
 * each, and three stamps finish the trail.
 */

export const PLAZA_CENTER: Spot = { x: 0, z: -1 };

/** Where the stations stand around the square (see DwarfTown: lamp posts are at 7.6 m, the pavilion at (4.6, -5.2)). */
export const TASTE_SPOTS = {
  flavour: { x: -5.8, z: -0.5 },
  fire: { x: -5.2, z: -5.4 },
  kitchen: { x: 4.6, z: -5.2 }, // the pavilion
  mushrooms: { x: 5.8, z: -0.5 },
  tour: [
    { x: -3.7, z: 3.45 },
    { x: 0, z: 4.8 },
    { x: 3.7, z: 3.45 },
  ] as Spot[],
  passport: { x: -2.7, z: -1.6 },
} as const;

const faceCenter = (s: Spot): number => facing(s.x, s.z, PLAZA_CENTER.x, PLAZA_CENTER.z);
const RUKIS = CHARACTERS.find((c) => c.id === 'rukis')!;

/** A dwarf of the village: the Rūķis model at a stall, who greets you with the station's line when you point at them. */
class Dwarf {
  readonly group = new Group();
  private rig: CharacterRig | null = null;
  private react = -10;
  private talkUntil = -1;

  constructor(height: number, private readonly phase: number) {
    void loadCharacter({ ...RUKIS, height }).then((rig) => {
      if (!rig) return;
      this.rig = rig;
      this.group.add(rig.holder);
    });
  }

  poke(now: number, seconds: number): void {
    this.react = now;
    this.talkUntil = now + seconds;
  }

  update(time: number, motion: number): void {
    if (!this.rig) return;
    poseCharacter(this.rig, { time, motion, talking: time < this.talkUntil, react: this.react > -5 ? time - this.react : -1, phase: this.phase });
  }
}

/** A mushroom from simple shapes: a stalk and a cap, or a funnel; `poison` is the red one with white dots. */
type ShroomKind = 'chanterelle' | 'porcini' | 'bolete' | 'amanita';
function shroom(kind: ShroomKind): Group {
  const g = new Group();
  const stalk = matte(kind === 'chanterelle' ? '#f0b64a' : '#ece0c6', 0.9);
  if (kind === 'chanterelle') {
    g.add(mesh(new CylinderGeometry(0.05, 0.025, 0.14, 8), stalk, 0, 0.07, 0));
    g.add(mesh(new CylinderGeometry(0.1, 0.03, 0.07, 10, 1, true), matte('#f5be4e', 0.8), 0, 0.17, 0));
  } else {
    g.add(mesh(new CylinderGeometry(0.035, 0.05, 0.13, 8), stalk, 0, 0.065, 0));
    const cap = mesh(new SphereGeometry(0.1, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2), matte(kind === 'amanita' ? '#cf2f2a' : kind === 'porcini' ? '#8a5a32' : '#b98a5a', 0.7), 0, 0.12, 0);
    g.add(cap);
    if (kind === 'amanita') for (const [x, z] of [[-0.04, 0.02], [0.05, -0.02], [0.0, 0.06], [-0.03, -0.05]] as const) g.add(mesh(new SphereGeometry(0.014, 5, 4), matte('#ffffff', 0.6), x, 0.19, z, false));
  }
  return g;
}

function pose(group: Object3D, x: number, y: number, z: number, ry = 0): void {
  group.position.set(x, y, z);
  group.rotation.y = ry;
}

/** Adds a pointable worker to a station: pressing them plays their line. */
function worker(station: BaseProps & { items: Interactable[] }, ctx: SceneCtx, root: Group, at: Vector3, line: { clip: string; text: string }, id: string, height = 0.85): Dwarf {
  const dwarf = new Dwarf(height, at.x * 3);
  dwarf.group.position.copy(at);
  root.add(dwarf.group);
  const hit = new Mesh(new CylinderGeometry(0.34, 0.34, height, 8), new MeshBasicMaterial({ visible: false }));
  hit.position.set(at.x, at.y + height / 2, at.z);
  root.add(hit);
  station.items.push({
    id,
    object: hit,
    kind: 'press',
    label: 'Say hello to the dwarf',
    accent: '#e8743b',
    onPress: () => {
      const seconds = ctx.speak('rukis', line.text, line.clip);
      dwarf.poke(performance.now() / 1000, seconds);
      ctx.sound('hop');
    },
  });
  return dwarf;
}

// ── 1. the flavour board ────────────────────────────────────────────────────

const COLUMNS = [
  { lv: 'SALDS', en: 'sweet' },
  { lv: 'SKĀBS', en: 'sour' },
  { lv: 'SĀĻS', en: 'salty' },
  { lv: 'UMAMI', en: 'savoury' },
];
const FOODS: Array<{ icon: Icon; label: string; col: number }> = [
  { icon: 'berry', label: 'Blueberry', col: 0 },
  { icon: 'honey', label: 'Honey', col: 0 },
  { icon: 'cranberry', label: 'Cranberry', col: 1 },
  { icon: 'lemon', label: 'Lemon', col: 1 },
  { icon: 'pretzel', label: 'Pretzel', col: 2 },
  { icon: 'pickle', label: 'Pickle', col: 2 },
  { icon: 'mushroom', label: 'Mushroom', col: 3 },
  { icon: 'cheese', label: 'Cheese', col: 3 },
];
const SLOT_Y = [1.35, 0.87];

/** A trail-station board of tastes: put each food in the column where it belongs; turn the board over to see the answers. */
export class FlavourBoard extends TrailStation {
  private readonly pivot = new Group();

  private readonly tiles: Array<{ mesh: Mesh; home: Vector3; col: number; placed: boolean; item: Interactable }> = [];
  private readonly filled = [0, 0, 0, 0];
  private flip = 0;
  private flipGoal = 0;
  private count = 0;
  private readonly dwarf: Dwarf;

  constructor(ctx: SceneCtx, at: Spot) {
    super(ctx, at, '#e8743b', 'Taste board', 'Sweet, sour, salty, savoury', faceCenter(at));
    this.standDistance = 1.9; // clear of the shelf in front of the board
    const content = this.content;
    this.pivot.userData.dynamic = true; // the board turns over
    content.add(this.pivot);
    const front = canvasTexture(1024, 760, (c, w, h) => {
      board(c, w, h, '#e8cfa4');
      COLUMNS.forEach((col, i) => {
        const x = (i + 0.5) * (w / 4);
        c.fillStyle = '#2b1a0e';
        c.textAlign = 'center';
        c.font = '900 56px "Nunito", Arial, sans-serif';
        c.fillText(col.lv, x, 92);
        c.font = '700 34px "Nunito", Arial, sans-serif';
        c.fillText(col.en, x, 140);
        c.strokeStyle = 'rgba(70,40,15,.45)';
        c.lineWidth = 5;
        c.setLineDash([14, 10]);
        for (const y of [0.34, 0.68]) c.strokeRect(x - 100, h * y + 24, 200, 200);
        c.setLineDash([]);
        if (i) {
          c.beginPath();
          c.moveTo(i * (w / 4), 170);
          c.lineTo(i * (w / 4), h - 30);
          c.stroke();
        }
      });
    });
    const back = canvasTexture(1024, 760, (c, w, h) => {
      board(c, w, h, '#d9e8c4');
      c.fillStyle = '#2b1a0e';
      c.textAlign = 'center';
      c.font = '900 60px "Nunito", Arial, sans-serif';
      c.fillText('The answers', w / 2, 90);
      COLUMNS.forEach((col, i) => {
        c.font = '800 42px "Nunito", Arial, sans-serif';
        c.fillText(`${col.lv} · ${col.en}`, w / 2, 190 + i * 140);
        c.font = '600 38px "Nunito", Arial, sans-serif';
        c.fillText(FOODS.filter((f) => f.col === i).map((f) => f.label).join(' and '), w / 2, 238 + i * 140);
      });
    });
    const edge = matte('#6a4a2c');
    const panel = new Mesh(new BoxGeometry(1.9, 1.4, 0.07), [edge, edge, edge, edge, new MeshStandardMaterial({ map: front, roughness: 0.85 }), new MeshStandardMaterial({ map: back, roughness: 0.85 })]);
    panel.position.set(0, 1.35, 0);
    panel.castShadow = true;
    this.pivot.add(panel);
    for (const x of [-0.85, 0.85]) content.add(mesh(new CylinderGeometry(0.05, 0.06, 2.15, 8), planks('#a98764', 0.3, 2), x, 1.07, -0.08));
    // the tray of foods to place
    content.add(mesh(new BoxGeometry(2.1, 0.08, 0.6), planks('#a98764', 0.5, 0.4), 0, 0.5, 1.0));
    for (const x of [-0.95, 0.95]) for (const z of [0.78, 1.22]) content.add(mesh(new BoxGeometry(0.06, 0.5, 0.06), planks('#8a6a45', 0.3, 1), x, 0.25, z));
    FOODS.forEach((f, i) => {
      const tile = card(f.icon, f.label);
      tile.scale.setScalar(0.62);
      const home = new Vector3((i - 3.5) * 0.26, 0.78, 1.02);
      tile.position.copy(home);
      tile.rotation.x = -0.5;
      content.add(tile);
      const rec = { mesh: tile, home, col: f.col, placed: false, item: null as unknown as Interactable };
      rec.item = this.add({
        id: `food-${i}`,
        object: tile,
        kind: 'grab',
        label: f.label,
        accent: '#e8743b',
        enabled: () => !rec.placed,
        onGrab: () => {
          this.touch();
          this.snd('pick');
        },
        onRelease: (world) => this.dropFood(rec, world),
      });
      if (i === 0) this.hintable.push(rec.item);
      this.tiles.push(rec);
    });
    // the knob that turns the board over
    const knob = mesh(new SphereGeometry(0.1, 10, 8), matte('#d8a22c', 0.5), 1.05, 1.35, 0.06);
    content.add(knob);
    this.add({
      id: 'turn-board',
      object: knob,
      kind: 'press',
      label: 'Turn the board over to check',
      accent: '#d8a22c',
      onPress: () => {
        this.flipGoal = this.flipGoal ? 0 : Math.PI;
        this.snd('creak');
      },
    });
    this.dwarf = worker(this, ctx, content, new Vector3(-1.45, 0, 0.3), TASTE_LINES.flavour, 'dwarf-flavour');
    this.bake();
  }

  private dropFood(t: (typeof this.tiles)[number], world: Vector3): boolean {
    const local = this.root.worldToLocal(world.clone());
    if (Math.abs(local.z) > 0.8 || local.y < 0.6 || local.y > 2.2 || this.flipGoal) return this.reject();
    const col = Math.round(local.x / 0.475 + 1.5);
    if (col < 0 || col > 3 || Math.abs(local.x - (col - 1.5) * 0.475) > 0.3) return this.reject();
    if (col !== t.col || this.filled[col]! >= 2) return this.reject();
    const slot = this.filled[col]!++;
    t.placed = true;
    t.mesh.rotation.set(0, 0, 0);
    t.mesh.scale.setScalar(0.62);
    t.mesh.position.set((col - 1.5) * 0.475, SLOT_Y[slot]!, 0.07);
    this.pivot.add(t.mesh);
    this.count++;
    this.snd('chime', col);
    if (this.count === FOODS.length) this.finish();
    return true;
  }

  private reject(): boolean {
    this.snd('drop');
    return false;
  }

  protected run(_t: number, time: number, motion: number): void {
    this.flip += (this.flipGoal - this.flip) * 0.12;
    this.pivot.rotation.y = this.flip;
    this.dwarf.update(time, motion);
  }

  protected resetStation(): void {
    this.count = 0;
    this.filled.fill(0);
    this.flip = 0;
    this.flipGoal = 0;
    for (const t of this.tiles) {
      t.placed = false;
      t.mesh.scale.setScalar(0.62);
      t.mesh.rotation.set(-0.5, 0, 0);
      t.mesh.position.copy(t.home);
      this.content.add(t.mesh);
    }
  }
}

// ── 2. bread on a stick over the fire ───────────────────────────────────────

const LOAVES = 3;
const DOUGH = new Color('#efdcae');
const GOLD = new Color('#d49a40');
const BURNT = new Color('#2a1c14');

/** A fire pit with seats: put dough on a stick, hold it over the flames, and bring it out golden, not black. */
export class FireBread extends TrailStation {
  private readonly sticks: Array<{ holder: Group; dough: Mesh; home: Vector3; heat: number; held: number; item: Interactable }> = [];
  private readonly flames: Sprite[] = [];
  private loaves = 0;
  private readonly counter = liveSign(256, 96, 0.9, 0.34);
  private readonly steam: Puff;
  private readonly dwarf: Dwarf;
  private readonly baked: Mesh[] = [];

  constructor(ctx: SceneCtx, at: Spot) {
    super(ctx, at, '#e8743b', 'Firebread', 'Golden is perfect', faceCenter(at));
    const content = this.content;
    // the pit: a ring of stones, logs, glowing embers and flickering flames
    const stone = matte('#7d7f84', 0.95, { flatShading: true });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const s = mesh(new SphereGeometry(0.17, 7, 5).scale(1, 0.7, 1), stone, Math.cos(a) * 0.62, 0.1, Math.sin(a) * 0.62);
      content.add(s);
    }
    content.add(mesh(new CylinderGeometry(0.55, 0.55, 0.05, 20), matte('#2a1c14', 1), 0, 0.03, 0));
    content.add(mesh(new CylinderGeometry(0.4, 0.4, 0.02, 20), new MeshBasicMaterial({ color: '#c8421a' }), 0, 0.07, 0, false));
    for (const a of [0.2, 1.4, 2.6]) {
      const log = mesh(new CylinderGeometry(0.06, 0.07, 0.8, 7), planks('#5a3a24', 0.3, 1), 0, 0.14, 0);
      log.rotation.set(Math.PI / 2, 0, a);
      content.add(log);
    }
    for (const [size, col, y] of [[0.9, '#ff9a2a', 0.38], [0.65, '#ffd24a', 0.46], [0.42, '#fff2a8', 0.54]] as const) {
      const f = glowSprite(ctx.glow, col, size, 0.85);
      f.position.set(0, y, 0);
      content.add(f);
      this.flames.push(f);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.6;
      content.add(mesh(new CylinderGeometry(0.2, 0.24, 0.4, 10), planks('#8a6a45', 0.5, 1), Math.cos(a) * 1.2, 0.2, Math.sin(a) * 1.2));
    }
    // the sticks on a rack, each with a ball of dough at the tip
    content.add(mesh(new BoxGeometry(1.1, 0.06, 0.3), planks('#a98764', 0.4, 0.3), 1.0, 0.62, 1.1));
    for (const x of [0.55, 1.45]) content.add(mesh(new BoxGeometry(0.06, 0.6, 0.06), planks('#8a6a45', 0.3, 1), x, 0.3, 1.1));
    for (let i = 0; i < LOAVES; i++) {
      const holder = new Group();
      holder.add(mesh(new CylinderGeometry(0.012, 0.014, 1.2, 6), planks('#a67c52', 0.2, 2), 0, 0, 0));
      const dough = new Mesh(new SphereGeometry(0.065, 10, 8).scale(1, 1.4, 1), new MeshStandardMaterial({ color: DOUGH, roughness: 0.9 }));
      dough.position.set(0, 0.62, 0);
      holder.add(dough);
      const home = new Vector3(0.65 + i * 0.28, 0.72, 1.1);
      holder.position.copy(home);
      holder.rotation.z = 0.25;
      content.add(holder);
      const hit = new Mesh(new SphereGeometry(0.3, 8, 6), new MeshBasicMaterial({ visible: false }));
      hit.position.y = 0.2;
      holder.add(hit);
      const rec = { holder, dough, home, heat: 0, held: -10, item: null as unknown as Interactable };
      rec.item = this.add({
        id: `stick-${i}`,
        object: holder,
        kind: 'grab',
        label: 'Bread on a stick: hold it over the fire',
        accent: '#e8743b',
        onGrab: () => {
          this.touch();
          this.snd('pick');
        },
        onHeld: (world) => this.hold(rec, world),
        onRelease: () => this.takeOut(rec),
      });
      if (i === 0) this.hintable.push(rec.item);
      this.sticks.push(rec);
    }
    // the serving board for the finished loaves
    content.add(mesh(new CylinderGeometry(0.34, 0.34, 0.04, 16), planks('#c4a584', 0.4, 0.4), -1.2, 0.5, 1.0));
    content.add(mesh(new CylinderGeometry(0.05, 0.05, 0.5, 6), planks('#8a6a45', 0.3, 1), -1.2, 0.25, 1.0));
    this.counter.mesh.position.set(0, 1.6, -1.3);
    content.add(this.counter.mesh);
    this.drawCounter();
    this.steam = new Puff(ctx.glow, '#ffe2a8');
    this.steam.points.position.set(-1.2, 0.6, 1.0);
    content.add(this.steam.points);
    this.dwarf = worker(this, ctx, content, new Vector3(1.5, 0, -0.5), TASTE_LINES.fire, 'dwarf-fire');
    this.bake();
  }

  private drawCounter(): void {
    this.counter.draw((ctx, w, h) => {
      board(ctx, w, h);
      say(ctx, w, h, this.loaves >= LOAVES ? 'Three golden loaves!' : `Loaves: ${this.loaves} of ${LOAVES}`);
    });
  }

  private hold(s: (typeof this.sticks)[number], world: Vector3): void {
    const c = this.root.localToWorld(new Vector3(0, 0.45, 0));
    s.held = this.now;
    if (world.distanceTo(c) < 0.7) {
      s.heat += 1 / 60 / 4.5; // about four and a half seconds to golden
      if (Math.random() < 0.06) this.snd('rustle');
      const k = s.heat;
      const col = new Color();
      if (k < 0.6) col.copy(DOUGH).lerp(GOLD, k / 0.6);
      else if (k < 1.0) col.copy(GOLD);
      else col.copy(GOLD).lerp(BURNT, Math.min(1, (k - 1.0) / 0.25));
      (s.dough.material as MeshStandardMaterial).color.copy(col);
    }
  }

  private takeOut(s: (typeof this.sticks)[number]): boolean {
    s.held = -10;
    const heat = s.heat;
    if (heat >= 0.55 && heat <= 1.05) {
      this.loaves++;
      this.snd('chime', this.loaves);
      this.steam.start();
      const loaf = mesh(new SphereGeometry(0.1, 10, 8).scale(1.4, 0.7, 1), matte('#d49a40', 0.8), -1.2 + (this.loaves - 2) * 0.16, 0.6, 1.0);
      this.content.add(loaf);
      this.baked.push(loaf);
      this.drawCounter();
      this.refresh(s);
      if (this.loaves >= LOAVES) this.finish();
    } else if (heat > 1.05) {
      this.snd('snort');
      this.refresh(s);
    }
    return false; // the stick goes back to the rack
  }

  private refresh(s: (typeof this.sticks)[number]): void {
    s.heat = 0;
    (s.dough.material as MeshStandardMaterial).color.copy(DOUGH);
  }

  protected run(_t: number, time: number, motion: number): void {
    this.flames.forEach((f, i) => {
      const k = 1 + Math.sin(time * (7 + i * 2.3) + i) * 0.12 * motion + Math.sin(time * 13 + i * 1.7) * 0.06 * motion;
      f.scale.setScalar(([0.9, 0.65, 0.42][i] ?? 0.5) * k);
      f.position.y = [0.38, 0.46, 0.54][i]! + Math.sin(time * 9 + i) * 0.02 * motion;
    });
    this.steam.update(1 / 60, motion);
    this.dwarf.update(time, motion);
  }

  protected resetStation(): void {
    this.loaves = 0;
    for (const s of this.sticks) this.refresh(s);
    for (const b of this.baked) b.removeFromParent();
    this.baked.length = 0;
    this.steam.reset();
    this.drawCounter();
  }
}

// ── 3. the kitchen in the pavilion: berry-and-oat balls ─────────────────────

const INGREDIENTS: Array<{ name: string; color: string }> = [
  { name: 'Dates', color: '#5a3a24' },
  { name: 'Oats', color: '#e3d1a3' },
  { name: 'Blackcurrants', color: '#2a1a3a' },
  { name: 'Nuts', color: '#b8844f' },
];
const BALLS = 6;

/** The covered kitchen: it can rain outside. Add the ingredients, stir, and roll six energy balls. */
export class KitchenBalls extends TrailStation {
  private readonly bowlMix: Mesh;
  private readonly bowl = new Group();
  private readonly stuff: Array<{ holder: Group; home: Vector3; used: boolean; item: Interactable }> = [];
  private readonly lumps: Array<{ mesh: Mesh; rolled: boolean; roll: number; target: Vector3; item: Interactable }> = [];
  private added = 0;
  private stirred = 0;
  private lastAngle: number | null = null;
  private balls = 0;
  private raining = false;
  private readonly rain: Points;
  private readonly plane = new Plane();
  private readonly hitPoint = new Vector3();
  private readonly counter = liveSign(256, 96, 0.9, 0.34);
  private readonly dwarf: Dwarf;

  constructor(ctx: SceneCtx, at: Spot) {
    super(ctx, at, '#c2283a', 'Covered kitchen', 'Energy balls', faceCenter(at));
    this.standDistance = 2.6; // in front of the pavilion, not under its roof
    const content = this.content;
    this.root.userData.tag = 'kitchen';
    this.group.userData.tag = 'kitchen';
    const wood = planks('#b58f66', 0.5, 0.6);
    content.add(mesh(new BoxGeometry(1.5, 0.08, 1.0), wood, 0, 0.85, 0.05));
    for (const x of [-0.68, 0.68]) for (const z of [-0.35, 0.45]) content.add(mesh(new BoxGeometry(0.07, 0.85, 0.07), wood, x, 0.43, z));
    // the bowl, with the mixture inside it
    this.bowl.position.set(0, 0.89, -0.15);
    this.bowl.add(mesh(new CylinderGeometry(0.26, 0.17, 0.2, 18, 1, true), matte('#f0e6d2', 0.6), 0, 0.1, 0));
    this.bowl.add(mesh(new CylinderGeometry(0.17, 0.17, 0.02, 18), matte('#f0e6d2', 0.6), 0, 0.01, 0));
    this.bowlMix = mesh(new CylinderGeometry(0.235, 0.18, 0.02, 18), new MeshStandardMaterial({ color: '#d8b38a', roughness: 0.9 }), 0, 0.01, 0, false);
    this.bowlMix.visible = false;
    this.bowl.add(this.bowlMix);
    content.add(this.bowl);
    const hit = new Mesh(new CylinderGeometry(0.3, 0.3, 0.3, 12), new MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.1;
    this.bowl.add(hit);
    this.add({
      id: 'bowl',
      object: this.bowl,
      kind: 'drag',
      label: 'Bowl: stir it round and round',
      accent: '#c2283a',
      enabled: () => this.added === INGREDIENTS.length && this.stirred < 1,
      onDrag: (ray, phase) => this.stir(ray, phase),
    });
    // the ingredients in little dishes along the front of the table
    INGREDIENTS.forEach((ing, i) => {
      const holder = new Group();
      holder.add(mesh(new CylinderGeometry(0.1, 0.07, 0.06, 12), matte('#e0d2b4', 0.7), 0, 0, 0));
      for (let k = 0; k < 7; k++) holder.add(mesh(new SphereGeometry(0.035, 6, 5), matte(ing.color, 0.7), Math.cos(k * 2.1) * 0.05, 0.05 + (k % 2) * 0.02, Math.sin(k * 2.1) * 0.05, false));
      const home = new Vector3(-0.54 + i * 0.36, 0.92, 0.45);
      holder.position.copy(home);
      content.add(holder);
      const hit2 = new Mesh(new SphereGeometry(0.16, 6, 5), new MeshBasicMaterial({ visible: false }));
      holder.add(hit2);
      const rec = { holder, home, used: false, item: null as unknown as Interactable };
      rec.item = this.add({
        id: `ingredient-${i}`,
        object: holder,
        kind: 'grab',
        label: `${ing.name}: put it in the bowl`,
        accent: ing.color,
        enabled: () => !rec.used,
        onGrab: () => {
          this.touch();
          this.snd('pick');
        },
        onRelease: (world) => this.pour(i, rec, world),
      });
      if (i === 0) this.hintable.push(rec.item);
      this.stuff.push(rec);
    });
    // a plate for the finished balls
    content.add(mesh(new CylinderGeometry(0.22, 0.2, 0.03, 16), matte('#e8dcc4', 0.6), 0.55, 0.9, -0.2));
    this.counter.mesh.position.set(0, 1.45, -0.55);
    content.add(this.counter.mesh);
    this.drawCounter();
    // the rain lever
    const lever = new Group();
    lever.position.set(-1.15, 0, 0.95);
    lever.add(mesh(new CylinderGeometry(0.04, 0.05, 1.0, 8), wood, 0, 0.5, 0));
    const knob = mesh(new SphereGeometry(0.09, 10, 8), matte('#4f7a9a', 0.5), 0, 1.05, 0);
    lever.add(knob);
    content.add(lever);
    this.add({
      id: 'rain-lever',
      object: knob,
      kind: 'press',
      label: 'Lever: make it rain, or stop it',
      accent: '#4f7a9a',
      onPress: () => {
        this.raining = !this.raining;
        this.rain.visible = this.raining;
        this.snd('whoosh');
      },
    });
    // the rain: falling streaks over the whole pavilion (world space, around the station)
    const N = 220;
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(N * 3), 3));
    this.rain = new Points(geo, new PointsMaterial({ size: 0.07, color: '#bcd8ee', transparent: true, opacity: 0.7, depthWrite: false, fog: false }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.rain.position.set(at.x, 0, at.z);
    this.group.add(this.rain);
    this.dwarf = worker(this, ctx, content, new Vector3(0.9, 0, -0.75), TASTE_LINES.kitchen, 'dwarf-kitchen');
    this.bake();
  }

  private drawCounter(): void {
    this.counter.draw((ctx, w, h) => {
      board(ctx, w, h);
      const text = this.balls >= BALLS ? 'Six energy balls!' : this.added < INGREDIENTS.length ? `Ingredients: ${this.added} of ${INGREDIENTS.length}` : this.stirred < 1 ? 'Now stir the bowl' : `Balls: ${this.balls} of ${BALLS}`;
      say(ctx, w, h, text);
    });
  }

  private pour(i: number, rec: (typeof this.stuff)[number], world: Vector3): boolean {
    const bowl = this.bowl.getWorldPosition(new Vector3());
    if (Math.hypot(world.x - bowl.x, world.z - bowl.z) > 0.42 || world.y < bowl.y - 0.1 || world.y > bowl.y + 0.9) {
      this.snd('drop');
      return false;
    }
    rec.used = true;
    rec.holder.visible = false;
    this.added++;
    this.bowlMix.visible = true;
    const mix = new Color();
    let n = 0;
    this.stuff.forEach((s, k) => {
      if (!s.used) return;
      mix.r += new Color(INGREDIENTS[k]!.color).r;
      mix.g += new Color(INGREDIENTS[k]!.color).g;
      mix.b += new Color(INGREDIENTS[k]!.color).b;
      n++;
    });
    (this.bowlMix.material as MeshStandardMaterial).color.setRGB(mix.r / n, mix.g / n, mix.b / n);
    this.snd('basket');
    void i;
    this.drawCounter();
    return true;
  }

  private stir(ray: Ray, phase: 'start' | 'move' | 'end'): void {
    if (phase === 'start') this.lastAngle = null;
    if (phase === 'end') {
      this.lastAngle = null;
      return;
    }
    const c = this.bowl.getWorldPosition(new Vector3());
    this.plane.setFromNormalAndCoplanarPoint(new Vector3(0, 1, 0), c);
    if (!ray.intersectPlane(this.plane, this.hitPoint)) return;
    const a = Math.atan2(this.hitPoint.z - c.z, this.hitPoint.x - c.x);
    if (this.lastAngle !== null) {
      let d = a - this.lastAngle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.stirred = Math.min(1, this.stirred + Math.abs(d) / (Math.PI * 4));
      if (Math.abs(d) > 0.05 && Math.random() < 0.15) this.snd('basket');
      if (this.stirred >= 1) this.startLumps();
    }
    this.lastAngle = a;
  }

  private startLumps(): void {
    if (this.lumps.length) return;
    this.snd('chime', 2);
    for (let i = 0; i < BALLS; i++) {
      const lump = mesh(new SphereGeometry(0.06, 8, 6).scale(1.3, 0.6, 1.3), new MeshStandardMaterial({ color: (this.bowlMix.material as MeshStandardMaterial).color.clone(), roughness: 0.95 }), -0.45 + (i % 3) * 0.12, 0.91, 0.02 + Math.floor(i / 3) * 0.16);
      this.content.add(lump);
      const target = new Vector3(0.55 + Math.cos((i / BALLS) * 6.28) * 0.09, 0.95, -0.2 + Math.sin((i / BALLS) * 6.28) * 0.09);
      const rec = { mesh: lump, rolled: false, roll: 0, target, item: null as unknown as Interactable };
      rec.item = this.add({
        id: `lump-${i}`,
        object: lump,
        kind: 'press',
        label: 'Press to roll it into a ball',
        accent: '#c2283a',
        enabled: () => !rec.rolled,
        onPress: () => {
          rec.rolled = true;
          rec.roll = 0.0001;
          this.snd('pick');
        },
      });
      this.lumps.push(rec);
    }
    this.drawCounter();
  }

  protected run(_t: number, time: number, motion: number): void {
    const dt = 1 / 60;
    for (const l of this.lumps) {
      if (l.roll > 0 && l.roll < 1) {
        l.roll = Math.min(1, l.roll + dt / 0.7);
        const k = l.roll;
        l.mesh.scale.set(1.3 - 0.3 * k, 0.6 + 0.4 * k, 1.3 - 0.3 * k);
        l.mesh.position.lerp(l.target, 0.08);
        l.mesh.rotation.y += 0.3;
        if (l.roll >= 1) {
          l.mesh.position.copy(l.target);
          this.balls++;
          this.snd('chime', this.balls % 5);
          this.drawCounter();
          if (this.balls >= BALLS) this.finish();
        }
      }
    }
    if (this.raining) {
      const pos = this.rain.geometry.getAttribute('position') as BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const seed = i * 12.9898;
        const x = ((Math.sin(seed) * 43758.5453) % 1) * 3.4;
        const z = ((Math.sin(seed * 1.7) * 21345.123) % 1) * 3.4;
        const y = 3.2 - (((time * 4.5 + (Math.abs(Math.sin(seed * 3.1)) * 7)) % 3.2) + 3.2) % 3.2;
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
      if (Math.random() < 0.03) this.snd('rustle');
    }
    this.dwarf.update(time, motion);
  }

  protected resetStation(): void {
    this.added = 0;
    this.stirred = 0;
    this.balls = 0;
    this.lastAngle = null;
    this.raining = false;
    this.rain.visible = false;
    this.bowlMix.visible = false;
    for (const s of this.stuff) {
      s.used = false;
      s.holder.visible = true;
    }
    for (const l of this.lumps) {
      l.mesh.removeFromParent();
      const i = this.items.indexOf(l.item);
      if (i >= 0) this.items.splice(i, 1);
    }
    this.lumps.length = 0;
    this.drawCounter();
  }
}

// ── 4. the mushroom kitchen ─────────────────────────────────────────────────

const BASKET: Array<{ kind: ShroomKind; good: boolean; name: string }> = [
  { kind: 'chanterelle', good: true, name: 'Chanterelle' },
  { kind: 'amanita', good: false, name: 'Fly agaric' },
  { kind: 'porcini', good: true, name: 'Porcini' },
  { kind: 'bolete', good: true, name: 'Birch bolete' },
  { kind: 'amanita', good: false, name: 'Fly agaric' },
  { kind: 'chanterelle', good: true, name: 'Chanterelle' },
];

/** The ranger's basket of mushrooms: good ones go in the pan, the rest in the crate "never eat"; then fry. Never forage alone. */
export class MushroomKitchen extends TrailStation {
  private readonly pieces: Array<{ holder: Group; home: Vector3; good: boolean; placed: boolean; item: Interactable }> = [];
  private readonly pan = new Group();
  private readonly steam: Puff;
  private readonly counter = liveSign(384, 112, 1.5, 0.42);
  private goodIn = 0;
  private badIn = 0;
  private fried = 0;
  private readonly goodTotal = BASKET.filter((b) => b.good).length;
  private readonly badTotal = BASKET.filter((b) => !b.good).length;
  private readonly dwarf: Dwarf;
  private message = 'Sort the basket: good ones in the pan';

  constructor(ctx: SceneCtx, at: Spot) {
    super(ctx, at, '#8a5a32', 'Mushroom kitchen', 'Ranger-approved only', faceCenter(at));
    const content = this.content;
    const wood = planks('#a98764', 0.5, 0.6);
    content.add(mesh(new BoxGeometry(2.0, 0.08, 0.9), wood, 0, 0.85, 0));
    for (const x of [-0.92, 0.92]) for (const z of [-0.35, 0.35]) content.add(mesh(new BoxGeometry(0.07, 0.85, 0.07), wood, x, 0.43, z));
    // the pan on a little stove, and the crate for the ones that stay in the forest
    this.pan.position.set(-0.55, 0.89, 0);
    this.pan.add(mesh(new CylinderGeometry(0.3, 0.26, 0.07, 20, 1, true), matte('#2e2f33', 0.5), 0, 0.04, 0));
    this.pan.add(mesh(new CylinderGeometry(0.26, 0.26, 0.02, 20), matte('#3a3b40', 0.5), 0, 0.01, 0));
    this.pan.add(mesh(new BoxGeometry(0.5, 0.03, 0.05), matte('#2e2f33', 0.5), 0.55, 0.05, 0));
    content.add(this.pan);
    const panHit = new Mesh(new CylinderGeometry(0.34, 0.34, 0.3, 12), new MeshBasicMaterial({ visible: false }));
    panHit.position.y = 0.1;
    this.pan.add(panHit);
    this.add({
      id: 'pan',
      object: this.pan,
      kind: 'press',
      label: 'Frying pan: press to stir the mushrooms',
      accent: '#8a5a32',
      enabled: () => this.goodIn === this.goodTotal && this.fried < 3,
      onPress: () => this.fry(),
    });
    const crate = new Group();
    crate.position.set(0.7, 0.89, 0);
    crate.add(mesh(new BoxGeometry(0.5, 0.2, 0.4), planks('#6a4a2c', 0.4, 0.4), 0, 0.1, 0));
    crate.add(mesh(new BoxGeometry(0.44, 0.02, 0.34), matte('#2a1c14', 1), 0, 0.2, 0));
    const stop = new Mesh(new BoxGeometry(0.26, 0.26, 0.02), new MeshBasicMaterial({ map: canvasTexture(128, 128, (c, w, h) => { c.fillStyle = '#f0dfb8'; c.fillRect(0, 0, w, h); c.strokeStyle = '#b8322a'; c.lineWidth = 14; c.beginPath(); c.arc(w / 2, h / 2, 46, 0, Math.PI * 2); c.moveTo(w * 0.3, h * 0.3); c.lineTo(w * 0.7, h * 0.7); c.stroke(); }) }));
    stop.position.set(0, 0.34, 0.21);
    crate.add(stop);
    content.add(crate);
    // the basket of mushrooms to sort
    BASKET.forEach((b, i) => {
      const holder = shroom(b.kind);
      const home = new Vector3(-0.7 + i * 0.28, 0.9, 0.3);
      holder.position.copy(home);
      content.add(holder);
      const hit = new Mesh(new SphereGeometry(0.14, 6, 5), new MeshBasicMaterial({ visible: false }));
      hit.position.y = 0.1;
      holder.add(hit);
      const rec = { holder, home, good: b.good, placed: false, item: null as unknown as Interactable };
      rec.item = this.add({
        id: `shroom-${i}`,
        object: holder,
        kind: 'grab',
        label: b.name,
        accent: b.good ? '#f0b64a' : '#cf2f2a',
        enabled: () => !rec.placed,
        onGrab: () => {
          this.touch();
          this.snd('pick');
        },
        onRelease: (world) => this.sort(rec, world),
      });
      if (i === 0) this.hintable.push(rec.item);
      this.pieces.push(rec);
    });
    this.counter.mesh.position.set(0, 1.65, -0.35);
    content.add(this.counter.mesh);
    this.drawCounter();
    this.steam = new Puff(ctx.glow, '#e8e0cc');
    this.steam.points.position.set(-0.55, 1.0, 0);
    content.add(this.steam.points);
    this.dwarf = worker(this, ctx, content, new Vector3(1.4, 0, -0.5), TASTE_LINES.mushrooms, 'dwarf-mushrooms');
    this.bake();
  }

  private drawCounter(): void {
    this.counter.draw((ctx, w, h) => {
      board(ctx, w, h);
      say(ctx, w, h, this.finished ? 'Never forage alone: ask a ranger!' : this.message, 34, 700);
    });
  }

  private sort(p: (typeof this.pieces)[number], world: Vector3): boolean {
    const pan = this.pan.getWorldPosition(new Vector3());
    const crate = this.pan.parent!.localToWorld(new Vector3(0.7, 0.89, 0));
    const nearPan = Math.hypot(world.x - pan.x, world.z - pan.z) < 0.4;
    const nearCrate = Math.hypot(world.x - crate.x, world.z - crate.z) < 0.4;
    if ((nearPan && p.good) || (nearCrate && !p.good)) {
      p.placed = true;
      if (p.good) {
        this.goodIn++;
        p.holder.position.set(-0.55 + (this.goodIn - 2) * 0.1, 0.96, (this.goodIn % 2) * 0.08 - 0.04);
        p.holder.scale.setScalar(0.7);
      } else {
        this.badIn++;
        p.holder.position.set(0.7 + (this.badIn - 1.5) * 0.12, 1.1, 0);
        p.holder.scale.setScalar(0.7);
      }
      this.snd(p.good ? 'basket' : 'thump');
      this.message = this.goodIn === this.goodTotal && this.badIn === this.badTotal ? 'Now stir the pan' : this.goodIn === this.goodTotal ? 'Good! Put the others in the crate' : p.good ? 'Good, ranger-approved' : 'That one stays in the forest';
      if (this.goodIn === this.goodTotal && this.badIn === this.badTotal) this.message = 'Now press the pan to stir';
      this.drawCounter();
      return true;
    }
    if (nearPan || nearCrate) {
      this.message = p.good ? 'That one is good to cook' : 'Never eat that one!';
      this.drawCounter();
      this.snd('snort');
    } else this.snd('drop');
    return false;
  }

  private fry(): void {
    this.fried++;
    this.snd('peck');
    this.steam.start();
    if (this.fried >= 3) {
      this.message = 'Delicious, and safe!';
      this.drawCounter();
      this.finish();
    }
  }

  protected run(_t: number, time: number, motion: number): void {
    this.steam.update(1 / 60, motion);
    this.dwarf.update(time, motion);
  }

  protected resetStation(): void {
    this.goodIn = 0;
    this.badIn = 0;
    this.fried = 0;
    this.message = 'Sort the basket: good ones in the pan';
    for (const p of this.pieces) {
      p.placed = false;
      p.holder.position.copy(p.home);
      p.holder.scale.setScalar(1);
    }
    this.steam.reset();
    this.drawCounter();
  }
}

// ── 5. the ranger's berry tour ──────────────────────────────────────────────

const BERRIES: Array<{ name: string; color: string; sweet: boolean }> = [
  { name: 'Blueberry', color: '#3f4fa0', sweet: true },
  { name: 'Lingonberry', color: '#c2283a', sweet: false },
  { name: 'Wild strawberry', color: '#e0364a', sweet: true },
];

/** The ranger walks you to three berry bushes and asks of each: sweet or sour? */
export class RangerTour extends TrailStation {
  private stop = 0;
  private readonly ranger: Dwarf;
  private readonly rangerGroup = new Group();
  private readonly answers: Array<{ mesh: Mesh; sweet: boolean; stop: number; shake: number; item: Interactable }> = [];
  private readonly target = new Vector3();
  private readonly sign = liveSign(384, 112, 1.5, 0.42);

  constructor(ctx: SceneCtx, at: Spot) {
    super(ctx, at, '#c2283a', 'Berry tour', 'Follow the ranger', faceCenter(at));
    this.standDistance = 1.6;
    const stops = TASTE_SPOTS.tour;
    stops.forEach((s, i) => {
      const bush = new Group();
      bush.position.set(s.x, 0, s.z);
      bush.rotation.y = faceCenter(s);
      const leaf = matte('#4f7f3a', 0.95, { flatShading: true });
      for (const [x, y, z, r] of [[0, 0.4, 0, 0.45], [-0.4, 0.3, 0.1, 0.34], [0.4, 0.3, -0.05, 0.36], [0.05, 0.62, -0.15, 0.3]] as const) bush.add(mesh(new SphereGeometry(r, 8, 6), leaf, x, y, z));
      const b = BERRIES[i]!;
      for (let k = 0; k < 14; k++) {
        const a = k * 2.4;
        bush.add(mesh(new SphereGeometry(0.045, 6, 5), matte(b.color, 0.4), Math.sin(a) * 0.5, 0.25 + ((k * 7) % 5) * 0.1, 0.35 + Math.cos(a) * 0.15, false));
      }
      bakeStatic(bush);
      this.group.add(bush);
      this.appear(bush, 0.5 + i * 0.2);
      const sign = buildStationSign(b.name, 'Sweet or sour?', b.color);
      sign.position.set(s.x - 1.5, 0, s.z + 0.3);
      sign.rotation.y = faceCenter(s);
      this.group.add(sign);
      // the two answers, shown while the ranger stands here
      for (const sweet of [true, false]) {
        const tex = canvasTexture(256, 128, (c, w, h) => {
          c.fillStyle = sweet ? '#f6b8cc' : '#d8e46a';
          c.fillRect(0, 0, w, h);
          c.strokeStyle = '#6a4a2c';
          c.lineWidth = 8;
          c.strokeRect(5, 5, w - 10, h - 10);
          c.fillStyle = '#2b1a0e';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.font = '900 64px "Nunito", Arial, sans-serif';
          c.fillText(sweet ? 'SWEET' : 'SOUR', w / 2, h / 2 + 4);
        });
        const m = new Mesh(new BoxGeometry(0.5, 0.25, 0.04), [matte('#6a4a2c'), matte('#6a4a2c'), matte('#6a4a2c'), matte('#6a4a2c'), new MeshStandardMaterial({ map: tex, roughness: 0.8 }), matte('#6a4a2c')]);
        const toward = new Vector3(PLAZA_CENTER.x - s.x, 0, PLAZA_CENTER.z - s.z).normalize();
        const side = new Vector3(-toward.z, 0, toward.x).multiplyScalar(sweet ? -0.35 : 0.35);
        m.position.set(s.x + toward.x * 1.3 + side.x, 0.85, s.z + toward.z * 1.3 + side.z);
        m.rotation.y = faceCenter(s);
        this.group.add(m);
        const rec = { mesh: m, sweet, stop: i, shake: 0, item: null as unknown as Interactable };
        rec.item = this.add({
          id: `answer-${i}-${sweet ? 'sweet' : 'sour'}`,
          object: m,
          kind: 'press',
          label: sweet ? 'Sweet' : 'Sour',
          accent: b.color,
          enabled: () => this.stop === i && !this.finished,
          onPress: () => this.answer(rec),
        });
        this.answers.push(rec);
      }
    });
    // the ranger, a dwarf with a basket, who leads the way
    this.ranger = new Dwarf(1.0, 4.2);
    this.rangerGroup.add(this.ranger.group);
    this.rangerGroup.position.set(stops[0]!.x + 0.9, 0, stops[0]!.z - 0.5);
    this.group.add(this.rangerGroup);
    const hit = new Mesh(new CylinderGeometry(0.34, 0.34, 1.0, 8), new MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.5;
    this.rangerGroup.add(hit);
    this.items.push({
      id: 'ranger',
      object: hit,
      kind: 'press',
      label: 'The ranger',
      accent: '#c2283a',
      onPress: () => {
        const seconds = this.ctx.speak('rukis', TASTE_LINES.tour.text, TASTE_LINES.tour.clip);
        this.ranger.poke(performance.now() / 1000, seconds);
        this.snd('hop');
      },
    });
    this.sign.mesh.position.set(0, 1.4, 3.4);
    this.sign.mesh.rotation.y = faceCenter(stops[1]!);
    this.group.add(this.sign.mesh);
    this.appear(this.sign.mesh, 0.5);
    this.target.copy(this.rangerGroup.position);
    this.drawSign();
    this.hintable.push(this.answers[0]!.item);
  }

  private drawSign(): void {
    this.sign.draw((ctx, w, h) => {
      board(ctx, w, h);
      say(ctx, w, h, this.finished ? 'Three berries known!' : `Berry ${this.stop + 1} of 3: ${BERRIES[Math.min(2, this.stop)]!.name}`, 34, 700);
    });
  }

  private answer(a: (typeof this.answers)[number]): void {
    this.touch();
    if (this.stop !== a.stop) return;
    if (BERRIES[a.stop]!.sweet === a.sweet) {
      this.snd('chime', a.stop);
      this.stop++;
      const s = TASTE_SPOTS.tour[Math.min(2, this.stop)]!;
      this.target.set(s.x + 0.9, 0, s.z - 0.5);
      if (this.stop >= 3) this.finish();
      this.drawSign();
    } else {
      a.shake = 0.0001;
      this.snd('drop');
    }
  }

  /** One spot at each of the three bushes the ranger walks to. */
  standSpots(): StandSpot[] {
    return TASTE_SPOTS.tour.map((s, i) => standBefore(s, faceCenter(s), 1.6, `Berry tour ${i + 1}`));
  }

  protected run(_t: number, time: number, motion: number): void {
    // the ranger walks to the next bush, bobbing a little
    const d = this.target.clone().sub(this.rangerGroup.position);
    const dist = d.length();
    if (dist > 0.05) {
      d.normalize().multiplyScalar(Math.min(dist, 2.2 / 60));
      this.rangerGroup.position.add(d);
      this.rangerGroup.rotation.y = Math.atan2(d.x, d.z);
      this.ranger.group.position.y = Math.abs(Math.sin(time * 9)) * 0.05 * motion;
    } else {
      this.ranger.group.position.y = 0;
      const s = TASTE_SPOTS.tour[Math.min(2, this.stop)]!;
      this.rangerGroup.rotation.y += (faceCenter(s) - this.rangerGroup.rotation.y) * 0.05;
    }
    for (const a of this.answers) {
      if (a.shake > 0) {
        a.shake += 1 / 60;
        a.mesh.rotation.z = Math.sin(a.shake * 50) * 0.1 * (1 - a.shake / 0.4);
        if (a.shake > 0.4) {
          a.shake = 0;
          a.mesh.rotation.z = 0;
        }
      }
    }
    this.ranger.update(time, motion);
  }

  protected resetStation(): void {
    this.stop = 0;
    const s = TASTE_SPOTS.tour[0]!;
    this.rangerGroup.position.set(s.x + 0.9, 0, s.z - 0.5);
    this.target.copy(this.rangerGroup.position);
    this.drawSign();
  }
}

// ── the recipe passport and the whole trail ─────────────────────────────────

const STAMPS = ['Necklace', 'Taste board', 'Firebread', 'Energy balls', 'Mushrooms', 'Berry tour'];

/** A standing board with six stamp circles: one fills in for each activity done. Three finish the trail. */
class Passport extends BaseProps {
  private readonly sign = liveSign(512, 512, 0.9, 0.9);
  private lastKey = -1;

  constructor(ctx: SceneCtx, private readonly done: () => boolean[]) {
    super(ctx);
    const root = new Group();
    pose(root, TASTE_SPOTS.passport.x, 0, TASTE_SPOTS.passport.z, faceCenter(TASTE_SPOTS.passport));
    this.group.add(root);
    this.sign.mesh.position.set(0, 1.35, 0);
    root.add(this.sign.mesh);
    for (const x of [-0.38, 0.38]) root.add(mesh(new CylinderGeometry(0.04, 0.05, 1.5, 8), planks('#a98764', 0.3, 2), x, 0.75, -0.06));
    const hit = new Mesh(new BoxGeometry(0.95, 0.95, 0.15), new MeshBasicMaterial({ visible: false }));
    hit.position.y = 1.35;
    root.add(hit);
    this.appear(root, 0.3, 'enter');
    this.add({
      id: 'passport',
      object: hit,
      kind: 'press',
      label: 'Recipe passport: three stamps finish the trail',
      accent: '#e8743b',
      onPress: () => ctx.speak('rukis', TASTE_LINES.passport.text, TASTE_LINES.passport.clip),
    });
    this.draw([]);
  }

  private draw(d: boolean[]): void {
    this.sign.draw((c, w, h) => {
      board(c, w, h, '#efe0bc');
      c.fillStyle = '#2b1a0e';
      c.textAlign = 'center';
      c.font = '900 56px "Nunito", Arial, sans-serif';
      c.fillText('Recipe passport', w / 2, 76);
      c.font = '700 30px "Nunito", Arial, sans-serif';
      c.fillText(`${d.filter(Boolean).length} of 3 stamps to finish`, w / 2, 118);
      STAMPS.forEach((name, i) => {
        const x = 100 + (i % 3) * 156;
        const y = 220 + Math.floor(i / 3) * 170;
        c.beginPath();
        c.arc(x + 56, y, 56, 0, Math.PI * 2);
        c.fillStyle = d[i] ? '#e8743b' : 'rgba(80,50,20,.12)';
        c.fill();
        c.strokeStyle = '#6a4a2c';
        c.lineWidth = 6;
        c.setLineDash(d[i] ? [] : [10, 8]);
        c.stroke();
        c.setLineDash([]);
        c.fillStyle = d[i] ? '#fff4d8' : '#6a4a2c';
        c.font = '900 44px "Nunito", Arial, sans-serif';
        c.fillText(d[i] ? '★' : String(i + 1), x + 56, y + 14);
        c.fillStyle = '#2b1a0e';
        c.font = '700 22px "Nunito", Arial, sans-serif';
        c.fillText(name, x + 56, y + 84);
      });
    });
  }

  get completed(): boolean {
    return true;
  }

  protected tick(): void {
    const d = this.done();
    const key = d.reduce((n, v, i) => n + (v ? 1 << i : 0), 0);
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.draw(d);
    }
  }

  protected onReset(): void {
    this.lastKey = -1;
  }
}

/** The Taste scene's activities: the table's necklace, five stations and the passport; three stamps finish it. */
export class TasteProps implements PropSet {
  readonly group = new Group();
  readonly gateway: { group: Object3D } | undefined;
  /** How many stamps finish the trail. */
  static readonly NEEDED = 3;
  private readonly stations: TrailStation[];
  private readonly passport: Passport;

  constructor(
    readonly base: PropSet,
    ctx: SceneCtx,
  ) {
    this.gateway = (base as unknown as { gateway?: { group: Object3D } }).gateway;
    this.stations = [
      new FlavourBoard(ctx, TASTE_SPOTS.flavour),
      new FireBread(ctx, TASTE_SPOTS.fire),
      new KitchenBalls(ctx, TASTE_SPOTS.kitchen),
      new MushroomKitchen(ctx, TASTE_SPOTS.mushrooms),
      new RangerTour(ctx, TASTE_SPOTS.tour[0]!),
    ];
    this.passport = new Passport(ctx, () => this.stamps());
    this.group.userData.split = true;
    base.group.userData.split = true;
    this.group.add(base.group, this.passport.group);
    for (const s of this.stations) this.group.add(s.group);
  }

  /** In front of every station and of the passport (the necklace table is at the start spot). */
  standSpots(): StandSpot[] {
    return [...this.stations.flatMap((s) => s.standSpots()), standBefore(TASTE_SPOTS.passport, faceCenter(TASTE_SPOTS.passport), 1.4, 'Recipe passport')];
  }

  /** Which of the six activities are done (the necklace first). */
  stamps(): boolean[] {
    return [this.base.completed, ...this.stations.map((s) => s.completed)];
  }

  get items(): Interactable[] {
    return [...this.base.items, ...this.passport.items, ...this.stations.flatMap((s) => s.items)];
  }

  get completed(): boolean {
    return this.stamps().filter(Boolean).length >= TasteProps.NEEDED;
  }

  update(t: number, cues: Cues, time: number, motion: number): void {
    this.base.update(t, cues, time, motion);
    this.passport.update(t, cues, time, motion);
    for (const s of this.stations) s.update(t, cues, time, motion);
  }

  reset(): void {
    this.base.reset();
    this.passport.reset();
    for (const s of this.stations) s.reset();
  }

  dispose(): void {
    this.base.dispose();
    this.passport.dispose();
    for (const s of this.stations) s.dispose();
  }
}
