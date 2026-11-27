/**
 * Draft SignBridge phrase catalogue.
 *
 * IMPORTANT:
 * - These English/Khmer strings and intended meanings are draft content. They
 *   are not validated Cambodian Sign Language translations.
 * - `id` values are stable identifiers. Do not renumber or reuse them when
 *   adding/removing phrases; media and model class mappings depend on them.
 * - `reviewStatus` is `draft` until a fluent Cambodian Deaf signer and relevant
 *   language expert have reviewed the phrase and its sign equivalent.
 * - `media.audio` and `media.signVideo` must point to same-origin local files
 *   that have documented consent for the intended use. Keep them `null` when
 *   the asset does not exist.
 */

export const PHRASE_DATA_VERSION = '2026-11-21.draft.1';

export const PHRASE_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'social', label: 'Social' }),
  Object.freeze({ id: 'help', label: 'Help' }),
  Object.freeze({ id: 'directions', label: 'Directions' }),
  Object.freeze({ id: 'shopping', label: 'Shopping' }),
  Object.freeze({ id: 'travel', label: 'Travel' }),
]);

function draftPhrase(id, en, km, categoryId, intent, color) {
  return Object.freeze({
    id,
    en,
    km,
    categoryId,
    intent,
    color,
    reviewStatus: 'draft',
    media: Object.freeze({
      audio: null,
      signVideo: null,
    }),
  });
}

export const PHRASES = Object.freeze([
  draftPhrase('hello', 'Hello', 'សួស្តី', 'social', 'Greeting', 'mint'),
  draftPhrase('excuse', 'Excuse me', 'សូមទោស', 'social', 'Get attention', 'blue'),
  draftPhrase('thanks', 'Thank you', 'អរគុណ', 'social', 'Gratitude', 'mint'),
  draftPhrase('sorry', 'I am sorry', 'សុំទោស', 'social', 'Apology', 'peach'),
  draftPhrase('help', 'I need help', 'ខ្ញុំត្រូវការជំនួយ', 'help', 'Request assistance', 'peach'),
  draftPhrase('understand', "I don't understand", 'ខ្ញុំមិនយល់ទេ', 'help', 'Clarification', 'blue'),
  draftPhrase('repeat', 'Please repeat slowly', 'សូមនិយាយម្ដងទៀតយឺតៗ', 'help', 'Clarification', 'blue'),
  draftPhrase('write', 'Please write it down', 'សូមសរសេរឲ្យខ្ញុំផង', 'help', 'Clarification', 'mint'),
  draftPhrase('hospital', 'Where is the hospital?', 'មន្ទីរពេទ្យនៅឯណា?', 'directions', 'Find a place', 'peach'),
  draftPhrase('bus', 'Where is the bus stop?', 'ចំណតឡានក្រុងនៅឯណា?', 'directions', 'Find a place', 'blue'),
  draftPhrase('toilet', 'Where is the toilet?', 'បន្ទប់ទឹកនៅឯណា?', 'directions', 'Find a place', 'mint'),
  draftPhrase('straight', 'Go straight', 'ទៅត្រង់', 'directions', 'Direction', 'blue'),
  draftPhrase('left', 'Turn left', 'បត់ឆ្វេង', 'directions', 'Direction', 'mint'),
  draftPhrase('right', 'Turn right', 'បត់ស្តាំ', 'directions', 'Direction', 'peach'),
  draftPhrase('price', 'How much is this?', 'តើនេះថ្លៃប៉ុន្មាន?', 'shopping', 'Ask a price', 'mint'),
  draftPhrase('choose', 'I want this one', 'ខ្ញុំចង់បានមួយនេះ', 'shopping', 'Choose an item', 'blue'),
  draftPhrase('stop', 'Please stop here', 'សូមឈប់នៅទីនេះ', 'travel', 'Transport', 'peach'),
  draftPhrase('lost', 'I am lost', 'ខ្ញុំវង្វេងផ្លូវ', 'travel', 'Request assistance', 'blue'),
  draftPhrase('family', 'Please contact my family', 'សូមទាក់ទងគ្រួសារខ្ញុំ', 'help', 'Urgent assistance', 'mint'),
  draftPhrase('doctor', 'I need a doctor', 'ខ្ញុំត្រូវការគ្រូពេទ្យ', 'help', 'Health assistance', 'peach'),
]);

export const DEFAULT_PHRASE_ID = 'help';
