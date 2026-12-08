import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../audio/AudioEngine';

/** A pretend audio context that remembers what each node was connected to. */
function fakeContext() {
  const created: Array<{ kind: string; node: Record<string, unknown> }> = [];
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} });
  const node = (kind: string, extra: Record<string, unknown> = {}) => {
    const n: Record<string, unknown> = {
      kind,
      links: [] as unknown[],
      connect(to: unknown) {
        (n.links as unknown[]).push(to);
        return to;
      },
      disconnect() {},
      start() {},
      stop() {},
      frequency: param(),
      gain: param(),
      Q: param(),
      positionX: param(),
      positionY: param(),
      positionZ: param(),
      ...extra,
    };
    created.push({ kind, node: n });
    return n;
  };
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    destination: node('destination'),
    createGain: () => node('gain'),
    createOscillator: () => node('oscillator'),
    createBiquadFilter: () => node('filter'),
    createPanner: () => node('panner'),
    createBufferSource: () => node('source'),
    createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
  };
  return { ctx, created };
}

describe('sounds that come from a place', () => {
  it('are routed through a panner at that world position, and plain sounds are not', () => {
    const { ctx, created } = fakeContext();
    const engine = new AudioEngine();
    const inner = engine as unknown as { ctx: unknown; master: unknown };
    inner.ctx = ctx;
    inner.master = ctx.createGain();

    engine.play('drum', 1, [4, 1.2, -9]);
    const panner = created.find((c) => c.kind === 'panner');
    expect(panner, 'a panner was made').toBeDefined();
    const pos = ['positionX', 'positionY', 'positionZ'].map((k) => (panner!.node[k] as { value: number }).value);
    expect(pos).toEqual([4, 1.2, -9]);
    // every sound made for the drum ends in the panner, never straight in the mix
    const toMaster = created.filter((c) => (c.node.links as unknown[]).includes(inner.master) && c.kind !== 'panner');
    expect(toMaster).toHaveLength(0);

    created.length = 0;
    engine.play('drum', 1);
    expect(created.some((c) => c.kind === 'panner')).toBe(false);
    expect(created.some((c) => (c.node.links as unknown[]).includes(inner.master))).toBe(true);
  });

  it('keep their place for the later parts of a sound (a second bark)', async () => {
    const { ctx, created } = fakeContext();
    const engine = new AudioEngine();
    const inner = engine as unknown as { ctx: unknown; master: unknown };
    inner.ctx = ctx;
    inner.master = ctx.createGain();
    engine.play('bark', 0, [-3, 1, -17]);
    await new Promise((r) => setTimeout(r, 900)); // the later barks
    const panners = created.filter((c) => c.kind === 'panner');
    expect(panners).toHaveLength(1);
    const links = created.filter((c) => (c.node.links as unknown[]).includes(inner.master) && c.kind !== 'panner');
    expect(links).toHaveLength(0); // none of the later barks went straight to the mix
  });
});
