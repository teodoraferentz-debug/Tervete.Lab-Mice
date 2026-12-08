/**
 * Single source of truth for the five guardians / physical attractions.
 *
 * Everything the screens show about a guardian comes from this file. Components never
 * hardcode guardian names, colours, props or dialogue.
 *
 * Provenance
 *  - id/name/sense/zone, learningGoal, physicalExperience, propCue and safetyNote follow the
 *    product brief ("Source of truth: cele cinci atracții fizice") one to one.
 *  - Latvian zone names (`zone.nameLv`) come from https://atputa.lvm.lv/galamerki/lvm-dabas-parks-tervete.
 *  - Characters and the sense-to-zone map follow the team's newer artwork ("The Five Senses" and the map with the
 *    five senses marked): Annele (Sight, Hornet Garden), Sprīdītis & Lutausis (Hearing, Old Pine Park), the Rūķi
 *    (Taste, Gnome Forest), the Forest Mother (Smell, the northern trail connector) and the Forest King
 *    (Touch, Fairy Tale Forest). Hearing and Touch swapped zones against the first brief. The ids stay one per
 *    sense, so nothing else had to move.
 *  - ASSUMPTION markers flag anything written for the preview only (dialogue wording,
 *    visual moments, colours, map positions). They never add park activities.
 */

export type GuardianId = 'skats' | 'austina' | 'odzina' | 'deguntins' | 'plaukstina';
export type Sense = 'sight' | 'hearing' | 'taste' | 'smell' | 'touch';

/** What the director animates when a beat fires. */
export type CueKind = 'enter' | 'activity' | 'moment' | 'prompt';

export interface PitchBeat {
  /** Seconds from the start of the scene. */
  at: number;
  /**
   * mascot    → spoken by the guardian (captioned)
   * narrator  → explains the real, physical attraction in the park (captioned)
   * presenter → instruction for the person presenting (shown as the prop prompt, not as a caption)
   */
  speaker: 'mascot' | 'narrator' | 'presenter';
  text: string;
  cue?: CueKind;
  /** Which character speaks it (id from content/characters.ts, or 'narrator'); used for the voice. */
  who?: string;
  /** The recorded (or generated) voice clip: public/assets/audio/voices/<audio>.mp3. */
  audio?: string;
}

export type RewardKind =
  | 'ornament-glow'
  | 'sound-aura'
  | 'necklace-glow'
  | 'scent-spiral'
  | 'handprint-glow';

export interface RewardVisual {
  kind: RewardKind;
  /** The memorable visual moment, in one sentence (for docs and the rehearsal checklist). */
  description: string;
}

export interface ZoneInfo {
  name: string;
  /** Latvian name when the park publishes one. */
  nameLv?: string;
  /**
   * Normalised position on the illustrated map: u = 0 (left) → 1 (right), v = 0 (top) → 1 (bottom).
   * Measured on the park's official map poster (interim base map): Iršu dārzs by the entrance, Rūķīšu mežs
   * top-left, Pasaku mežs and Veco priežu parks east of the centre, the Green Classroom to the north.
   * Re-measure if the final illustrated map has a different layout.
   */
  mapPosition: { u: number; v: number };
}

/** Keys resolved through `content/assets.ts`. */
export interface GuardianAssetKeys {
  mascot: string;
  landmark: string;
  activity: string;
}

export interface Guardian {
  id: GuardianId;
  /** Mascot name (Latvian, as in the brief). */
  name: string;
  sense: Sense;
  /** Display label for the sense, e.g. "Sight". */
  senseLabel: string;
  zone: ZoneInfo;
  themeColor: string;
  learningGoal: string;
  /** The real, physical activity the AR scene previews. */
  physicalExperience: string;
  /** Scene length in seconds. Must stay within 20–40 s. */
  durationSec: number;
  pitchBeats: PitchBeat[];
  /** What the presenter raises when the prompt appears. */
  propCue: string;
  rewardVisual: RewardVisual;
  assetKeys: GuardianAssetKeys;
  /** Shown during the scene when present. */
  safetyNote: string | null;
}

