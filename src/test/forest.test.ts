import { BoxGeometry, Mesh, MeshStandardMaterial, Texture, Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GUARDIANS } from '../content/guardians';
import { cueTimes } from '../experience/timeline';
import { InteractionManager, type Interactable, type PointerSource } from '../three/forest/interaction';
import { ForestScene } from '../three/forest/ForestScene';
import type { SceneCtx } from '../three/forest/types';
import { River, RIVER_PATH } from '../three/forest/River';
import { Fauna, FAUNA_SPOTS } from '../three/forest/Fauna';
import { DwarfTown, PLAZA } from '../three/forest/DwarfTown';
import { ForestEnvironment, MOODS } from '../three/forest/ForestEnvironment';
import { nearStation, nearTrail } from '../three/forest/trails';

// No network or GPU in the tests: models are "missing" and maps are empty textures.
vi.mock('../three/forest/loaders', () => ({
  loadModel: () => Promise.resolve(null),
  loadMap: () => new Texture(),
  loadSky: () => Promise.resolve(new Texture()),
  cloneModel: (o: unknown) => o,
}));

beforeAll(() => {
  const ctx = new Proxy({}, { get: (_t, key) => (key === 'measureText' ? () => ({ width: 10 }) : typeof key === 'string' && key.startsWith('create') ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

const ray = (x: number, down: boolean, id = 0): PointerSource => ({ id, origin: new Vector3(x, 0, 0), direction: new Vector3(0, 0, -1), down });

function box(z = -2): Mesh {
  const m = new Mesh(new BoxGeometry(0.4, 0.4, 0.4), new MeshStandardMaterial());
  m.position.set(0, 0, z);
  m.updateMatrixWorld(true);
  return m;
}

describe('InteractionManager', () => {
  it('hovers what the ray points at and presses it once per trigger pull', () => {
    const im = new InteractionManager();
    const pressed = vi.fn();
    const item: Interactable = { id: 'a', object: box(), kind: 'press', label: 'A', onPress: pressed };
    im.setItems([item]);
    const parent = new Mesh();
    parent.add(item.object);
    let frames = im.update(0.016, [ray(0, false)]);
    expect(frames[0]!.hovered).toBe(item);
    expect(frames[0]!.distance).toBeCloseTo(1.8, 1);
    im.update(0.016, [ray(0, true)]);
    im.update(0.016, [ray(0, true)]); // holding the trigger does not press again
    expect(pressed).toHaveBeenCalledTimes(1);
    frames = im.update(0.016, [ray(2, false)]);
    expect(frames[0]!.hovered).toBeNull();
  });

  it('ignores items behind a nearer panel (the limit) and disabled items', () => {
    const im = new InteractionManager();
    const item: Interactable = { id: 'a', object: box(), kind: 'press', enabled: () => false };
    im.setItems([item]);
    expect(im.update(0.016, [ray(0, false)])[0]!.hovered).toBeNull();
    item.enabled = () => true;
    expect(im.update(0.016, [ray(0, false)], new Map([[0, 1]]))[0]!.hovered).toBeNull();
    expect(im.update(0.016, [ray(0, false)], new Map([[0, 5]]))[0]!.hovered).toBe(item);
  });

  it('carries a grabbed object along the ray, then hands it to the scene on release or sends it home', () => {
    const im = new InteractionManager();
    const root = new Mesh();
    const obj = box();
    root.add(obj);
    const released = vi.fn(() => false);
    const item: Interactable = { id: 'g', object: obj, kind: 'grab', onRelease: released };
    im.setItems([item]);
    im.update(0.016, [ray(0, false)]);
    im.update(0.016, [ray(0, true)]);
    for (let i = 0; i < 30; i++) im.update(0.016, [ray(0.6, true)]);
    expect(obj.position.x).toBeGreaterThan(0.4);
    im.update(0.016, [ray(0.6, false)]);
    expect(released).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 200; i++) im.update(0.016, [ray(3, false)]);
    expect(obj.position.x).toBeCloseTo(0, 2); // not taken: it glides back to where it started
  });
});

describe('ForestScene (the five 3D scenes)', () => {
  const make = (): SceneCtx => ({ glow: new Texture(), beam: new Texture(), interaction: new InteractionManager(), sound: vi.fn(), speak: vi.fn(() => 1), envItems: () => [] });

  for (const g of GUARDIANS) {
    it(`${g.name}: builds, registers pointable items, plays through its cues and resets`, () => {
      const ctx = make();
      const scene = new ForestScene(g, ctx);
      const cues = cueTimes(g.pitchBeats);
      scene.start();
      expect(scene.props.items.length).toBeGreaterThan(0);
      for (let t = 0; t <= g.durationSec; t += 0.5) scene.update(t, cues, t, 1, []);
      scene.update(g.durationSec, cues, 99, 0, []); // reduced motion: same end state, no throw
      scene.start(); // a replay starts clean
      scene.update(0, cues, 0, 1, []);
      for (const item of scene.props.items) if (item.enabled?.() !== false) expect(item.object.visible || item.object.scale.x <= 0.01, item.id).toBe(true);
      scene.dispose();
    });
  }

  it('props only become pointable once they have appeared (after the activity cue)', () => {
    const g = GUARDIANS[0]!;
    const scene = new ForestScene(g, make());
    const cues = cueTimes(g.pitchBeats);
    scene.start();
    scene.update(1, cues, 1, 1, []);
    const leaf = scene.props.items.find((i) => i.id === 'leaf-0')!;
    expect(leaf.enabled?.()).toBe(false);
    for (let t = 5; t < 10; t += 0.25) scene.update(t, cues, t, 1, []);
    expect(leaf.enabled?.()).toBe(true);
  });

  it('a character speaks when its line of text appears: mascot lines in its own voice, narrator lines softly', () => {
    const g = GUARDIANS[0]!;
    const ctx = make();
    const scene = new ForestScene(g, ctx);
    const cues = cueTimes(g.pitchBeats);
    scene.start();
    scene.update(0, cues, 0, 1, []);
    expect(ctx.speak).toHaveBeenCalledWith('annele', g.pitchBeats[0]!.text, 'skats-1');
    scene.update(0.5, cues, 0.5, 1, []); // same line: not repeated
    expect(ctx.speak).toHaveBeenCalledTimes(1);
    scene.update(g.pitchBeats[2]!.at + 0.1, cues, 12, 1, []); // a narrator line
    expect(ctx.speak).toHaveBeenLastCalledWith('narrator', expect.any(String), expect.any(String));
    scene.start(); // replay: the first line speaks again
    scene.update(0, cues, 0, 1, []);
    expect(ctx.speak).toHaveBeenCalledTimes(3);
  });

  it('mushrooms can be picked and collected in the basket, and a replay puts them back', () => {
    const g = GUARDIANS[0]!;
    const ctx = make();
    const scene = new ForestScene(g, ctx);
    scene.start();
    const items = [...ctx.interaction['tracked' as never] as unknown as Array<{ item: Interactable }>].map((t) => t.item);
    const mushrooms = items.filter((i) => i.id.startsWith('mushroom-'));
    const basket = items.find((i) => i.id === 'basket')!;
    expect(mushrooms.length).toBeGreaterThanOrEqual(10);
    expect(basket.label).toBe('Basket: 0 mushrooms');
    mushrooms[0]!.onGrab?.();
    expect(mushrooms[0]!.onRelease!(new Vector3(-1.8, 0.3, -1.05))).toBe(true); // over the basket
    expect(basket.label).toBe('Basket: 1 mushroom');
    expect(mushrooms[0]!.enabled?.()).toBe(false); // it is in the basket now
    mushrooms[1]!.onGrab?.();
    mushrooms[1]!.onRelease!(new Vector3(-2, 0.2, -2.8)); // set down elsewhere: not collected
    expect(basket.label).toBe('Basket: 1 mushroom');
    scene.start();
    expect(basket.label).toBe('Basket: 0 mushrooms');
    expect(mushrooms[0]!.enabled?.()).toBe(true);
  });

  for (const g of GUARDIANS) {
    it(`${g.name}: the activity never completes by itself, only when the visitor does it`, () => {
      const scene = new ForestScene(g, make());
      const cues = cueTimes(g.pitchBeats);
      scene.start();
      for (let t = 0; t <= g.durationSec + 60; t += 0.25) scene.update(t, cues, t, 1, []);
      expect(scene.props.completed).toBe(false);
      scene.start(); // a replay is not "done" either
      expect(scene.props.completed).toBe(false);
    });
  }

  it('Touch: feeling all five hatches completes it; four are not enough', () => {
    const g = GUARDIANS.find((x) => x.id === 'plaukstina')!;
    const ctx = make();
    const scene = new ForestScene(g, ctx);
    const cues = cueTimes(g.pitchBeats);
    const base = () => (scene.props as unknown as { base: { completed: boolean } }).base;
    scene.start();
    for (let t = 0; t < g.durationSec; t += 0.25) scene.update(t, cues, t, 1, []);
    const items = [...ctx.interaction['tracked' as never] as unknown as Array<{ item: Interactable }>].map((t) => t.item);
    const hatches = items.filter((i) => i.id.startsWith('hatch-'));
    expect(hatches).toHaveLength(5);
    let t = g.durationSec;
    const run = (secs: number) => { for (const end = t + secs; t < end; t += 1 / 30) scene.update(t, cues, t, 1, []); };
    for (const h of hatches.slice(0, 4)) h.onPress?.({} as never, 0);
    run(4);
    expect(base().completed).toBe(false);
    hatches[4]!.onPress?.({} as never, 0);
    run(4);
    expect(base().completed).toBe(true);
  });

  it('Hearing: the music wakes the giant, the animals call, and only both together finish the activity', () => {
    const g = GUARDIANS.find((x) => x.id === 'austina')!;
    const ctx = make();
    const scene = new ForestScene(g, ctx);
    const cues = cueTimes(g.pitchBeats);
    scene.start();
    let t = 0;
    const run = (secs: number) => { for (const end = t + secs; t < end; t += 1 / 30) scene.update(t, cues, t, 1, []); };
    run(cues.activity! + 12); // the instruments and the animals have all appeared
    const items = () => [...ctx.interaction['tracked' as never] as unknown as Array<{ item: Interactable }>].map((x) => x.item);
    const byId = (id: string) => items().find((i) => i.id === id)!;
    expect(items().filter((i) => i.id.startsWith('drum-'))).toHaveLength(3);
    expect(items().filter((i) => i.id.startsWith('bar-'))).toHaveLength(8);
    expect(items().filter((i) => i.id.startsWith('bell-'))).toHaveLength(7);
    expect(items().filter((i) => i.id.startsWith('animal-'))).toHaveLength(4);

    // the animals alone are not enough
    for (const id of ['wolf', 'lynx', 'bear', 'deer']) byId(`animal-${id}`).onPress?.({} as never, 0);
    run(3);
    expect(scene.props.completed).toBe(false);
    expect(ctx.sound).toHaveBeenCalledWith('howl', 0, expect.anything()); // heard from the wolf's own post
    expect(ctx.sound).toHaveBeenCalledWith('growl', 0, expect.anything());

    // music wakes the giant: a drum, a bar and a bell in turn, until he dances
    const kinds = ['drum-0', 'bar-3', 'bell-2', 'drum-1', 'bar-5', 'bell-5'];
    for (let i = 0; i < 40; i++) {
      byId(kinds[i % kinds.length]!).onPress?.({} as never, 0);
      run(0.5);
    }
    run(3);
    expect(ctx.sound).toHaveBeenCalledWith('drum', 0, expect.anything()); // and the drum from the drum
    expect(ctx.sound).toHaveBeenCalledWith('tubebell', 2, expect.anything());
    expect(scene.props.completed).toBe(true);
    scene.start(); // a replay starts asleep again
    expect(scene.props.completed).toBe(false);
  });

  it('Hearing: music alone (no animals) does not finish it either', () => {
    const g = GUARDIANS.find((x) => x.id === 'austina')!;
    const ctx = make();
    const scene = new ForestScene(g, ctx);
    const cues = cueTimes(g.pitchBeats);
    scene.start();
    let t = 0;
    const run = (secs: number) => { for (const end = t + secs; t < end; t += 1 / 30) scene.update(t, cues, t, 1, []); };
    run(cues.activity! + 12);
    const items = [...ctx.interaction['tracked' as never] as unknown as Array<{ item: Interactable }>].map((x) => x.item);
    for (let i = 0; i < 40; i++) {
      items.find((x) => x.id === (i % 2 ? 'drum-0' : 'bell-1'))!.onPress?.({} as never, 0);
      run(0.5);
    }
    run(3);
    expect(scene.props.completed).toBe(false);
  });

  it('pointing at the guardian and pressing makes it say hello', () => {
    const g = GUARDIANS[1]!;
    const ctx = make();
    const scene = new ForestScene(g, ctx);
    scene.start();
    const items = [...ctx.interaction['tracked' as never] as unknown as Array<{ item: Interactable }>].map((t) => t.item);
    const character = items.find((i) => i.id === 'character-spriditis')!;
    character.onPress?.({} as never, 0);
    expect(ctx.speak).toHaveBeenCalledWith('spriditis', expect.stringContaining('Hello'), 'hello-spriditis');
  });

  it('places the characters: the Forest Mother for Smell, the Forest King for Touch, a wooden statue and a welcome sign at every trail start, none picking mushrooms in Taste', () => {
    const ids = (g: (typeof GUARDIANS)[number]) => {
      const ctx = make();
      const scene = new ForestScene(g, ctx);
      scene.start();
      return [...ctx.interaction['tracked' as never] as unknown as Array<{ item: Interactable }>].map((t) => t.item.id);
    };
    const by = (sense: string) => GUARDIANS.find((g) => g.sense === sense)!;
    expect(ids(by('smell'))).toContain('character-forest-mother');
    expect(ids(by('smell'))).not.toContain('character-forest-king');
    expect(ids(by('touch'))).toContain('character-forest-king');
    for (const g of GUARDIANS) expect(ids(g), g.id).toEqual(expect.arrayContaining(['monument', 'welcome-sign']));
    expect(ids(by('taste')).filter((i) => i.startsWith('mushroom-') || i === 'basket')).toHaveLength(0);
    expect(ids(by('taste'))).toContain('character-rukis');
  });

  it('the Smell lines are spoken by the character each one names', () => {
    const g = GUARDIANS.find((x) => x.sense === 'smell')!;
    const ctx = make();
    const scene = new ForestScene(g, ctx);
    const cues = cueTimes(g.pitchBeats);
    scene.start();
    scene.update(0, cues, 0, 1, []);
    scene.update(g.pitchBeats[1]!.at + 0.1, cues, 6, 1, []);
    const voices = (ctx.speak as unknown as { mock: { calls: Array<[string, string]> } }).mock.calls.map((c) => c[0]);
    expect(voices.slice(0, 2)).toEqual(['forest-mother', 'forest-mother']); // the Forest Mother speaks Smell
  });

  it('every item is a press, grab or drag with a hover label', () => {
    for (const g of GUARDIANS) {
      const scene = new ForestScene(g, make());
      for (const item of scene.props.items) {
        expect(['press', 'grab', 'drag']).toContain(item.kind);
        expect(item.label).toBeTruthy();
      }
    }
  });
});

describe('the surrounding forest', () => {
  // The ripple textures are painted pixel by pixel, so this suite's canvas stub also hands out image data.
  beforeAll(() => {
    const base = HTMLCanvasElement.prototype.getContext as unknown as () => Record<string, unknown>;
    const ctx = new Proxy(base(), {
      get: (t, key) => (key === 'createImageData' || key === 'getImageData'
        ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
        : (t as Record<string | symbol, unknown>)[key]),
      set: () => true,
    });
    HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  });

  it('has a river that winds nearby: nearest point and distance agree, and the water sits on the path', () => {
    const river = new River();
    const [x, z] = RIVER_PATH[Math.floor(RIVER_PATH.length / 2)]!;
    expect(river.distanceTo(x, z)).toBeLessThan(1.0);
    const p = river.nearest(new Vector3(0, 0, 0));
    expect(p.distanceTo(new Vector3(0, p.y, 0))).toBeCloseTo(river.distanceTo(0, 0), 1);
    expect(river.distanceTo(0, 0)).toBeLessThan(18); // close enough to hear from the start
    river.update(1, 1);
    river.update(1, 0); // reduced motion
    river.dispose();
  });

  it('has the typical animals, pointable and reacting with their own sounds', () => {
    const sound = vi.fn();
    const fauna = new Fauna(sound);
    expect(fauna.items.length).toBeGreaterThanOrEqual(6);
    fauna.update(1, 0.016, 1);
    fauna.update(2, 0.016, 0);
    for (const item of fauna.items) item.onPress?.({} as never, 0);
    expect(sound).toHaveBeenCalled();
    expect(FAUNA_SPOTS.length).toBeGreaterThanOrEqual(fauna.items.length - 2);
  });
});

describe('the Dwarf Town (setting of the Taste scene)', () => {
  it('is built from a few instanced meshes: dozens of cottages, lamps and trees in a handful of draw calls', () => {
    const town = new DwarfTown();
    let instances = 0;
    let draws = 0;
    town.group.traverse((o) => {
      const m = o as import('three').InstancedMesh;
      if (m.isInstancedMesh) {
        draws++;
        instances += m.count;
      } else if ((o as import('three').Mesh).isMesh) draws++;
    });
    expect(instances).toBeGreaterThan(400); // walls, roofs, windows, doors, trees…
    expect(draws).toBeLessThan(45); // …in few draw calls, for a Quest 2
    expect(PLAZA.radius).toBeGreaterThan(6);
    town.dispose();
  });

  it('replaces the forest while the Taste scene plays and gives it back afterwards', () => {
    const env = new ForestEnvironment();
    env.setDressing(true);
    expect(env.townMode).toBe(false);
    env.setTownMode(true);
    expect(env.townMode).toBe(true);
    expect(env.activeItems()).toHaveLength(0); // no pokeable forest plants or animals in the town
    env.setTownMode(false);
    expect(env.activeItems().length).toBeGreaterThan(0);
    env.dispose();
  });

  it('the Hearing trail keeps plants off the path and the stations', () => {
    expect(nearTrail(0, -8)).toBe(true); // the path ahead of the gateway
    expect(nearStation(-2.7, -5.5)).toBe(true); // the xylophone
    expect(nearStation(12, 12)).toBe(false);
  });
});

describe('the light of each trail', () => {
  it('every trail has its own mood, and the clearing eases into it (and back) rather than jumping', () => {
    for (const g of GUARDIANS) expect(MOODS[g.id], g.id).toBeDefined();
    expect(MOODS.default).toBeDefined();
    const env = new ForestEnvironment();
    const before = env.mood.sun.getHexString();
    env.setMood('deguntins');
    env.update(1 / 72, 0, 1);
    const first = env.mood.sun.getHexString();
    expect(first).not.toBe(before); // it has started to move…
    expect(first).not.toBe('f0e4ff'); // …but has not jumped to the end
    for (let i = 0; i < 400; i++) env.update(1 / 72, i / 72, 1);
    expect(env.mood.sun.getHexString()).toBe('f0e4ff');
    expect(env.mood.fogDensity).toBeCloseTo(MOODS.deguntins!.fogDensity, 3);
    env.setMood('default');
    for (let i = 0; i < 400; i++) env.update(1 / 72, i / 72, 1);
    expect(env.mood.sun.getHexString()).toBe('ffe2b0');
    env.dispose();
  });
});
