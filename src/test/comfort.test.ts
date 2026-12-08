import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_COMFORT, loadComfort, saveComfort } from '../vr/comfort';

afterEach(() => localStorage.clear());

describe('comfort settings', () => {
  it('default to the gentlest choices', () => {
    expect(DEFAULT_COMFORT).toEqual({ movement: 'teleport', vignette: true, seated: false, presenter: false, seenIntro: false });
    expect(loadComfort()).toEqual(DEFAULT_COMFORT);
  });

  it('are remembered between visits', () => {
    saveComfort({ movement: 'smooth', vignette: false, seated: true, presenter: true, seenIntro: true });
    expect(loadComfort()).toEqual({ movement: 'smooth', vignette: false, seated: true, presenter: true, seenIntro: true });
  });

  it('survive damaged or blocked storage by falling back to the defaults', () => {
    localStorage.setItem('tervete.comfort.v1', '{not json');
    expect(loadComfort()).toEqual(DEFAULT_COMFORT);
    localStorage.setItem('tervete.comfort.v1', JSON.stringify({ movement: 'fly', vignette: 'yes' }));
    expect(loadComfort()).toEqual(DEFAULT_COMFORT);
  });
});
