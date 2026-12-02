import type { GuardianId } from './guardians';

/**
 * The 3D characters of the trail (modelled by the team in Blender, exported as GLB and decimated for a Quest 1).
 * Each stands in the scene of the sense it belongs to; a sense may have more than one character.
 *
 * ASSUMPTION: the model files carry no names, so the assignment is read from the artwork: the boy with the
 * satchel is Sprīdītis, the woman with the flowers is Annele, the gnome is a Rūķis, and the leaf-gowned lady and
 * the antlered elder are the Forest Mother and the Forest King. Sikstulis (Touch) and Lutausis (Hearing) have no
 * model yet: Touch shows a carved-wood post until Sikstulis arrives, Hearing has Sprīdītis alone.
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
  /** Where it stands in the scene (the player is at the origin facing -Z; the table is at z = -1.15). */
  stand: { x: number; z: number; yaw: number };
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
    stand: { x: 1.95, z: -1.3, yaw: -0.7 },
  },
  {
    id: 'spriditis',
    name: 'Sprīdītis',
    guardian: 'austina',
    file: 'spriditis',
    height: 1.12,
    voice: 'spriditis',
    hello: 'Hello! Shh, listen to the forest!',
    stand: { x: 1.95, z: -1.35, yaw: -0.7 },
  },
  {
    id: 'rukis',
    name: 'Rūķis',
    guardian: 'odzina',
    file: 'rukis',
    height: 0.9,
    voice: 'rukis',
    hello: 'Hello, little taster! The woodland is full of flavours.',
    stand: { x: 1.95, z: -1.3, yaw: -0.7 },
  },
  {
    id: 'forest-mother',
    name: 'Forest Mother',
    guardian: 'deguntins',
    file: 'forest-mother',
    height: 1.85,
    voice: 'forest-mother',
    hello: 'Welcome, little one. Breathe in the forest.',
    stand: { x: 0.95, z: -1.5, yaw: -0.35 },
  },
  {
    id: 'forest-king',
    name: 'Forest King',
    guardian: 'deguntins',
    file: 'forest-king',
    height: 2.0,
    voice: 'forest-king',
    hello: 'Welcome to my forest.',
    stand: { x: 2.2, z: -1.85, yaw: -0.65 },
  },
];

export function charactersOf(guardian: GuardianId): Character[] {
  return CHARACTERS.filter((c) => c.guardian === guardian);
}

/** The voice clip of a character's greeting (a sense with no modelled character uses its guardian id). */
export const helloClip = (id: string): string => `hello-${id}`;
