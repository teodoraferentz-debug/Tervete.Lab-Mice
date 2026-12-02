// Generates the characters' spoken lines (placeholder voices until real recordings replace them).
//
//   Kokoro 82M (Apache-2.0) text-to-speech, run locally; each character has its own base voice, speed and pitch.
//   Output: public/assets/audio/voices/<file>.mp3 (mono) and src/content/voiceDurations.json ({file: seconds}).
//
// Needs, outside this repo (nothing here depends on it at runtime):
//   npm install kokoro-js --onnxruntime-node-install-cuda=skip      (in any scratch folder)
//   the model from https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX (config.json, tokenizer*.json,
//   onnx/model_quantized.onnx and voices/<voice>.bin for the voices in voiceLines.json) in <MODEL_DIR>/onnx-community/Kokoro-82M-v1.0-ONNX
//   ffmpeg on the PATH
// Run from the scratch folder:  MODEL_DIR=/path/to/model REPO=/path/to/this/repo node make-voices.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';

const REPO = process.env.REPO ?? process.cwd();
env.localModelPath = join(process.env.MODEL_DIR ?? './model', '/');
env.allowRemoteModels = false;

const { voices, lines } = JSON.parse(readFileSync(join(REPO, 'src/content/voiceLines.json'), 'utf8'));
const out = join(REPO, 'public/assets/audio/voices');
mkdirSync(out, { recursive: true });
const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' });
const durations = {};
const only = process.argv.slice(2);

for (const line of lines) {
  if (only.length && !only.includes(line.file)) continue;
  const v = voices[line.who];
  const wav = join(out, `${line.file}.wav`);
  const audio = await tts.generate(line.say, { voice: v.voice, speed: v.speed });
  await audio.save(wav);
  // Pitch shift without changing the length (resample, then restore the tempo), trim silence, even out the loudness.
  const r = 2 ** (v.pitch / 12);
  const filters = [
    v.pitch ? `asetrate=${audio.sampling_rate}*${r.toFixed(5)},aresample=${audio.sampling_rate},atempo=${(1 / r).toFixed(5)}` : null,
    // trim the silence at the start and at the end only (never the pauses between sentences)
    'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse',
    'loudnorm=I=-17:TP=-2:LRA=9',
    'afade=t=in:d=0.02',
  ].filter(Boolean);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-af', filters.join(','), '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '56k', join(out, `${line.file}.mp3`)]);
  rmSync(wav);
  const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', join(out, `${line.file}.mp3`)]).toString();
  durations[line.file] = Math.round(parseFloat(probe) * 100) / 100;
  console.log(line.file.padEnd(14), String(durations[line.file]).padStart(6), 's  ', v.voice);
}
const file = join(REPO, 'src/content/voiceDurations.json');
let previous = {};
try { previous = JSON.parse(readFileSync(file, 'utf8')); } catch { /* first run */ }
writeFileSync(file, JSON.stringify({ ...previous, ...durations }, null, 2) + '\n');
