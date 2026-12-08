/**
 * What each dwarf of the village says when you point at them (spoken with the Rūķis' voice; the clips are generated from
 * `voiceLines.json`, where the same words are kept).
 */
export const TASTE_LINES = {
  flavour: { clip: 'taste-flavour', text: 'Sweet, sour, salty or umami? Put each food where it belongs, then turn the board to check.' },
  fire: { clip: 'taste-fire', text: 'Wrap dough around a stick and hold it over the fire. Golden is perfect, black is too long!' },
  kitchen: { clip: 'taste-kitchen', text: "It's raining, so come into the kitchen. Mix the berries, oats and nuts, stir, and roll little balls." },
  mushrooms: { clip: 'taste-mushrooms', text: 'Good ones go in the pan, the others stay in the forest. Never pick or eat mushrooms alone.' },
  tour: { clip: 'taste-tour', text: 'Follow the ranger to the berry bushes. Is each one sweet or sour?' },
  passport: { clip: 'taste-passport', text: 'Collect three stamps in your recipe passport to finish the Taste trail.' },
} as const;

export const TASTE_CLIPS: string[] = Object.values(TASTE_LINES).map((l) => l.clip);
