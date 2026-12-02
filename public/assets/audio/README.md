# Audio

The prototype generates its soundscape with WebAudio (`src/audio/AudioEngine.ts`): wind, birds and a
chime when a zone lights up. No audio files are required or shipped.

To use real recordings later, add the files here (for example `ambience-forest.ogg`, `chime.ogg`) and
load them in `AudioEngine`. Keep them short, looped and under ~300 KB each so the preview stays light.

## Voices (`voices/`)

Generated speech for every character line and greeting (Kokoro 82M text-to-speech, Apache-2.0, produced with
`scripts/make-voices.mjs` from `src/content/voiceLines.json`). Placeholders for real voice recordings: put an MP3 with the
same file name here to replace one. Levels are normalised (about -17 dB mean).
