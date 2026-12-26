import { ASL_MODEL_VERSION } from '../config/features.js';
import { khmerLookup } from './recognizerService.js';

const normalize = (text) => String(text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Filter the ASL PoC word list by English gloss, Khmer or note text. `aliases` ({books: 'book'}, from the
 * lexicon index) also finds the gloss a word form points to. Pure. */
export function filterKhmerLabels(entries, { query = '', onlyNotes = false, aliases = {} } = {}) {
  const q = normalize(query);
  const aliasOf = Object.hasOwn(aliases, q) ? aliases[q] : null;
  return entries.filter((entry) => {
    if (onlyNotes && !entry.note) return false;
    if (!q) return true;
    return entry.gloss === aliasOf || normalize(entry.gloss).includes(q) || normalize(entry.km).includes(q) || normalize(entry.note).includes(q);
  });
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok || (response.headers.get('content-type') || '').includes('text/html')) {
    throw new Error(`Missing file: ${url}`);
  }
  return response.json();
}

/** Load labels.json + labels_km.json and refuse them unless they line up exactly. */
export async function loadKhmerLabels() {
  const base = `/models/${ASL_MODEL_VERSION}`;
  const [labels, kmBundle] = await Promise.all([fetchJson(`${base}/labels.json`), fetchJson(`${base}/labels_km.json`)]);
  if (!khmerLookup(labels, kmBundle)) throw new Error('The Khmer word list does not match the model labels.');
  return kmBundle.labels;
}
