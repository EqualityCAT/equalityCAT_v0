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
- **Live transcript (ASL):** sign to the webcam and recognised words appear as running text (see "Live ASL transcript" below).
- Everything runs in the browser. Trained from scratch on WLASL2000 only. Measured on WLASL2000 test: 45.4% top-1, 78.0% top-5 (2,878 clips). See `public/models/asl-wlasl2000-v2/MODEL_CARD.md`.
- Only the live transcript uses a rejection threshold (0.42 in `policy.json`, chosen on WLASL validation clips). Upload and record always show five guesses. Switch all ASL features off with `track: 'ksl-draft'` in `src/config/features.js`.
- `npm run dev` and `npm run build` download about 14 MB of MediaPipe models the first time.
- Browsers cannot play many original WLASL files. Convert them first: `python ml/convert_clips.py OUT_DIR clip.mp4`.

Not yet implemented:
- Trained Cambodian Sign Language recognition model.
- Signer-independent model evaluation.
- Calibrated confidence or unknown-sign rejection (the live transcript's threshold is a validation-chosen softmax cut-off, not calibrated confidence).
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

## Live ASL transcript

Sign to your webcam and each recognised American Sign Language word is added to a running English transcript, with a draft Khmer word under it. ASL proof of concept only, not Cambodian Sign Language.

1. Run `npm run dev` and open `http://localhost:5173/` in Chrome or Edge. Use `localhost`, not the network address: the browser only allows the camera on `localhost` or HTTPS.
2. Open **Sign to Khmer** and choose **Live transcript (ASL)**.
3. Press **Start camera** and allow camera access. Wait until the status line under the video says "Waiting for your hands".
4. Sign **one word at a time**, upper body and both hands in view. Between words, lower your hands out of view or hold them still for about half a second. The status line shows "Signing…" while a sign is being captured.
5. After each sign:
   - the top 3 guesses appear with their scores;
   - the word is added to the transcript only if the top score is at least 42 %; otherwise you see "Not sure: try again";
   - holding a sign does not add the same word twice.
6. **Undo** removes the last word, **Clear** empties the transcript, **Show landmarks** turns the hand and body overlay on or off. **Stop camera** turns the camera off.

No webcam? Press **Test with a video file** and pick a short clip of one or more signs. It plays at half speed through the same recognition path.

Good to know:
- Video never leaves the browser; frames are dropped after tracking and nothing is saved.
- Expect mistakes. Even above the threshold, about 40 % of words were wrong on WLASL validation clips, and webcam signing has not been measured yet.
- The model knows 2,000 single signs (see the ASL word list page), not sentences or fingerspelling.
- Each sign prints a line starting with `ASL PoC live segment` in the browser console (F12). Copy those lines when reporting a problem.
- To recompute the threshold (needs the local WLASL videos): `python ml/choose_threshold.py --target-precision 0.6`.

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
