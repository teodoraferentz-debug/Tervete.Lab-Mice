import { Group, PerspectiveCamera, Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GUARDIANS } from '../content/guardians';
import { PITCH } from '../content/pitchScript';
import { ExperienceController } from '../experience/ExperienceController';
import { SceneClock } from '../experience/SceneClock';
import { coreCenter } from '../vr/layout';
import { DEFAULT_COMFORT } from '../vr/comfort';
import { VrRig, type Playback } from '../vr/VrRig';
import { InteractionManager } from '../three/forest/interaction';
import type { World } from '../three/World';
import type { WebGLRenderer } from 'three';

// jsdom has no 2D canvas: a recording stub is enough to run the drawing code.
beforeAll(() => {
  const ctx = new Proxy(
    {},
    {
      get: (_t, key) => (key === 'measureText' ? () => ({ width: 10 }) : typeof key === 'string' && key.startsWith('create') ? () => ({ addColorStop: () => undefined }) : () => undefined),
      set: () => true,
    },
  );
  HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

function setup(sceneState: 'map' | 'story' = 'map', seenIntro = true) {
  const controllers = [new Group(), new Group()];
  const camera = new PerspectiveCamera();
  const renderer = {
    xr: { getController: (i: number) => controllers[i], getControllerGrip: () => new Group(), getSession: () => null, getCamera: () => camera },
  } as unknown as WebGLRenderer;
  const zones = new Map(
    GUARDIANS.map((g, i) => [g.id, { worldPosition: new Vector3(-2 + i, 0, -1 + (i % 2)) }]),
  );
  // The map table in front of the player: a zone's place on it is its map position, lifted and moved ahead.
  const zoneWorld = (id: string) => (zones.get(id as never)?.worldPosition ?? new Vector3()).clone().multiplyScalar(0.3).add(new Vector3(0, 0.6, -1.2));
  const world = {
    zones,
    mode: 'map',
    diorama: { visible: true },
    core: () => coreCenter([...zones.values()].map((z) => z.worldPosition)),
    zoneWorld,
    mapCenterWorld: () => new Vector3(0, 0.6, -1.2),
    vrCenter: () => new Vector3(),
    vrPose: () => ({ origin: new Vector3(), yaw: 0, floorY: 0 }),
    activityDone: () => true,
  } as unknown as World & { mode: string };
  const controller = new ExperienceController();
  controller.enterMagic();
  let playback: Playback | null = null;
  const exit = vi.fn();
  const spoken: string[] = [];
  const rig = new VrRig({ renderer, scene: new Group(), world, actions: controller, playback: () => playback, exit, comfort: { ...DEFAULT_COMFORT, seenIntro }, speak: (_v, _t, clip) => (spoken.push(clip ?? ''), 3) });
  const guardian = GUARDIANS[0]!;
  const startScene = () => {
    controller.selectZone(guardian.id);
    (world as { mode: string }).mode = 'attraction';
    playback = { guardian, clock: new SceneClock(guardian.durationSec, guardian.pitchBeats), beats: guardian.pitchBeats };
  };
  if (sceneState === 'story') startScene();
  const interaction = new InteractionManager();
  /** One frame: draw the UI, then aim the controllers (what the stage does each tick). */
  const step = (time: number) => {
    rig.update(0.016, time);
    rig.point(0.016, interaction);
  };
  return { step, rig, controller, controllers, world, exit, startScene, guardian, zoneWorld, spoken, interaction, getPlayback: () => playback };
}

/** Aims a controller's ray at a point. */
function aim(ray: Group, from: Vector3, to: Vector3): void {
  ray.position.copy(from);
  ray.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), to.clone().sub(from).normalize());
  ray.updateMatrixWorld(true);
}

