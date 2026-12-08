/**
 * The first-time lesson in the headset, before the visitor sees the map: what each step says (on the panel and in the
 * narrator's voice) and a small reminder. The clips are generated from `voiceLines.json`, where the same words are kept.
 */
export type TutorialStepId = 'posture' | 'movement' | 'point' | 'grab' | 'teleport' | 'turn' | 'menu' | 'done';

export interface TutorialLine {
  clip: string;
  title: string;
  text: string;
  hint: string;
}

export const TUTORIAL_LINES: Record<TutorialStepId, TutorialLine> = {
  posture: { clip: 'tutorial-posture', title: 'Welcome to Tērvete', text: "Let's learn how to move and touch things. First: are you standing or sitting?", hint: 'You can change this any time in the menu (X).' },
  movement: { clip: 'tutorial-movement', title: 'How to move', text: 'How do you want to move? Teleporting is the most comfortable.', hint: 'Smooth walking can be switched on later in the menu.' },
  point: { clip: 'tutorial-point', title: 'Point and select', text: 'Aim the beam at the glowing orb and pull the trigger with your index finger.', hint: 'The trigger is under your index finger.' },
  grab: { clip: 'tutorial-grab', title: 'Pick things up', text: 'Aim at the glowing ball, hold the trigger, carry it to the ring and let go.', hint: 'Hold to carry it, release to drop it.' },
  teleport: { clip: 'tutorial-teleport', title: 'Move around', text: 'Push the right stick forward, aim the ring at the glowing circle on the ground, then let go.', hint: 'Let go of the stick to jump there.' },
  turn: { clip: 'tutorial-turn', title: 'Turn', text: 'Flick the right stick left or right to turn in small steps.', hint: 'Turning in steps is gentler on the eyes.' },
  menu: { clip: 'tutorial-menu', title: 'The menu', text: 'Press X on the left controller to open the menu, then choose Resume.', hint: 'The menu has recenter, comfort, sound and exit. A recenters too.' },
  done: { clip: 'tutorial-done', title: "You're ready", text: 'Aim at a zone on the map and pull the trigger to wake its guardian.', hint: 'Press X any time for the menu.' },
};

export const TUTORIAL_ORDER: TutorialStepId[] = ['posture', 'movement', 'point', 'grab', 'teleport', 'turn', 'menu', 'done'];
export const TUTORIAL_CLIPS: string[] = TUTORIAL_ORDER.map((s) => TUTORIAL_LINES[s].clip);
