import { Ray, Texture, Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GUARDIANS } from '../content/guardians';
import { cueTimes } from '../experience/timeline';
import { ForestScene } from '../three/forest/ForestScene';
import { InteractionManager, type Interactable } from '../three/forest/interaction';
import { BugHotel, MatchStation, MYSTERY_BOX, RubStation, SachetStation, ShelterStation, SNIFF_LOGS, SpotAnimals, TrailProps } from '../three/forest/props/trailStations';
import { FireBread, FlavourBoard, KitchenBalls, MushroomKitchen, RangerTour, TASTE_SPOTS, TasteProps } from '../three/forest/props/tasteStations';
import { OdzinaProps } from '../three/forest/props/odzina';
import { DeguntinsProps } from '../three/forest/props/deguntins';
import { SIDE_STATIONS } from '../three/forest/trails';
import type { SceneCtx } from '../three/forest/types';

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

const make = (): SceneCtx => ({ glow: new Texture(), beam: new Texture(), interaction: new InteractionManager(), sound: vi.fn(), speak: vi.fn(() => 1), envItems: () => [] });
const cues = { enter: 0, activity: 1, moment: 30, prompt: 40 } as never;
/** Runs a prop set long enough for everything to have appeared. */
function run(p: { update: (t: number, c: never, time: number, m: number) => void }, from = 0, secs = 8): number {
  let t = from;
  for (const end = from + secs; t < end; t += 1 / 30) p.update(t, cues, t, 1);
  return t;
}
const press = (p: { items: Interactable[] }, id: string) => {
  const item = p.items.find((i) => i.id === id);
  expect(item, id).toBeDefined();
  expect(item!.enabled?.() ?? true, `${id} should be usable`).toBe(true);
  item!.onPress?.({} as never, 0);
};