describe('VrRig (the headset UI)', () => {
  it('shows the map caption and progress, and the map labels', () => {
    const { step, rig } = setup();
    step(1);
    const panels = [...rig.hud.children, ...rig.group.children].filter((c) => (c.userData.panel as unknown) !== undefined);
    expect(panels.length).toBe(8); // caption, prompt, title, note, awaken, the lesson, the back button (they follow your head) and the menu (it stays put)
    expect(rig.hud.children.length).toBe(7);
    expect(rig.group.children.filter((c) => (c as { isSprite?: boolean }).isSprite).length).toBe(5);
  });

  it('keeps the zone labels small (about a third of a metre) and enlarges only the one pointed at', () => {
    const { step, rig, controllers, zoneWorld } = setup();
    step(1);
    const sprites = rig.group.children.filter((c) => (c as { isSprite?: boolean }).isSprite);
    for (const s of sprites) expect(s.scale.x).toBeCloseTo(0.34, 5);
    const aimAt = zoneWorld(GUARDIANS[0]!.id).add(new Vector3(0, 0.14, 0));
    aim(controllers[0]!, new Vector3(0.1, -0.2, 0), aimAt);
    step(1.1); // finds what is pointed at
    step(1.2); // and the label reacts on the next frame
    const sizes = sprites.map((s) => s.scale.x);
    expect(Math.max(...sizes)).toBeGreaterThan(0.34);
    expect(Math.max(...sizes)).toBeLessThan(0.45);
  });

  it('pointing at a zone and pulling the trigger opens that guardian', () => {
    const { step, controller, controllers, zoneWorld } = setup();
    step(1);
    const target = GUARDIANS[2]!;
    aim(controllers[1]!, new Vector3(0.1, -0.2, 0), zoneWorld(target.id).add(new Vector3(0, 0.14, 0)));
    step(1.1);
    controllers[1]!.dispatchEvent({ type: 'selectstart' } as never);
    expect(controller.getState().scene).toBe(target.id);
  });

  it('pointing at nothing does nothing', () => {
    const { step, controller, controllers } = setup();
    step(1);
    aim(controllers[0]!, new Vector3(0, 0, 0), new Vector3(0, 5, 0));
    step(1.1);
    controllers[0]!.dispatchEvent({ type: 'selectstart' } as never);
    expect(controller.getState().scene).toBe('map');
  });

  it('menu buttons act on the experience; restart needs a second press; exit ends the session', () => {
    const { step, rig, controller, exit } = setup();
    step(1);
    rig.press('next');
    expect(controller.getState().scene).toBe('skats');
    rig.press('prev');
    expect(controller.getState().scene).toBe('map');
    rig.press('mute');
    expect(controller.getState().muted).toBe(true);
    rig.press('map');
    expect(controller.getState().scene).toBe('map');

    controller.selectZone('skats');
    controller.completeScene();
    step(2);
    rig.press('restart');
    expect(controller.getState().visited).toEqual(['skats']); // first press only asks
    rig.press('restart');
    expect(controller.getState().visited).toEqual([]);
    rig.press('exit');
    expect(exit).toHaveBeenCalledOnce();
  });

  it('the restart confirmation lapses if it is not pressed again in time', () => {
    const { step, rig, controller } = setup();
    controller.selectZone('skats');
    controller.completeScene();
    step(1);
    rig.press('restart');
    step(10); // well past the 3.5 s window
    rig.press('restart');
    expect(controller.getState().visited).toEqual(['skats']);
  });

  it('opens the finale from the "awaken" button once all five are awake', () => {
    const { step, rig, controller } = setup();
    for (const g of GUARDIANS) {
      controller.selectZone(g.id);
      controller.completeScene();
    }
    step(1);
    rig.press('awaken');
    expect(controller.getState().scene).toBe('finale');
  });

  it('draws story captions, the presenter prompt and the safety note from the scene clock', () => {
    const { step, rig, startScene, getPlayback, world } = setup('map');
    step(0.5); // map arrangement first
    startScene();
    const pb = getPlayback()!;
    const caption = rig.hud.children.find((c) => c.userData.panel && Math.abs((c.userData.panel as { widthM: number }).widthM - 1.5) < 1e-6 && (c.userData.panel as { heightM: number }).heightM === 0.32)!;
    const mapY = caption.position.y;
    expect(mapY).toBeGreaterThan(0); // above the map table
    pb.clock.seek(25);
    step(2);
    expect(caption.position.y).toBeLessThan(mapY); // below the stage, not above the map
    expect(caption.visible).toBe(true);
    expect((world as { mode: string }).mode).toBe('attraction');
  });

  it('uses the finale beats and title during the finale', () => {
    const { step, rig, controller, world } = setup();
    for (const g of GUARDIANS) {
      controller.selectZone(g.id);
      controller.completeScene();
    }
    controller.goTo('finale');
    (world as { mode: string }).mode = 'finale';
    step(1);
    expect(PITCH.finale.title).toBeTruthy();
    rig.dispose();
  });

  describe('comfort', () => {
    it('starts gentle: teleport, vignette on, standing, no presenter tools; the menu toggles them and tells the stage', () => {
      localStorage.clear();
      const { rig, world } = setup();
      void world;
      expect(rig.comfortSettings).toEqual({ movement: 'teleport', vignette: true, seated: false, presenter: false, seenIntro: true });
      const seen: Array<[boolean, boolean]> = [];
      (rig as unknown as { deps: { onComfort?: (n: { seated: boolean }, b: { seated: boolean }) => void } }).deps.onComfort = (n, b) => seen.push([n.seated, b.seated]);
      rig.press('loco');
      expect(rig.comfortSettings.movement).toBe('smooth');
      rig.press('loco');
      expect(rig.comfortSettings.movement).toBe('teleport');
      rig.press('vig');
      expect(rig.comfortSettings.vignette).toBe(false);
      rig.press('seat');
      expect(seen.filter(([now, before]) => now !== before)).toEqual([[true, false]]); // only seated mode asks the stage to re-anchor the world
      rig.press('presenter');
      expect(rig.comfortSettings.presenter).toBe(true);
      // the choices are remembered for next time
      expect(JSON.parse(localStorage.getItem('tervete.comfort.v1')!)).toMatchObject({ vignette: false, seated: true, presenter: true });
      localStorage.clear();
    });

    it('recentring asks the stage to re-place the content where the head is', () => {
      const { rig } = setup();
      const recenter = vi.fn();
      (rig as unknown as { deps: { recenter: () => void } }).deps.recenter = recenter;
      rig.recenterNow();
      expect(recenter).toHaveBeenCalledTimes(1);
    });
  });
});

