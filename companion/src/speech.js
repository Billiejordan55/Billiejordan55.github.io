// Her voice and her hearing, worked out on this PC. Runs in a process of its own, so a heavy sentence never makes her stutter,
// and closing it gives all of its memory back. Messages in: say, hear, listen, deaf. Messages out: ready, said, heard, talking, error.
import path from 'node:path';
import { createRequire } from 'node:module';

const sherpa = createRequire(import.meta.url)('sherpa-onnx-node');
const models = process.argv[2], file = (...p) => path.join(models, ...p), port = process.parentPort;
let tts = null, ears = null, vad = null, on = false, work = Promise.resolve(), spare = new Float32Array(0);
const send = (m, move) => port.postMessage(m, move);

function voice() {
  const v = n => file('voice', n);
  return tts ??= new sherpa.OfflineTts({ maxNumSentences: 1, model: { provider: 'cpu', numThreads: 2, supertonic: {
    durationPredictor: v('duration_predictor.int8.onnx'), textEncoder: v('text_encoder.int8.onnx'), vectorEstimator: v('vector_estimator.int8.onnx'), vocoder: v('vocoder.int8.onnx'),
    ttsJson: v('tts.json'), unicodeIndexer: v('unicode_indexer.bin'), voiceStyle: v('voice.bin') } } });
}
function hearing() {
  ears ??= new sherpa.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { numThreads: 2, provider: 'cpu', tokens: file('ears', 'tokens.txt'),
    moonshine: { encoder: file('ears', 'encoder_model.ort'), mergedDecoder: file('ears', 'decoder_model_merged.ort') } } });
  vad ??= new sherpa.Vad({ sampleRate: 16000, numThreads: 1, provider: 'cpu', sileroVad: { model: file('ears', 'silero_vad.onnx'), threshold: 0.5, minSpeechDuration: 0.2, minSilenceDuration: 0.5, maxSpeechDuration: 20, windowSize: 512 } }, 60);
}
// Everything runs in turn. `false`: Electron doesn't allow memory that belongs to the library.
const next = f => { work = work.then(f).catch(e => send({ kind: 'error', text: String(e?.message ?? e) })); };

async function write() { // turns each finished stretch of speech into words
  while (!vad.isEmpty()) {
    const { samples } = vad.front(false); vad.pop();
    const s = ears.createStream(); s.acceptWaveform({ samples, sampleRate: 16000 }); await ears.decodeAsync(s);
    const text = ears.getResult(s).text.trim(); if (/[\p{L}\p{N}]/u.test(text)) send({ kind: 'heard', text });
  }
}
port.on('message', ({ data: m }) => {
  if (m.kind === 'say') next(async () => {
    const a = await voice().generateAsync({ text: m.text, sid: m.voice, speed: m.speed, enableExternalBuffer: false, generationConfig: { sid: m.voice, speed: m.speed, numSteps: 8, silenceScale: 0.2, extra: { lang: m.lang } } });
    send({ kind: 'said', id: m.id, rate: a.sampleRate, samples: a.samples });
  });
  if (m.kind === 'listen') next(() => { hearing(); vad.reset(); spare = new Float32Array(0); on = true; send({ kind: 'ready' }); });
  if (m.kind === 'hear') next(async () => {
    if (!on) return;
    const all = new Float32Array(spare.length + m.samples.length); all.set(spare); all.set(m.samples, spare.length); let i = 0;
    for (; i + 512 <= all.length; i += 512) vad.acceptWaveform(all.slice(i, i + 512));
    spare = all.slice(i);
    if (vad.isDetected()) send({ kind: 'talking' }); // again and again, so a long sentence isn't taken for silence
    await write();
  });
  if (m.kind === 'deaf') next(async () => { if (on) { vad.flush(); await write(); on = false; } send({ kind: 'deaf' }); });
});