describe('trail stations: each is done only when the visitor does it', () => {
  it('Bug hotel: count all seven bugs, then name the number; a wrong number does not finish it', () => {
    const s = new BugHotel(make(), SIDE_STATIONS.second);
    const t = run(s);
    expect(s.completed).toBe(false);
    expect(s.items.find((i) => i.id === 'answer-7')!.enabled?.()).toBe(false); // the answers wait for the count
    for (let i = 0; i < 7; i++) press(s, `bug-${i}`);
    run(s, t, 1);
    press(s, 'answer-6');
    expect(s.completed).toBe(false);
    press(s, 'answer-7');
    expect(s.completed).toBe(true);
    s.reset();
    expect(s.completed).toBe(false);
  });

  it('Lookout: point at all three hidden animals', () => {
    const s = new SpotAnimals(make(), SIDE_STATIONS.third);
    run(s);
    press(s, 'hidden-fox');
    press(s, 'hidden-owl');
    expect(s.completed).toBe(false);
    press(s, 'hidden-hare');
    expect(s.completed).toBe(true);
  });

  for (const [name, cfg] of [['Sniff-log boxes', SNIFF_LOGS], ['Mystery box', MYSTERY_BOX]] as const) {
    it(`${name}: open each, pick the right card; wrong cards do not count`, () => {
      const s = new MatchStation(make(), SIDE_STATIONS.second, cfg);
      run(s);
      press(s, 'card-0'); // a card before anything is opened does nothing
      expect(s.completed).toBe(false);
      press(s, 'subject-1');
      press(s, `card-${(cfg.subjects[1]!.answer + 1) % 3}`); // wrong
      expect(s.completed).toBe(false);
      for (let i = 0; i < 3; i++) {
        press(s, `subject-${i}`);
        press(s, `card-${cfg.subjects[i]!.answer}`);
      }
      expect(s.completed).toBe(true);
    });
  }

  it('Rub and sniff: only vigorous rubbing warms a bundle', () => {
    const s = new RubStation(make(), SIDE_STATIONS.third);
    run(s);
    let clock = 0;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const rub = (id: string, speed: number) => {
      const item = s.items.find((i) => i.id === id)!;
      item.onGrab?.();
      const p = new Vector3(0, 1, 0);
      for (let k = 0; k < 120; k++) {
        clock += 16; // ms
        p.x += (k % 2 ? 1 : -1) * speed * 0.016;
        item.onHeld?.(p.clone());
      }
      item.onRelease?.(p.clone());
    };
    rub('rub-0', 0.05); // a gentle wave: too slow
    rub('rub-1', 0.05);
    rub('rub-2', 0.05);
    expect(s.completed).toBe(false);
    for (const id of ['rub-0', 'rub-1', 'rub-2']) rub(id, 1.4);
    expect(s.completed).toBe(true);
    spy.mockRestore();
  });

  it('the first activity is carried beside the path (turned to face it) and its caption goes with it', () => {
    const base = new DeguntinsProps(make());
    (base as unknown as { callout: () => { text: string; at: Vector3 } }).callout = () => ({ text: 'Moss', at: new Vector3(0, 1.4, -1.3) });
    const trail = new TrailProps(base, [], '#a67bc9', { title: 'Scent wheel', sub: 'Spin it' });
    trail.group.updateMatrixWorld(true);
    const wheel = trail.items.find((i) => i.id === 'wheel')!.object.getWorldPosition(new Vector3());
    expect(wheel.x).toBeGreaterThan(2); // right of the path, not in front of the gateway
    expect(wheel.z).toBeLessThan(-5);
    const call = trail.callout()!;
    expect(call.text).toBe('Moss');
    expect(call.at.distanceTo(wheel)).toBeLessThan(1.5); // the label floats over the wheel
    // the gateway stays at the entrance
    const gate = (trail.gateway as { group: { getWorldPosition: (v: Vector3) => Vector3 } }).group.getWorldPosition(new Vector3());
    expect(Math.abs(gate.x)).toBeLessThan(0.1);
    expect(gate.z).toBeGreaterThan(-3);
  });

  it('Take-home sachet: five pinches into the pouch, then the stamp; only then is it done', () => {
    const s = new SachetStation(make(), SIDE_STATIONS.fourth);
    run(s);
    s.group.updateMatrixWorld(true);
    const root = (s as unknown as { root: { localToWorld: (v: Vector3) => Vector3 } }).root;
    const mouth = () => root.localToWorld(new Vector3(0, 1.2, 0.3));
    const stamp = s.items.find((i) => i.id === 'sachet-stamp')!;
    expect(stamp.enabled?.()).toBe(false); // nothing to stamp yet
    for (let i = 0; i < 5; i++) {
      const pinch = s.items.find((x) => x.id === `sachet-${i}`)!;
      pinch.onGrab?.();
      expect(pinch.onRelease!(new Vector3(0, 5, 0))).toBe(false); // let go far from the pouch: it goes back
      expect(pinch.enabled?.()).toBe(true);
      expect(pinch.onRelease!(mouth())).toBe(true);
      expect(pinch.enabled?.()).toBe(false); // a pinch is used once
    }
    expect(s.completed).toBe(false);
    expect(stamp.enabled?.()).toBe(true);
    stamp.onPress?.({} as never, 0);
    expect(stamp.enabled?.()).toBe(false); // already stamping
    expect(s.completed).toBe(false);
    run(s, 8, 3);
    expect(s.completed).toBe(true);
    // the print is on the pouch, and a reset gives a fresh sachet
    s.reset();
    expect(s.completed).toBe(false);
    expect(s.items.every((i) => i.id === 'sachet-stamp' || i.enabled?.() !== false)).toBe(true);
  });

  it('Shelter: branches first, then moss, all in place', () => {
    const s = new ShelterStation(make(), SIDE_STATIONS.third);
    run(s);
    s.group.updateMatrixWorld(true);
    const slotWorld = (kind: 'branch' | 'moss', n: number): Vector3 => {
      const slots = (s as unknown as { slots: Array<{ pos: Vector3; kind: string }> }).slots.filter((x) => x.kind === kind);
      return (s as unknown as { root: { localToWorld: (v: Vector3) => Vector3 } }).root.localToWorld(slots[n]!.pos.clone());
    };
    const moss = s.items.find((i) => i.id === 'moss-7')!;
    expect(moss.enabled?.()).toBe(false); // moss waits for the branches
    for (let i = 0; i < 7; i++) {
      const b = s.items.find((x) => x.id === `branch-${i}`)!;
      expect(b.onRelease!(new Vector3(0, 5, 0))).toBe(false); // let go far away: it goes home
      expect(b.onRelease!(slotWorld('branch', i))).toBe(true);
    }
    expect(s.completed).toBe(false);
    for (let i = 0; i < 3; i++) expect(s.items.find((x) => x.id === `moss-${7 + i}`)!.onRelease!(slotWorld('moss', i))).toBe(true);
    expect(s.completed).toBe(true);
  });

  for (const id of ['skats', 'deguntins', 'plaukstina'] as const) {
    it(`${id}: the trail is done only when the first activity AND every station are`, () => {
      const g = GUARDIANS.find((x) => x.id === id)!;
      const scene = new ForestScene(g, make());
      const c = cueTimes(g.pitchBeats);
      scene.start();
      const props = scene.props as TrailProps;
      expect(props.base).toBeDefined();
      for (let t = 0; t < 60; t += 0.5) scene.update(t, c, t, 1, []);
      // do the stations but not the table: still not done
      const stations = (props as unknown as { stations: Array<{ completed: boolean; finish?: () => void }> }).stations;
      for (const s of stations) (s as unknown as { finish: () => void }).finish();
      expect(stations.every((s) => s.completed)).toBe(true);
      expect(props.completed).toBe(false);
    });
  }

  // ── Taste, in the Dwarf Village ──────────────────────────────────────────

  it('Taste board: every food goes in its own column; a wrong column sends it back', () => {
    const s = new FlavourBoard(make(), TASTE_SPOTS.flavour);
    run(s);
    s.group.updateMatrixWorld(true);
    const root = (s as unknown as { root: { localToWorld: (v: Vector3) => Vector3 } }).root;
    const col = (c: number) => root.localToWorld(new Vector3((c - 1.5) * 0.475, 1.2, 0));
    const cols = [0, 0, 1, 1, 2, 2, 3, 3];
    expect(s.items.find((i) => i.id === 'food-0')!.onRelease!(col(2))).toBe(false); // a blueberry is not sour
    cols.forEach((c, i) => expect(s.items.find((x) => x.id === `food-${i}`)!.onRelease!(col(c))).toBe(true));
    expect(s.completed).toBe(true);
  });

  it('Firebread: golden is perfect; raw or burnt bread does not count; three loaves finish it', () => {
    const s = new FireBread(make(), TASTE_SPOTS.fire);
    run(s);
    s.group.updateMatrixWorld(true);
    const fire = (s as unknown as { root: { localToWorld: (v: Vector3) => Vector3 } }).root.localToWorld(new Vector3(0, 0.45, 0));
    const bake = (id: string, frames: number) => {
      const stick = s.items.find((i) => i.id === id)!;
      stick.onGrab?.();
      for (let k = 0; k < frames; k++) stick.onHeld?.(fire.clone());
      stick.onRelease?.(fire.clone());
    };
    bake('stick-0', 30); // raw
    bake('stick-0', 400); // burnt
    expect(s.completed).toBe(false);
    for (const id of ['stick-0', 'stick-1', 'stick-2']) bake(id, 200);
    expect(s.completed).toBe(true);
  });

  it('Covered kitchen: ingredients, then stirring, then six balls', () => {
    const s = new KitchenBalls(make(), TASTE_SPOTS.kitchen);
    run(s);
    s.group.updateMatrixWorld(true);
    const bowl = (s as unknown as { bowl: { getWorldPosition: (v: Vector3) => Vector3 } }).bowl.getWorldPosition(new Vector3());
    expect(s.items.find((i) => i.id === 'bowl')!.enabled?.()).toBe(false); // nothing to stir yet
    expect(s.items.find((i) => i.id === 'ingredient-0')!.onRelease!(new Vector3(bowl.x + 3, bowl.y, bowl.z))).toBe(false); // missed the bowl
    for (let i = 0; i < 4; i++) expect(s.items.find((x) => x.id === `ingredient-${i}`)!.onRelease!(bowl.clone().add(new Vector3(0, 0.3, 0)))).toBe(true);
    const bowlItem = s.items.find((i) => i.id === 'bowl')!;
    expect(bowlItem.enabled?.()).toBe(true);
    bowlItem.onDrag!(new Ray(bowl.clone().add(new Vector3(0.2, 1, 0)), new Vector3(0, -1, 0)), 'start');
    for (let k = 0; k < 260; k++) {
      const a = k * 0.1;
      bowlItem.onDrag!(new Ray(bowl.clone().add(new Vector3(Math.cos(a) * 0.2, 1, Math.sin(a) * 0.2)), new Vector3(0, -1, 0)), 'move');
    }
    const t = run(s, 8, 1);
    for (let i = 0; i < 6; i++) press(s, `lump-${i}`);
    run(s, t, 3);
    expect(s.completed).toBe(true);
  });

  it('Mushroom kitchen: good ones in the pan, the others in the crate, then fry; a poisonous one never goes in the pan', () => {
    const s = new MushroomKitchen(make(), TASTE_SPOTS.mushrooms);
    run(s);
    s.group.updateMatrixWorld(true);
    const pan = (s as unknown as { pan: { getWorldPosition: (v: Vector3) => Vector3; parent: { localToWorld: (v: Vector3) => Vector3 } } }).pan;
    const panAt = pan.getWorldPosition(new Vector3());
    const crateAt = pan.parent.localToWorld(new Vector3(0.7, 0.89, 0));
    const good = [0, 2, 3, 5];
    expect(s.items.find((i) => i.id === 'shroom-1')!.onRelease!(panAt.clone())).toBe(false); // a fly agaric in the pan: no
    expect(s.items.find((i) => i.id === 'shroom-0')!.onRelease!(crateAt.clone())).toBe(false); // a chanterelle in the crate: no
    for (const i of good) expect(s.items.find((x) => x.id === `shroom-${i}`)!.onRelease!(panAt.clone())).toBe(true);
    for (const i of [1, 4]) expect(s.items.find((x) => x.id === `shroom-${i}`)!.onRelease!(crateAt.clone())).toBe(true);
    expect(s.completed).toBe(false);
    for (let k = 0; k < 3; k++) press(s, 'pan');
    expect(s.completed).toBe(true);
  });

  it('Ranger tour: the right answer at each bush moves the ranger on; a wrong answer does not', () => {
    const s = new RangerTour(make(), TASTE_SPOTS.tour[0]!);
    run(s);
    press(s, 'answer-0-sour'); // a blueberry is sweet
    expect(s.items.find((i) => i.id === 'answer-1-sour')!.enabled?.()).toBe(false); // still at the first bush
    press(s, 'answer-0-sweet');
    expect(s.completed).toBe(false);
    press(s, 'answer-1-sour');
    press(s, 'answer-2-sweet');
    expect(s.completed).toBe(true);
  });

  it('the Taste trail is done at three stamps (the necklace counts as one), not before', () => {
    const ctx = make();
    const props = new TasteProps(new OdzinaProps(ctx), ctx);
    const stations = (props as unknown as { stations: Array<{ finish: () => void }> }).stations;
    run(props);
    expect(props.stamps()).toHaveLength(6);
    stations[0]!.finish();
    stations[2]!.finish();
    expect(props.completed).toBe(false);
    stations[4]!.finish();
    expect(props.completed).toBe(true);
    props.reset();
    expect(props.completed).toBe(false);
  });
});
