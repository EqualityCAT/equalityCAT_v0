import { ASL_LEXICON_VERSION } from '../config/features.js';
import { isValidClip } from '../utils/skeleton.js';

const BASE = `/lexicon/${ASL_LEXICON_VERSION}`;

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok || (response.headers.get('content-type') || '').includes('text/html')) {
    throw new Error(`Missing sign animation file: ${url.split('/').pop()}`);
  }
  return response.json();
}

let indexLoad = null;

/** index.json of the ASL PoC sign lexicon. Rejects (and can be retried) if it is missing. */
export function loadLexiconIndex() {
  if (!indexLoad) {
    indexLoad = fetchJson(`${BASE}/index.json`);
    indexLoad.catch(() => { indexLoad = null; });
  }
  return indexLoad;
}

/** Lexicon gloss for a word: the gloss itself, or the one an alias points to (books -> book). Null if none. */
export function resolveGloss(index, word) {
  const key = String(word ?? '').trim().toLowerCase();
  if (index?.glosses?.[key]) return key;
  const target = index?.aliases?.[key];
  return target && index.glosses?.[target] ? target : null;
}

const clips = new Map();

/** One sign's landmark clip, loaded only when asked for and kept for the session. */
export async function loadSignClip(gloss) {
  if (clips.has(gloss)) return clips.get(gloss);
  const index = await loadLexiconIndex();
  const key = resolveGloss(index, gloss);
  if (!key) throw new Error(`No animation for "${gloss}" yet.`);
  if (clips.has(key)) return clips.get(key);
  const entry = index.glosses[key];
  const clip = await fetchJson(`${BASE}/${entry.file}`);
  if (!isValidClip(clip)) throw new Error(`The animation file for "${gloss}" is damaged.`);
  clips.set(key, clip);
  return clip;
}
