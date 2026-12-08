import { describe, expect, it } from 'vitest';
import { CHARACTERS, helloClip } from '../content/characters';
import { GUARDIANS } from '../content/guardians';
import durations from '../content/voiceDurations.json';
import voiceLines from '../content/voiceLines.json';
import { TASTE_LINES } from '../content/tasteLines';

// Only the file names are needed (the audio is never loaded here).
const FILES = Object.keys(import.meta.glob('/public/assets/audio/voices/*.mp3'));
const lines = new Map(voiceLines.lines.map((l) => [l.file, l]));
const dur = durations as Record<string, number>;

describe('voices', () => {
  const beats = GUARDIANS.flatMap((g) => g.pitchBeats.map((b, i) => ({ g, b, next: g.pitchBeats[i + 1] })));

  it('every spoken beat has a clip, the same words as its script, and a voice for its speaker', () => {
    for (const { g, b } of beats) {
      if (b.speaker === 'presenter') {
        expect(b.audio, `${g.id} presenter lines are not spoken`).toBeUndefined();
        continue;
      }
      expect(b.audio, `${g.id} @${b.at}`).toBeTruthy();
      const line = lines.get(b.audio!);
      expect(line, b.audio).toBeDefined();
      expect(b.text, b.audio).toBe(line!.text);
      expect(line!.who, b.audio).toBe(b.who);
      expect(voiceLines.voices, b.who).toHaveProperty(b.who!);
      expect(FILES, b.audio).toContain(`/public/assets/audio/voices/${b.audio}.mp3`);
    }
  });

  it('each line is given enough time to be spoken before the next one starts, and the scene outlasts the last', () => {
    for (const { g, b, next } of beats) {
      if (!b.audio) continue;
      const d = dur[b.audio];
      expect(d, `${b.audio} duration`).toBeGreaterThan(0.5);
      const slot = (next?.at ?? g.durationSec) - b.at;
      expect(slot, `${g.id} @${b.at} (${b.audio} is ${d} s)`).toBeGreaterThanOrEqual(d! + 0.3);
    }
  });

  it('a character who speaks a line is one of the guardian\'s characters, or the sense has no model yet', () => {
    for (const { g, b } of beats) {
      if (b.speaker !== 'mascot') continue;
      const own = CHARACTERS.filter((c) => c.guardian === g.id).map((c) => c.id);
      if (own.length) expect(own, `${g.id} ${b.audio}`).toContain(b.who);
    }
  });

  it('every character has a greeting clip (and a sense without a modelled character has one too)', () => {
    for (const c of CHARACTERS) expect(FILES).toContain(`/public/assets/audio/voices/${helloClip(c.id)}.mp3`);
    const hello = GUARDIANS.filter((g) => !CHARACTERS.some((c) => c.guardian === g.id));
    for (const g of hello) expect(FILES).toContain(`/public/assets/audio/voices/${helloClip(g.id)}.mp3`);
  });

  it('the dwarfs of the village speak the words of their script, in the Rūķis\' voice, from a clip that exists', () => {
    for (const l of Object.values(TASTE_LINES)) {
      const line = lines.get(l.clip);
      expect(line, l.clip).toBeDefined();
      expect(line!.text, l.clip).toBe(l.text);
      expect(line!.who, l.clip).toBe('rukis');
      expect(FILES, l.clip).toContain(`/public/assets/audio/voices/${l.clip}.mp3`);
      expect(dur[l.clip], l.clip).toBeGreaterThan(0.5);
    }
  });
});