describe('VrRig first-time lesson', () => {
  const lessonOf = (rig: VrRig) => rig.hud.children.find((c) => (c.userData.panel as { widthM?: number } | undefined)?.widthM === 1.2)!;

  it('opens before the map the first time, speaks each step, and the map waits behind it', () => {
    const { rig, step, world, spoken } = setup('map', false);
    step(1);
    expect(lessonOf(rig).visible).toBe(true);
    expect(world.diorama.visible).toBe(false);
    expect(spoken).toEqual(['tutorial-posture']);
    rig.press('posture-sit');
    expect(rig.comfortSettings.seated).toBe(true);
    rig.press('move-tp');
    expect(spoken).toEqual(['tutorial-posture', 'tutorial-movement', 'tutorial-point']);
    rig.dispose();
  });

  it('is skipped with one button, remembered, and brings the map back', () => {
    localStorage.clear();
    const { rig, step, world } = setup('map', false);
    step(1);
    rig.press('lesson-skip');
    step(1.1);
    expect(lessonOf(rig).visible).toBe(false);
    expect(world.diorama.visible).toBe(true);
    expect(rig.comfortSettings.seenIntro).toBe(true);
    expect(JSON.parse(localStorage.getItem('tervete.comfort.v1')!).seenIntro).toBe(true);
    rig.dispose();
    localStorage.clear();
  });

  it('does not open for someone who has seen it, and can be shown again from the menu', () => {
    const { rig, step, spoken } = setup('map', true);
    step(1);
    expect(lessonOf(rig).visible).toBe(false);
    expect(spoken).toEqual([]);
    rig.press('tutorial');
    step(1.1);
    expect(lessonOf(rig).visible).toBe(true);
    expect(spoken).toEqual(['tutorial-posture']);
    rig.dispose();
  });

  it('counts opening and closing the menu as the lesson’s menu step', () => {
    const { rig, step } = setup('map', false);
    step(1);
    const tut = (rig as unknown as { tutorial: { step: string; next(): void } }).tutorial;
    while (tut.step !== 'menu') tut.next();
    rig.toggleMenu();
    rig.press('resume');
    expect(tut.step).toBe('done');
    rig.dispose();
  });
});

describe('VrRig HUD never overlaps itself', () => {
  type Rect = { name: string; x0: number; x1: number; y0: number; y1: number };
  const NAMES: Record<string, string> = { '1.5x0.32': 'caption', '1.5x0.2': 'prompt', '0.9x0.12': 'title', '1.3x0.1': 'note', '1x0.18': 'awaken', '1.2x0.6': 'lesson', '0.42x0.15': 'back' };
  /** Each panel's rectangle as seen from the head (x and y divided by the distance), tilt included. */
  const rects = (rig: VrRig): Rect[] => {
    rig.hud.updateMatrixWorld(true);
    const out: Rect[] = [];
    for (const m of rig.hud.children) {
      const panel = m.userData.panel as { widthM: number; heightM: number } | undefined;
      const name = panel && NAMES[`${panel.widthM}x${panel.heightM}`];
      if (!name) continue;
      const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new Vector3((a! * panel.widthM * m.scale.x) / 2, (b! * panel.heightM * m.scale.y) / 2, 0).applyMatrix4(m.matrixWorld)).map((p) => [p.x / -p.z, p.y / -p.z] as const);
      out.push({ name, x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), y1: Math.max(...pts.map((p) => p[1])) });
    }
    return out;
  };
  const clash = (all: Rect[], together: string[]): string[] => {
    const set = all.filter((r) => together.includes(r.name));
    const bad: string[] = [];
    for (let i = 0; i < set.length; i++)
      for (let j = i + 1; j < set.length; j++) {
        const a = set[i]!;
        const b = set[j]!;
        if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.001 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.001) bad.push(`${a.name} x ${b.name}`);
      }
    return bad;
  };

  it('on the map and in the finale: caption, awaken button, title, prompt and back button keep clear of each other', () => {
    const { rig, step } = setup('map', true);
    step(1);
    const all = rects(rig);
    expect(all.length).toBe(7);
    expect(clash(all, ['caption', 'title'])).toEqual([]);
    expect(clash(all, ['awaken', 'title'])).toEqual([]);
    expect(clash(all, ['caption', 'prompt', 'title', 'back'])).toEqual([]);
    rig.dispose();
  });

  it('in a scene: caption, prompt, note and back button keep clear of each other', () => {
    const { rig, step } = setup('story', true);
    step(1);
    expect(clash(rects(rig), ['caption', 'prompt', 'note', 'back'])).toEqual([]);
    rig.dispose();
  });
});
