# SignBridge Cambodia — Interactive React Prototype

A mobile-first, offline-first UI prototype for a Cambodian Sign Language communication assistant.

## Current prototype status

Implemented:
- Responsive dashboard and navigation.
- Sign-to-Khmer page with real browser camera preview, start/stop controls, and local single-frame capture.
- Clearly labelled simulated sample KSL result. It is not model inference.
- Khmer-to-sign phrase picker with 20 draft phrase intents.
- Phrasebook search, categories, and favorites saved in localStorage.
- Structured phrase catalogue in `src/data/phrases.js` with stable IDs, draft review status, categories, and nullable local media paths.
- Search, category, favorite, and exact-match helpers in `src/services/phraseService.js`.
- Help/document center with local Markdown resources, including an architecture/data-contract note.
- Larger-text and higher-contrast settings that persist in localStorage.
- Online/offline status indicator and an app-shell cache status in Settings.
- Basic service worker app-shell caching for the production build, including the local docs.

ASL proof of concept (American Sign Language, **not** Cambodian Sign Language):
- Upload a clip or record with the camera; the app shows its five best English guesses and can speak them with a device voice.
- Everything runs in the browser. Trained from scratch on WLASL2000 only. Measured on WLASL2000 test: 45.4% top-1, 78.0% top-5 (2,878 clips). See `public/models/asl-wlasl2000-v2/MODEL_CARD.md`.
- No rejection threshold yet: it always guesses. Switch it off with `track: 'ksl-draft'` in `src/config/features.js`.
- `npm run dev` and `npm run build` download about 14 MB of MediaPipe models the first time.
- Browsers cannot play many original WLASL files. Convert them first: `python ml/convert_clips.py OUT_DIR clip.mp4`.

Not yet implemented:
- Trained Cambodian Sign Language recognition model.
- Signer-independent model evaluation.
- Calibrated confidence or unknown-sign rejection.
- Approved KSL phrase videos and locally bundled Khmer audio.
- Verified Khmer phrase/sign mappings.
- Full first-launch offline asset package (requires final model and media assets).
- Native Android APK.

All sample phrase text and meanings are draft content and must be reviewed by fluent Cambodian Deaf signers and relevant language experts. No model accuracy, latency, or user-testing result is claimed.

## Run locally

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open the local Vite address shown in the terminal. Camera access works on `localhost` or HTTPS in supported browsers.

## Test, build, and preview

```bash
npm test
npm run build
npm run preview
```

`npm test` covers the phrase catalogue and service, and checks that the JavaScript features and model output match Python. `npm run build` creates the production bundle. Open the preview over localhost/HTTPS once while online to install the service worker and cache the app shell. Then test the application in browser offline mode.

The service worker caches the app shell, local docs, and same-origin resources after they are first requested. It does **not** bundle a recognition model, MediaPipe assets, or approved videos/audio. Before claiming full offline functionality, add those assets and verify every one is available offline. For first-launch offline use, package the resources inside an Android APK or another local installation package.

## Project structure

```text
src/
├── App.jsx                  # App shell and screen components
├── data/
│   └── phrases.js           # Draft phrase catalogue and stable IDs
├── hooks/
│   └── usePersistentBoolean.js
├── services/
│   ├── audioService.js      # Local audio only; never synthesizes or streams
│   ├── cameraService.js     # getUserMedia start/stop and track cleanup
│   └── phraseService.js     # Search, filter, lookup, media readiness
├── utils/
│   └── clipboard.js
├── main.jsx
└── styles.css
tests/
└── phraseService.test.js
public/
├── docs/
│   ├── architecture.md
│   ├── user-guide.md
│   └── research-notes.md
├── manifest.webmanifest
├── service-worker.js
└── signbridge-mark.svg
```

## Phrase data and media rules

- `id` values are stable identifiers. Do not renumber or reuse them; future model class mappings and media filenames depend on them.
- `reviewStatus` stays `draft` until a fluent Cambodian Deaf signer and relevant language expert review the phrase and its sign equivalent.
- `media.audio` and `media.signVideo` stay `null` until a consented, reviewed, same-origin local file exists.
- Do not add a video or audio file and present it as approved without documented consent and community review.
- Do not treat ASL labels, videos, or datasets as Cambodian Sign Language ground truth.

## Privacy notes

The camera page previews video locally and does not upload frames. Frame capture is held in the current browser session only. The sample phrase result is simulated and must not be represented as actual model inference. Settings and favorites are stored in localStorage on this device.

## Important limitations

This is a limited-vocabulary interface prototype, not an unrestricted sign-language translator and not a replacement for qualified interpreters. It is not suitable for legal, medical, emergency, or other high-stakes interpretation.
