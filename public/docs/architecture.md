# SignBridge — Architecture and Data Notes

This note describes the **current** prototype and the boundary between working code and planned research. It is not a model card and does not report model metrics.

## Current architecture

- React 18 + Vite client-only application.
- No backend, database, trained KSL model, or validated signer dataset in this repository.
- An ASL proof-of-concept recogniser runs in the browser (MediaPipe landmarks, then an ONNX model). See `/models/asl-wlasl2000-v2/MODEL_CARD.md`.
- Camera preview and single-frame capture run locally through `getUserMedia` and a canvas.
- Phrase content is a draft catalogue with stable IDs.
- Khmer-to-sign is a phrase picker and media slot; approved sign videos are not bundled yet.
- A basic service worker caches the app shell and local docs after the first online visit.

```text
src/
├── App.jsx                    # App shell, screens, UI state
├── data/phrases.js            # Draft phrase catalogue and categories
├── hooks/usePersistentBoolean.js
├── services/
│   ├── audioService.js        # Local-only audio playback helper
│   ├── cameraService.js       # Camera start/stop and track cleanup
│   └── phraseService.js       # Lookup, search, filtering, media readiness
└── utils/clipboard.js
```

## Phrase data contract

Each phrase has:

```js
{
  id: 'help',                    // stable identifier, never reuse
  en: 'I need help',
  km: 'ខ្ញុំត្រូវការជំនួយ',
  categoryId: 'help',
  intent: 'Request assistance',
  color: 'peach',
  reviewStatus: 'draft',         // or 'community-reviewed'
  media: {
    audio: null,                 // e.g. '/audio/help_001.mp3'
    signVideo: null,             // e.g. '/videos/help_001.mp4'
  },
}
```

Rules:

- Keep `id` stable. Future model class-index mappings and media filenames must reference these IDs, not array positions.
- Keep `reviewStatus: 'draft'` until a fluent Cambodian Deaf signer and relevant language expert review the phrase and its sign equivalent.
- Keep media paths `null` until a consented, reviewed, same-origin local file exists.
- Media paths must be local same-origin paths. Do not use a CDN for core phrase media.
- Do not add a model confidence score to the UI until a trained model and a validation-derived calibration/rejection policy exist.

## Camera and audio

`cameraService.js` centralizes `getUserMedia` constraints, permission errors, and track cleanup. `SignToKhmer` stops all tracks when the camera is stopped, the user leaves the screen, or the component unmounts.

`audioService.js` plays only a same-origin local file. It never synthesizes speech or falls back to a remote service. If no audio file exists, the UI says so.

## Simulated recognition result

The Sign-to-Khmer screen still uses a clearly labelled sample result. It is not inference. It shows no confidence percentage because no trained model is connected. The sample phrase is read from the draft catalogue so the UI and data stay consistent.

## Planned KSL recognition pipeline (not implemented)

1. Obtain camera frames locally.
2. Extract the same landmarks/features used during training.
3. Normalize with the exact versioned training-time procedure.
4. Assemble a temporal sequence (compare 32, 40, and 48 frames during research; do not hard-code a winner).
5. Run the model locally.
6. Map class IDs to stable phrase IDs.
7. Apply a validation-derived rejection/uncertainty policy.
8. Show Khmer output only for supported phrase IDs.

No part of this pipeline should be described as integrated until the model, preprocessing, conversion, parity checks, and error states are verified.

## Offline status

The service worker caches the app shell, manifest, app mark, and local Markdown docs. ASL PoC files are cached only after they are used online. Approved phrase videos/audio are not packaged. Settings shows the current app-shell cache and phrase-media readiness so the prototype does not imply that a complete offline package exists.

## Testing

```bash
npm test
npm run build
```

The unit tests cover phrase IDs, required fields, category validity, search/filter behavior, exact matching, and media-readiness reporting. They also check ASL features and model output against Python. They do not test camera hardware, video playback, or offline airplane-mode behavior.
