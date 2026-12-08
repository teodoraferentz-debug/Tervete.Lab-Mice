import type { GuardianId } from './guardians';

/**
 * The 3D characters of the trail (modelled by the team in Blender, exported as GLB and decimated for a Quest 2).
 * Each is carved in wood as the statue at the start of its trail (`Monument`) and speaks the guardian's lines.
 *
 * ASSUMPTION: the model files carry no names, so the assignment is read from the artwork: the boy with the
 * satchel is Sprīdītis, the woman with the flowers is Annele, the gnome is a Rūķis, and the leaf-gowned lady and
 * the antlered elder are the Forest Mother (Smell) and the Forest King (Touch), as on the team's wooden-mascot artwork.
 * One character per trail; Lutausis (Hearing) has no model, so Hearing has Sprīdītis alone.
 */
export interface Character {
  id: string;
  name: string;
  guardian: GuardianId;
  /** File in public/assets/models/characters/ (without .glb). */
  file: string;
  /** Standing height in the scene, metres (the story's relative sizes: the Forest King is the tallest). */
  height: number;
  /** Voice id for the placeholder voice (AudioEngine). */
  voice: string;
  /** What it says when you point at it and press. */
  hello: string;
}

export const CHARACTERS: readonly Character[] = [
  {
    id: 'annele',
    name: 'Annele',
    guardian: 'skats',
    file: 'annele',
    height: 1.5,
    voice: 'annele',
    hello: 'Hello! Look closer, there is so much to see!',
  },
  {
    id: 'spriditis',
    name: 'Sprīdītis',
    guardian: 'austina',
    file: 'spriditis',
    height: 1.12,
    voice: 'spriditis',
    hello: 'Hello! Shh, listen to the forest!',
  },
  {
    id: 'rukis',
    name: 'Rūķis',
    guardian: 'odzina',
    file: 'rukis',
    height: 0.9,
    voice: 'rukis',
    hello: 'Hello, little taster! The woodland is full of flavours.',
  },
  {
    id: 'forest-mother',
    name: 'Forest Mother',
    guardian: 'deguntins',
    file: 'forest-mother',
    height: 1.85,
    voice: 'forest-mother',
    hello: 'Welcome, little one. Breathe in the forest.',
  },
  {
    id: 'forest-king',
    name: 'Forest King',
    guardian: 'plaukstina',
    file: 'forest-king',
    height: 2.0,
    voice: 'forest-king',
    hello: 'Welcome to my forest.',
  },
];

export function charactersOf(guardian: GuardianId): Character[] {
  return CHARACTERS.filter((c) => c.guardian === guardian);
}

/** The voice clip of a character's greeting (a sense with no modelled character uses its guardian id). */
export const helloClip = (id: string): string => `hello-${id}`;
