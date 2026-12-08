/**
 * Comfort settings for the headset, kept per visitor in the browser (never sent anywhere). The defaults are the
 * gentlest: jump by teleport, with a brief vignette while moving, standing, and none of the presenter's tools showing.
 */
export type Movement = 'teleport' | 'smooth';

export interface Comfort {
  /** How the left stick moves you: 'teleport' (the right stick aims a jump; the left stick does nothing) or 'smooth' walking too. */
  movement: Movement;
  /** Darken the edges of the view while moving, so the world does not seem to slide. */
  vignette: boolean;
  /** For someone sitting: the world is lowered so the table is at a comfortable height. */
  seated: boolean;
  /** Next / previous / restart, and the cues for the person running a demo. Off for visitors. */
  presenter: boolean;
  /** The first-time lesson has been done (or skipped); it can be shown again from the menu. */
  seenIntro: boolean;
}

export const DEFAULT_COMFORT: Comfort = { movement: 'teleport', vignette: true, seated: false, presenter: false, seenIntro: false };

const KEY = 'tervete.comfort.v1';

export function loadComfort(): Comfort {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Comfort> | null;
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_COMFORT };
    return {
      movement: raw.movement === 'smooth' ? 'smooth' : 'teleport',
      vignette: typeof raw.vignette === 'boolean' ? raw.vignette : DEFAULT_COMFORT.vignette,
      seated: typeof raw.seated === 'boolean' ? raw.seated : DEFAULT_COMFORT.seated,
      presenter: typeof raw.presenter === 'boolean' ? raw.presenter : DEFAULT_COMFORT.presenter,
      seenIntro: typeof raw.seenIntro === 'boolean' ? raw.seenIntro : DEFAULT_COMFORT.seenIntro,
    };
  } catch {
    return { ...DEFAULT_COMFORT }; // storage can be blocked or empty: carry on with the defaults
  }
}

export function saveComfort(c: Comfort): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // not saved this time; the settings still apply for the session
  }
}
