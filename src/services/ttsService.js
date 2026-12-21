/** Text-to-speech with the device's own voices. Offline availability depends on the device. */
const synth = () => (typeof window !== 'undefined' ? window.speechSynthesis : undefined);

/** Voices can arrive late, so wait briefly for `voiceschanged`. */
export function listVoices(timeoutMs = 1500) {
  const engine = synth();
  if (!engine) return Promise.resolve([]);
  const voices = engine.getVoices();
  if (voices.length) return Promise.resolve(voices);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      engine.removeEventListener('voiceschanged', done);
      resolve(engine.getVoices());
    };
    const timer = setTimeout(done, timeoutMs);
    engine.addEventListener('voiceschanged', done);
  });
}

/** Prefer an on-device voice: some browser voices send the text to an online service. */
export function pickVoice(voices, lang) {
  const base = lang.split('-')[0].toLowerCase();
  const matches = voices.filter((voice) => voice.lang.toLowerCase().replace('_', '-').split('-')[0] === base);
  return matches.find((voice) => voice.localService) || null;
}

export async function speak(text, { lang = 'en-US', rate = 1 } = {}) {
  const voice = pickVoice(await listVoices(), lang);
  if (!voice) {
    const error = new Error('No on-device voice is available for this language.');
    error.code = 'VOICE_NOT_AVAILABLE';
    throw error;
  }
  stopSpeaking();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  utterance.rate = rate;
  synth().speak(utterance);
}

export function stopSpeaking() {
  synth()?.cancel();
}