export const SCENE_MIN_SEC = 20;
export const SCENE_MAX_SEC = 40;

// ASSUMPTION (all dialogue below): wording written for the preview, based only on the brief.
export const GUARDIANS: readonly Guardian[] = [
  {
    id: 'skats',
    name: 'Annele',
    sense: 'sight',
    senseLabel: 'Sight',
    zone: { name: 'Hornet Garden', nameLv: 'Iršu dārzs', mapPosition: { u: 0.47, v: 0.62 } },
    themeColor: '#e2aa18', // brand gold
    learningGoal: 'Shapes, colours, patterns, observation',
    physicalExperience:
      'Children turn into forest detectives: they find leaves, cones and seeds, then make an ornament from salted dough and thread.',
    durationSec: 32.2,
    pitchBeats: [
      { at: 0.0, speaker: 'mascot', cue: 'enter', who: 'annele', audio: 'skats-1', text: "Hello! I'm Annele, and today you are a forest detective. Look closely: the forest hides little details everywhere." },
      { at: 7.4, speaker: 'mascot', cue: 'activity', who: 'annele', audio: 'skats-2', text: "Follow the trail beside me: press a leaf into dough at the first table, count the bugs at the bug hotel, and spot the hiding animals." },
      { at: 15.4, speaker: 'narrator', who: 'narrator', audio: 'skats-3', text: "At the Hornet Garden, children look closely at leaves, count insects and spot animals in the forest…" },
      { at: 21.6, speaker: 'narrator', cue: 'moment', who: 'narrator', audio: 'skats-4', text: "…then make an ornament from salted dough and thread." },
      { at: 24.7, speaker: 'mascot', who: 'annele', audio: 'skats-5', text: "Shapes, colours, patterns: you noticed them all! Well done, detective." },
      { at: 28.8, speaker: 'presenter', cue: 'prompt', text: 'Raise the leaves, cones and seeds, and the salted-dough ornament.' },
    ],
    propCue: 'Leaves, cones and seeds + the salted-dough ornament with thread',
    rewardVisual: {
      kind: 'ornament-glow',
      description: 'The salted-dough ornament rises, glows amber and reveals its leaf pattern.',
    },
    assetKeys: { mascot: 'mascot-skats', landmark: 'landmark-hornet-garden', activity: 'activity-forest-detective' },
    safetyNote: null,
  },
  {
    id: 'austina',
    name: 'Sprīdītis & Lutausis',
    sense: 'hearing',
    senseLabel: 'Hearing',
    zone: { name: 'Old Pine Park', nameLv: 'Veco priežu parks', mapPosition: { u: 0.64, v: 0.57 } },
    themeColor: '#4fa3b5', // ASSUMPTION: cool teal to separate hearing from the brand greens
    learningGoal: 'Making music, and the voices of Latvia\'s forest animals',
    physicalExperience:
      'Children follow a trail around the clearing: they play a xylophone, drums and bells to make a giant dance, then meet four carved animals and hear their sounds.',
    durationSec: 27,
    pitchBeats: [
      { at: 0.0, speaker: 'mascot', cue: 'enter', who: 'spriditis', audio: 'austina-1', text: "Hello! I'm Sprīdītis. Shh… close your eyes and listen to the forest." },
      { at: 4.7, speaker: 'mascot', cue: 'activity', who: 'spriditis', audio: 'austina-2', text: "Wake the giant across the river with music! Follow the trail: xylophone, drums, big bells, then the four carved animals." },
      { at: 11.6, speaker: 'narrator', who: 'narrator', audio: 'austina-3', text: "In Old Pine Park, children make music with drums, xylophones and bells…" },
      { at: 16.5, speaker: 'narrator', cue: 'moment', who: 'narrator', audio: 'austina-4', text: "…and learn the voices of Latvia's wolf, lynx, bear and roe deer." },
      { at: 20.5, speaker: 'mascot', who: 'spriditis', audio: 'austina-5', text: "Every sound has a source. Well done, little listener!" },
      { at: 23.6, speaker: 'presenter', cue: 'prompt', text: 'Raise the wooden instruments.' },
    ],
    propCue: 'The wooden instruments',
    rewardVisual: {
      kind: 'sound-aura',
      description: 'Drum, xylophone and bell sounds stack into glowing, layered rings above the clearing, and the giant dances.',
    },
    assetKeys: { mascot: 'mascot-austina', landmark: 'landmark-old-pine-park', activity: 'activity-sound-layers' },
    safetyNote: null,
  },
  {
    id: 'odzina',
    name: 'Rūķi',
    sense: 'taste',
    senseLabel: 'Taste',
    zone: { name: 'Gnome Forest', nameLv: 'Rūķīšu mežs', mapPosition: { u: 0.32, v: 0.33 } },
    themeColor: '#e8743b', // ASSUMPTION: warm orange (dried orange slices)
    learningGoal: 'Tastes and ingredients',
    physicalExperience:
      'A tasting prepared safely, plus a necklace made of dried orange slices, forest berries and nuts.',
    durationSec: 33.3,
    pitchBeats: [
      { at: 0.0, speaker: 'mascot', cue: 'enter', who: 'rukis', audio: 'odzina-1', text: "Hello, little taster! I'm a Rūķis, a forest gnome. Today we make a necklace from the woodland's treats." },
      { at: 6.8, speaker: 'mascot', cue: 'activity', who: 'rukis', audio: 'odzina-2', text: "Thread a necklace here, then visit the dwarf houses around the square: bread, bowls, mushrooms and berries." },
      { at: 13.5, speaker: 'narrator', who: 'narrator', audio: 'odzina-3', text: "In the Gnome Forest, the tasting is prepared safely for the children…" },
      { at: 17.5, speaker: 'narrator', cue: 'moment', who: 'narrator', audio: 'odzina-4', text: "…and they thread a necklace of dried orange slices, berries and nuts." },
      { at: 21.6, speaker: 'mascot', who: 'rukis', audio: 'odzina-5', text: "Orange, berries, nuts: what's your favourite taste?" },
      { at: 25.0, speaker: 'narrator', who: 'narrator', audio: 'odzina-6', text: "Tasting is always prepared safely. We never eat plants found in the forest." },
      { at: 29.9, speaker: 'presenter', cue: 'prompt', text: 'Raise the dried-orange, berry and nut necklace.' },
    ],
    propCue: 'The necklace of dried orange slices, berries and nuts',
    rewardVisual: {
      kind: 'necklace-glow',
      description: 'Orange slices, berries and nuts string together into a softly glowing necklace.',
    },
    assetKeys: { mascot: 'mascot-odzina', landmark: 'landmark-gnome-forest', activity: 'activity-taste-necklace' },
    safetyNote: 'Tasting is prepared safely. Never eat plants you find in the forest.',
  },
  {
    id: 'deguntins',
    name: 'Forest Mother',
    sense: 'smell',
    senseLabel: 'Smell',
    zone: {
      name: 'Green Classroom–Forest Trail Connector',
      mapPosition: { u: 0.5, v: 0.22 },
    },
    themeColor: '#a67bc9', // ASSUMPTION: lavender, reads as "aroma" and stays distinct from the greens
    learningGoal: 'Natural smells and careful exploration',
    physicalExperience:
      'A scent wheel: children identify the smells of plants, trees and natural materials.',
    durationSec: 29.4,
    pitchBeats: [
      { at: 0.0, speaker: 'mascot', cue: 'enter', who: 'forest-mother', audio: 'deguntins-1', text: "Welcome, little explorer. I am the Forest Mother, and I care for every scent in the woods." },
      { at: 5.7, speaker: 'mascot', cue: 'activity', who: 'forest-mother', audio: 'deguntins-2', text: "Follow the trail beside me: spin the scent wheel, sniff the log boxes, rub the bark, and fill a sachet to take home." },
      { at: 13.4, speaker: 'narrator', who: 'narrator', audio: 'deguntins-3', text: "At the scent wheel, children identify the smells of plants, trees and natural materials." },
      { at: 19.0, speaker: 'narrator', cue: 'moment', who: 'narrator', audio: 'deguntins-4', text: "Slow, careful sniffs reveal the forest's natural aromas." },
      { at: 22.9, speaker: 'mascot', who: 'forest-mother', audio: 'deguntins-5', text: "Close your eyes, sniff slowly… what do you smell?" },
      { at: 26.0, speaker: 'presenter', cue: 'prompt', text: 'Raise the scent wheel.' },
    ],
    propCue: 'The scent wheel',
    rewardVisual: {
      kind: 'scent-spiral',
      description: 'Coloured scent ribbons rise from the wheel and spiral up through the trees.',
    },
    assetKeys: {
      mascot: 'mascot-deguntins',
      landmark: 'landmark-green-classroom',
      activity: 'activity-scent-wheel',
    },
    safetyNote: null,
  },
  {
    id: 'plaukstina',
    name: 'Forest King',
    sense: 'touch',
    senseLabel: 'Touch',
    zone: { name: 'Fairy Tale Forest', nameLv: 'Pasaku mežs', mapPosition: { u: 0.52, v: 0.43 } },
    themeColor: '#c98f5a', // ASSUMPTION: warm wood / bark
    learningGoal: 'Textures and natural materials',
    physicalExperience:
      'A touch panel with hidden objects, and a sensory trail of bark, cones, moss, sand and wood.',
    durationSec: 30.3,
    pitchBeats: [
      { at: 0.0, speaker: 'mascot', cue: 'enter', who: 'forest-king', audio: 'plaukstina-1', text: "Welcome, little one. I am the Forest King, and I will show you how to touch and feel the forest." },
      { at: 6.3, speaker: 'mascot', cue: 'activity', who: 'forest-king', audio: 'plaukstina-2', text: "Follow the trail beside me: open the hatches and feel each material, reach into the mystery box, and build a shelter." },
      { at: 13.9, speaker: 'narrator', who: 'narrator', audio: 'plaukstina-3', text: "In the Fairy Tale Forest, children find hidden objects on a touch panel…" },
      { at: 18.5, speaker: 'narrator', cue: 'moment', who: 'narrator', audio: 'plaukstina-4', text: "…and walk a sensory trail of bark, cones, moss, sand and wood." },
      { at: 22.5, speaker: 'mascot', who: 'forest-king', audio: 'plaukstina-5', text: "Every texture tells a story. Which one is your favourite?" },
      { at: 26.9, speaker: 'presenter', cue: 'prompt', text: 'Raise the touch panel and its hidden objects.' },
    ],
    propCue: 'The touch panel with its hidden objects',
    rewardVisual: {
      kind: 'handprint-glow',
      description: 'A glowing hand-print blooms on the panel while the five textures light up in turn.',
    },
    assetKeys: { mascot: 'mascot-plaukstina', landmark: 'landmark-fairy-tale-forest', activity: 'activity-touch-trail' },
    safetyNote: null,
  },
];

export const GUARDIAN_IDS: readonly GuardianId[] = GUARDIANS.map((g) => g.id);

const byId = new Map<GuardianId, Guardian>(GUARDIANS.map((g) => [g.id, g]));

export function getGuardian(id: GuardianId): Guardian {
  const g = byId.get(id);
  if (!g) throw new Error(`Unknown guardian: ${id}`);
  return g;
}

export function isGuardianId(value: string): value is GuardianId {
  return byId.has(value as GuardianId);
}
