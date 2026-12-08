import { describe, expect, it } from 'vitest';
import { CHARACTERS, charactersOf } from '../content/characters';
import { GUARDIANS } from '../content/guardians';

// Only the file names are needed (the models are never loaded here).
const MODELS = Object.keys(import.meta.glob('/public/assets/models/characters/*.glb'));

describe('characters', () => {
  it('every character has its model file and belongs to a guardian', () => {
    const ids = new Set<string>(GUARDIANS.map((g) => g.id));
    for (const c of CHARACTERS) {
      expect(ids.has(c.guardian), c.id).toBe(true);
      expect(MODELS, c.file).toContain(`/public/assets/models/characters/${c.file}.glb`);
      expect(c.height).toBeGreaterThan(0.5);
      expect(c.hello.length).toBeGreaterThan(5);
    }
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(CHARACTERS.length);
  });

  it('assigns the characters to the senses of the newer artwork', () => {
    const by = (sense: string) => charactersOf(GUARDIANS.find((g) => g.sense === sense)!.id).map((c) => c.id);
    expect(by('sight')).toEqual(['annele']);
    expect(by('hearing')).toEqual(['spriditis']); // Lutausis has no model yet
    expect(by('taste')).toEqual(['rukis']);
    expect(by('smell')).toEqual(['forest-mother']);
    expect(by('touch')).toEqual(['forest-king']); // one character per trail, as on the wooden-mascot artwork
  });
});
