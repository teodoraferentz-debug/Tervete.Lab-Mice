import { describe, expect, it } from 'vitest';
import { TIERS, QualityGovernor } from '../three/quality';
import { cheaperProfile, VR_BUDGET_MS, VR_DEFAULT_PROFILE, VR_PROFILES } from '../vr/layout';

describe('Quest 2 profiles', () => {
  it('start balanced and only ever get cheaper: foveation up, scale down, fewer things drawn', () => {
    expect(VR_DEFAULT_PROFILE).toBe('balanced');
    expect(cheaperProfile('visual')).toBe('balanced');
    expect(cheaperProfile('balanced')).toBe('performance');
    expect(cheaperProfile('performance')).toBe('performance');
    expect(VR_PROFILES.visual.scale).toBeGreaterThan(VR_PROFILES.balanced.scale);
    expect(VR_PROFILES.balanced.scale).toBeGreaterThan(VR_PROFILES.performance.scale);
    expect(VR_PROFILES.visual.foveation).toBeLessThan(VR_PROFILES.performance.foveation);
    expect(TIERS[VR_PROFILES.performance.tier].fauna).toBe(false); // the animals go first on a struggling headset
    expect(TIERS[VR_PROFILES.balanced.tier].trees).toBeGreaterThan(TIERS[VR_PROFILES.performance.tier].trees);
  });

  it('the frame governor asks for a cheaper profile when 72 Hz cannot be held, and not for a few long frames', () => {
    const slow = new QualityGovernor(VR_BUDGET_MS, 120, 150);
    let asked = false;
    for (let i = 0; i < 400; i++) asked = slow.record(0.0222) || asked; // 22 ms: 45 fps
    expect(asked).toBe(true);
    const fine = new QualityGovernor(VR_BUDGET_MS, 120, 150);
    let askedFine = false;
    for (let i = 0; i < 400; i++) askedFine = fine.record(i % 90 === 0 ? 0.3 : 0.0139) || askedFine; // 72 Hz with the odd long frame (a scene change or a load): ignored
    expect(askedFine).toBe(false);
  });
});
