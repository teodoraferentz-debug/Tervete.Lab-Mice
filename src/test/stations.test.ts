import { Texture, Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GUARDIANS } from '../content/guardians';
import { cueTimes } from '../experience/timeline';
import { ForestScene } from '../three/forest/ForestScene';
import { InteractionManager, type Interactable } from '../three/forest/interaction';
import { BugHotel, MatchStation, MYSTERY_BOX, RubStation, ShelterStation, SNIFF_LOGS, SpotAnimals, TrailProps } from '../three/forest/props/trailStations';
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
});
