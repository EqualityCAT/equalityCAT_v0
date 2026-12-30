// Live ASL PoC transcript: which recognised signs become words. Pure, immutable updates.

export const EMPTY_TRANSCRIPT = Object.freeze({ words: [], last: null });

/** Don't add the same word twice when its segments are this close (a held or split sign). */
export const REPEAT_WINDOW_MS = 1200;

/**
 * Add one recognition result. `top` is sorted [{gloss, km, prob}], `threshold` comes from policy.json
 * (chosen on the validation split). Returns the new transcript; `last.status` says what happened:
 * 'added' | 'unsure' (top score below threshold) | 'repeat' (same word right after itself).
 */
export function addResult(transcript, { top, startMs, endMs }, threshold) {
  const best = top?.[0];
  if (!best) return transcript;
  const last = { top: top.slice(0, 3), startMs, endMs };
  if (!(best.prob >= threshold)) return { ...transcript, last: { ...last, status: 'unsure' } };
  const previous = transcript.words.at(-1);
  if (previous && previous.gloss === best.gloss && startMs - previous.endMs < REPEAT_WINDOW_MS) {
    // extend the existing word instead of repeating it
    const words = [...transcript.words.slice(0, -1), { ...previous, endMs }];
    return { words, last: { ...last, status: 'repeat' } };
  }
  const word = { gloss: best.gloss, km: best.km ?? null, prob: best.prob, startMs, endMs };
  return { words: [...transcript.words, word], last: { ...last, status: 'added' } };
}

export function undoWord(transcript) {
  if (!transcript.words.length) return transcript;
  return { ...transcript, words: transcript.words.slice(0, -1) };
}

export function clearTranscript() {
  return EMPTY_TRANSCRIPT;
}

/** Plain-text transcript, English glosses in capitals as ASL glosses are written. */
export function transcriptText(transcript) {
  return transcript.words.map((w) => w.gloss.toUpperCase()).join(' ');
}
