import { Group, Texture, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { TUTORIAL_CLIPS, TUTORIAL_LINES, TUTORIAL_ORDER } from '../content/tutorialLines';
import voiceLines from '../content/voiceLines.json';
import voiceDurations from '../content/voiceDurations.json';
import { Tutorial } from '../vr/Tutorial';

function make() {
  const sounds: string[] = [];
  const t = new Tutorial(new Texture(), (kind) => sounds.push(kind));
  const steps: string[] = [];
  let ended: boolean | null = null;
  t.onStep = (s) => steps.push(s);
  t.onEnd = (skipped) => (ended = skipped);
  new Group().add(t.group);
  t.place(new Vector3(), 0, 0);
  return { t, sounds, steps, ended: () => ended };
}
const item = (t: Tutorial, id: string) => t.items.find((i) => i.id === id)!;

describe('the first-time lesson', () => {
  it('has a line, a voice clip and a duration for every step', () => {
    expect(TUTORIAL_ORDER).toHaveLength(8);
    const clips = voiceLines.lines as Array<{ file: string; text: string; who: string }>;
    const durations = voiceDurations as Record<string, number>;
    for (const step of TUTORIAL_ORDER) {
      const line = TUTORIAL_LINES[step];
      const clip = clips.find((c) => c.file === line.clip);
      expect(clip, step).toBeTruthy();
      expect(clip!.text).toBe(line.text);
      expect(clip!.who).toBe('narrator');
      expect(durations[line.clip]).toBeGreaterThan(1);
    }
    expect(TUTORIAL_CLIPS).toHaveLength(8);
  });

  it('moves on only when the visitor has done each thing', () => {
    const { t, steps } = make();
    t.start();
    expect(t.active).toBe(true);
    expect(t.step).toBe('posture');
    t.next(); // standing / sitting chosen
    t.next(); // movement chosen
    expect(t.step).toBe('point');
    // the orb does nothing until its step
    item(t, 'tutorial-ball').enabled?.();
    expect(item(t, 'tutorial-ball').enabled?.()).toBe(false);
    item(t, 'tutorial-orb').onPress?.({} as never, 0);
    expect(t.step).toBe('grab');

    const ball = item(t, 'tutorial-ball');
    expect(ball.enabled?.()).toBe(true);
    // dropped far from the ring: it goes back
    expect(ball.onRelease?.(new Vector3(5, 1, 5))).toBe(false);
    expect(t.step).toBe('grab');
    // let go over the ring: it stays and the lesson goes on
    vi.useFakeTimers();
    expect(ball.onRelease?.(new Vector3(-0.55, 1.05, -1.7))).toBe(true);
    vi.advanceTimersByTime(800);
    vi.useRealTimers();
    expect(t.step).toBe('teleport');

    // the head must be over the glowing circle
    t.update(0.016, new Vector3(0, 1.6, 0));
    expect(t.step).toBe('teleport');
    t.update(0.016, new Vector3(1.6, 1.6, -3.2));
    expect(t.step).toBe('turn');

    t.event('turned');
    expect(t.step).toBe('turn');
    t.event('turned');
    expect(t.step).toBe('menu');
    t.event('menu-close'); // closing without opening does not count
    expect(t.step).toBe('menu');
    t.event('menu-open');
    t.event('menu-close');
    expect(t.step).toBe('done');
    expect(steps).toEqual(['posture', 'movement', 'point', 'grab', 'teleport', 'turn', 'menu', 'done']);
  });

  it('ends when the last step is acknowledged, or at once when skipped, and can run again', () => {
    const a = make();
    a.t.start();
    for (let i = 0; i < 8; i++) a.t.next();
    expect(a.t.active).toBe(false);
    expect(a.ended()).toBe(false);
    expect(a.t.group.visible).toBe(false);

    const b = make();
    b.t.start();
    b.t.next();
    b.t.skip();
    expect(b.t.active).toBe(false);
    expect(b.ended()).toBe(true);
    b.t.start();
    expect(b.t.active).toBe(true);
    expect(b.t.step).toBe('posture');
    expect(b.t.group.visible).toBe(true);
  });

  it('shows only the props of the current step', () => {
    const { t } = make();
    t.start();
    const visible = () => t.group.children.filter((c) => c.visible).length;
    expect(visible()).toBe(0); // choosing posture needs no props
    t.next();
    t.next(); // point: the orb
    expect(visible()).toBe(1);
    t.next(); // grab: stand + ring
    expect(visible()).toBe(2);
    t.next(); // teleport: the circle
    expect(visible()).toBe(1);
  });

  it('offers its practice circle as a place to teleport to, only while that step waits', () => {
    const { t } = make();
    t.start();
    expect(t.teleportTarget()).toBeNull();
    t.next();
    t.next();
    t.next();
    t.next(); // teleport
    const target = t.teleportTarget()!;
    expect(target).toBeTruthy();
    expect(Math.hypot(target.x, target.z)).toBeGreaterThan(2); // a few steps from the start
    t.next();
    expect(t.teleportTarget()).toBeNull();
  });
});
