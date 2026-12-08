import type { ExperienceController } from '../experience/ExperienceController';
import type { ExperienceState } from '../experience/sceneState';
import { BackIcon } from './icons';

/**
 * The back button: always in the same place (top left) on every screen but the first. From a scene or the finale it
 * returns to the map, from the map to the welcome screen, from the scan to the welcome screen. Nothing is lost:
 * the guardians already woken stay awake.
 */
export function BackButton({ state, controller }: { state: ExperienceState; controller: ExperienceController }) {
  if (state.scene === 'welcome') return null;
  const toWelcome = state.scene === 'map';
  const label = toWelcome ? 'Back to the start' : state.scene === 'scan' ? 'Back to the start' : 'Back to the map';
  return (
    <button type="button" className="back-button" aria-label={label} title={label} onClick={() => (toWelcome ? controller.goTo('welcome') : controller.prev())}>
      <BackIcon />
      <span className="back-button__label">Back</span>
    </button>
  );
}
