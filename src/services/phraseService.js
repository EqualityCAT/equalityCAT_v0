import {
  DEFAULT_PHRASE_ID,
  PHRASES,
  PHRASE_CATEGORIES,
} from '../data/phrases.js';

export const ALL_CATEGORY_ID = 'all';

export function getAllPhrases() {
  return PHRASES;
}

export function getPhraseById(id) {
  return PHRASES.find((phrase) => phrase.id === id) || null;
}

export function getPhrasesByIds(ids) {
  return ids.map((id) => getPhraseById(id)).filter(Boolean);
}

export function getDefaultPhrase() {
  return getPhraseById(DEFAULT_PHRASE_ID) || PHRASES[0] || null;
}

export function getCategoryLabel(categoryId) {
  return PHRASE_CATEGORIES.find((category) => category.id === categoryId)?.label || categoryId;
}

export function getCategoryFilters() {
  return [
    { id: ALL_CATEGORY_ID, label: 'All' },
    ...PHRASE_CATEGORIES,
  ];
}

export function normalizeSearchText(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function filterPhrases({
  query = '',
  categoryId = ALL_CATEGORY_ID,
  onlyFavorites = false,
  favorites = [],
} = {}) {
  const needle = normalizeSearchText(query);
  const favoriteIds = new Set(favorites);

  return PHRASES.filter((phrase) => {
    if (categoryId !== ALL_CATEGORY_ID && phrase.categoryId !== categoryId) return false;
    if (onlyFavorites && !favoriteIds.has(phrase.id)) return false;
    if (!needle) return true;

    return [
      phrase.en,
      phrase.km,
      phrase.intent,
      getCategoryLabel(phrase.categoryId),
    ].some((value) => normalizeSearchText(value).includes(needle));
  });
}

export function findExactPhrase(input) {
  const value = String(input ?? '').trim();
  if (!value) return null;

  const normalized = normalizeSearchText(value);
  return PHRASES.find((phrase) => (
    normalizeSearchText(phrase.id) === normalized
    || normalizeSearchText(phrase.en) === normalized
    || normalizeSearchText(phrase.km) === normalized
  )) || null;
}

export function hasAudio(phrase) {
  return Boolean(phrase?.media?.audio);
}

export function hasSignVideo(phrase) {
  return Boolean(phrase?.media?.signVideo);
}

export function isCommunityReviewed(phrase) {
  return phrase?.reviewStatus === 'community-reviewed';
}

export function getMediaReadinessSummary() {
  return PHRASES.reduce((summary, phrase) => {
    summary.total += 1;
    if (hasAudio(phrase)) summary.withAudio += 1;
    if (hasSignVideo(phrase)) summary.withSignVideo += 1;
    if (isCommunityReviewed(phrase)) summary.reviewed += 1;
    return summary;
  }, {
    total: 0,
    withAudio: 0,
    withSignVideo: 0,
    reviewed: 0,
  });
}
