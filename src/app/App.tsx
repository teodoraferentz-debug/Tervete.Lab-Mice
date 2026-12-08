import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createArAdapter } from '../ar/createArAdapter';
import type { ArAdapter } from '../ar/ArAdapter';
import { AudioEngine } from '../audio/AudioEngine';
import { Notice } from '../components/Notice';
import { ScanOverlay } from '../components/ScanOverlay';
import { StageCanvas, type StageFactory } from '../components/StageCanvas';
import { WelcomeScreen } from '../components/WelcomeScreen';
import { CHARACTERS, charactersOf, helloClip } from '../content/characters';
import { GUARDIAN_IDS, GUARDIANS, getGuardian } from '../content/guardians';
import { TASTE_CLIPS } from '../content/tasteLines';
import { TUTORIAL_CLIPS } from '../content/tutorialLines';
import { PITCH } from '../content/pitchScript';
import { ExperienceController } from '../experience/ExperienceController';
import { isGuardianScene } from '../experience/sceneState';
import type { NoticeCode } from '../experience/sceneTypes';
import { BackButton } from '../components/BackButton';
import { PresenterControls } from '../presentation/PresenterControls';
import { AttractionScene } from '../scenes/AttractionScene';
import { FinaleScene } from '../scenes/FinaleScene';
import { MapScene } from '../scenes/MapScene';
import { Stage, type StageOptions } from '../three/Stage';
import type { StageApi } from '../three/StageApi';
import { useExperience, useReducedMotion, useVrAvailable } from './hooks';
import { useArSession } from './useArSession';

const defaultStageFactory: StageFactory = (container, options) => new Stage(container, options);

const NOTICE_TEXT: Record<NoticeCode, string> = {
  'ar-denied': PITCH.notices.arDenied,
  'ar-unsupported': PITCH.notices.arUnsupported,
  'ar-error': PITCH.notices.arError,
  'vr-error': PITCH.notices.vrError,
};

/** Every spoken line of the trail (preloaded after the first tap). */
const VOICE_CLIPS = [
  ...GUARDIANS.flatMap((g) => g.pitchBeats.flatMap((b) => (b.audio ? [b.audio] : []))),
  ...CHARACTERS.map((c) => helloClip(c.id)),
  ...GUARDIANS.filter((g) => charactersOf(g.id).length === 0).map((g) => helloClip(g.id)),
  ...TASTE_CLIPS,
  ...TUTORIAL_CLIPS,
];

export interface AppProps {
  /** Tests inject a fake stage (jsdom has no WebGL). */
  stageFactory?: StageFactory;
  arFactory?: () => ArAdapter;
}

export function App({ stageFactory = defaultStageFactory, arFactory = createArAdapter }: AppProps) {
  const [controller] = useState(() => new ExperienceController());
  const state = useExperience(controller);
  const reducedMotion = useReducedMotion();
  const audio = useMemo(() => new AudioEngine(), []);
  const [stage, setStage] = useState<StageApi | null>(null);
  const [presenterOpen, setPresenterOpen] = useState(false);
  const arLayerRef = useRef<HTMLDivElement>(null);
  const vrAvailable = useVrAvailable();

  useArSession({ mode: state.mode, controller, stage, layerRef: arLayerRef, createAdapter: arFactory });

  // Sound: unlock on the first gesture, follow the mute switch.
  useEffect(() => {
    const unlock = () => {
      audio.start();
      audio.preload(VOICE_CLIPS); // the spoken lines, ready before the first scene
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      audio.dispose();
    };
  }, [audio]);
  useEffect(() => audio.setMuted(state.muted), [audio, state.muted]);

  const onActivate = useCallback((id: (typeof GUARDIAN_IDS)[number]) => audio.chime(GUARDIAN_IDS.indexOf(id)), [audio]);
  const onMoment = useCallback((id: (typeof GUARDIAN_IDS)[number] | 'finale') => audio.chime(id === 'finale' ? 5 : GUARDIAN_IDS.indexOf(id)), [audio]);

  const onSound = useCallback<NonNullable<StageOptions['onSound']>>((kind, index, at) => audio.play(kind, index, at), [audio]);
  const onSpeak = useCallback<NonNullable<StageOptions['onSpeak']>>((voice, text, clip) => audio.speak(voice, text, clip), [audio]);

  const onSpatial = useCallback<NonNullable<StageOptions['onSpatial']>>((s) => audio.setSpatial(s), [audio]);

  // Entering a headset needs the browser's permission prompt, so it starts straight from the button press.
  const enterVr = useCallback(async () => {
    audio.start();
    if (!stage) return;
    try {
      await stage.enterVr(controller);
      controller.startVr();
    } catch (error) {
      console.warn('[VR] could not start:', error);
      controller.dispatch({ type: 'enterMagic', notice: { code: 'vr-error' } });
    }
  }, [audio, stage, controller]);

  // Leaving VR mode (Magic Mode from the panel, or anything else) ends the headset session.
  useEffect(() => {
    if (state.mode !== 'vr') stage?.exitVr();
  }, [state.mode, stage]);

  const cameraVisible = state.mode === 'ar' && (state.ar === 'scanning' || state.ar === 'tracking' || state.ar === 'lost');
  const scene = state.scene;

  return (
    <StageCanvas
      factory={stageFactory}
      reducedMotion={reducedMotion}
      onActivate={onActivate}
      onMoment={onMoment}
      onVrEnd={controller.vrEnded}
      onSound={onSound}
      onSpeak={onSpeak}
      onSpatial={onSpatial}
      arLayerRef={arLayerRef}
      onStage={setStage}
      cameraVisible={cameraVisible}
    >
      <main className={`hud${state.scene === 'welcome' ? '' : ' hud--has-back'}${presenterOpen ? ' hud--presenter' : ''}`} aria-label="Tērvete Awakens — Five Senses Trail">
        {scene === 'welcome' ? <WelcomeScreen vrAvailable={vrAvailable} onEnterVr={enterVr} onStartAr={controller.startAr} onMagic={controller.enterMagic} /> : null}
        {scene === 'scan' ? <ScanOverlay status={state.ar} onContinueMagic={controller.enterMagic} /> : null}
        {scene === 'map' ? <MapScene state={state} controller={controller} /> : null}
        {isGuardianScene(scene) ? (
          <AttractionScene key={`${scene}:${state.nonce}`} guardian={getGuardian(scene)} state={state} controller={controller} presenter={presenterOpen} />
        ) : null}
        {scene === 'finale' ? <FinaleScene key={state.nonce} state={state} /> : null}

        <div className="notices">
          {state.notice ? <Notice message={NOTICE_TEXT[state.notice.code]} onDismiss={controller.dismissNotice} /> : null}
          {state.mode === 'ar' && state.ar === 'lost' && scene !== 'scan' ? <Notice message={PITCH.notices.arLost} /> : null}
          {stage && !stage.webgl ? <Notice message={PITCH.notices.noWebgl} /> : null}
        </div>

        <BackButton state={state} controller={controller} />
        <PresenterControls state={state} controller={controller} open={presenterOpen} onOpenChange={setPresenterOpen} />
      </main>
    </StageCanvas>
  );
}
