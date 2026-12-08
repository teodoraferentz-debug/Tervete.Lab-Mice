import type { Group, Texture, Vector3 } from 'three';
import type { CueKind } from '../../content/guardians';
import type { Interactable } from './interaction';
import type { InteractionManager } from './interaction';

/** First start time of each cue in the scene being played (seconds). */
export type Cues = Partial<Record<CueKind, number>>;

/** Sounds the scenes ask for; the app maps them to the audio engine (muted = silent). */
export type SoundKind = 'pick' | 'drop' | 'tick' | 'note' | 'chirp' | 'rustle' | 'whoosh' | 'chime' | 'knock' | 'pluck' | 'basket' | 'creak' | 'bell' | 'hop' | 'hover' | 'snort' | 'squirrel' | 'snuffle' | 'thump' | 'peck' | 'drum' | 'tubebell' | 'howl' | 'growl' | 'yowl' | 'bark';

export interface SceneCtx {
  glow: Texture;
  beam: Texture;
  interaction: InteractionManager;
  /** `at` (world metres) makes the sound come from that place; without it, it is heard equally everywhere. */
  sound: (kind: SoundKind, index?: number, at?: Vector3) => void;
  /**
   * A character starts a line: the app plays its voice clip (or a placeholder babble) and returns how many
   * seconds it lasts, so the character can move its mouth for that long. Empty text stops the voice.
   */
  speak: (voice: string, text: string, clip?: string) => number;
  /** What can be pointed at in the clearing itself (plants, stumps, rocks). May grow as models load. */
  envItems: () => Interactable[];
}

/**
 * The part of a scene that is specific to one guardian: its table, props and the interactions on them.
 * The scene's story is still driven by the clock (cues), so a presenter can run it hands-off; the
 * interactions are what the wearer may add on top.
 */
export interface PropSet {
  readonly group: Group;
  /** Everything that can be pointed at. */
  readonly items: Interactable[];
  /** True once the visitor has done the activity (nothing completes by itself: the reward comes from what you do). */
  readonly completed: boolean;
  /** t: seconds into the scene; time: wall seconds (for idle motion); motion: 0 when reduced motion. */
  update(t: number, cues: Cues, time: number, motion: number): void;
  /** Back to the starting state (called on every scene entry, so a replay is identical). */
  reset(): void;
  dispose(): void;
}
