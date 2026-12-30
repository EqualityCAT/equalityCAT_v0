# AGENTS.md — SignBridge Cambodia

This file gives coding agents the project context, non-negotiable constraints, implementation conventions, and validation steps. Read it before modifying the codebase.

## 1. Project mission

**SignBridge Cambodia** is an offline-first, phrase-level communication assistant concept for Cambodian Sign Language (CSL/KSL). It is intended to help Deaf Cambodians communicate with hearing members of the public.

The planned two-way workflow is:

1. **Sign to Khmer:** camera video → local hand/body landmark extraction → temporal recognition model → supported phrase ID → Khmer text and locally stored Khmer audio.
2. **Khmer to Sign:** hearing user selects or enters a supported phrase → local phrase matching → community-approved Cambodian Sign Language video.

The main proposed research contribution is **signer-independent recognition**: evaluate the model on signers whose recordings are completely excluded from training, validation, preprocessing-statistic fitting, threshold selection, and model selection.

This is a limited-vocabulary prototype, not an unrestricted sign-language translator and not a replacement for qualified interpreters.

## 2. Product and research guardrails

Follow these rules in every change:

- Never describe a simulated result as a real AI prediction.
- Never invent model accuracy, latency, dataset size, user testing, partnerships, or deployment results. Mark targets as targets and measured values as measured results with test conditions.
- Do not claim SignBridge is Cambodia's first KSL/CSL dictionary, recognition model, or two-way translation system. Existing Cambodian learning resources and recognition/translation research exist.
- Do not treat American Sign Language (ASL) labels, videos, or datasets as Cambodian Sign Language ground truth. KSL/CSL phrase meanings, variants, and labels need review by fluent Cambodian Deaf signers and relevant language experts.
- The current phrase strings in `src/App.jsx` are draft UI content. Do not present their sign equivalents as validated until they have been reviewed.
- Do not create or use signer videos without informed consent and clear permission for the intended use (collection, training, validation, demo, publication, and distribution as applicable).
- Do not upload camera frames or raw signing videos by default. Prefer local processing and minimize retention. Any cloud use must be explicit, consented, access-controlled, and documented.
- The app must remain useful with its core phrase resources available offline. Do not introduce runtime CDN or cloud inference dependencies for core recognition.
- Do not silently fall back to a simulated prediction when a real model is unavailable. Clearly label demo/mock mode in the UI.
- Do not describe the app as suitable for legal, medical, emergency, or other high-stakes interpretation. It is a basic phrase-level support tool.

## 2a. ASL proof-of-concept track

While KSL/CSL data is unavailable, the team is building an American Sign Language (ASL) proof of concept on branch `feat/asl-poc`. Plan: `docs/ROADMAP_ASL_POC.md`. Decisions: `docs/decisions.md`. Every rule in section 2 still applies. This section only adds the exceptions below, and only for the ASL track.

- **ASL only when labelled ASL.** Models and lexicons trained or built from WLASL are allowed only when labelled "ASL" in the UI (badge and page copy), docs and model card. Never present ASL output as KSL/CSL or Khmer, and never map ASL glosses to KSL phrase IDs or `phrases.js` sign content.
- **Switchable track.** The ASL features sit behind `src/config/features.js` (`track: 'asl-poc' | 'ksl-draft'`). The KSL draft content and phrase picker stay unchanged; in the ASL track the Khmer to Sign and Phrasebook pages are hidden (`KSL_PHRASE_PAGES`), not removed.
- **Device voice allowed.** Browser `speechSynthesis` text-to-speech is allowed when labelled "device voice", with the note that offline availability depends on the device. It lives in `src/services/ttsService.js`; `audioService.js` stays local-file playback only. Reviewed, pre-recorded Khmer audio remains the goal for KSL phrases.
- **Build-time ML artifacts allowed.** ONNX models, labels, preprocessing and policy files, parity fixtures and lexicon clips produced in Colab may be committed under `public/models/<version>/` and `public/lexicon/<version>/`. Each bundle needs a model card or README with its data source, license (WLASL: academic, non-commercial use only), measured metrics and their test conditions, and the note that WLASL splits are not strictly signer-independent. WLASL results are not evidence for KSL performance or for the signer-independent claim in section 1.
- **ASL output is English glosses, not phrase IDs.** For the ASL model, steps 6 and 8 of the section 6 pipeline contract ("map to a stable phrase ID", "show Khmer output only") become: map the class index to an English gloss through the versioned `labels.json`, and label the output "ASL PoC (English gloss)". The sequence length comes from the bundle's `preprocessing.json` (64 for `asl-wlasl2000-v2`), not a hard-coded JS constant. The 32/40/48-frame comparison in section 6 still applies to the future KSL model.
- **Probabilities are not confidence.** A WLASL softmax probability is not a calibrated confidence. Any rejection threshold is chosen on the validation split only and recorded in `policy.json`.
- **No cloud for core features.** Landmarks, recognition and text-to-sign run in the browser with self-hosted assets (no runtime CDN). Camera frames and videos stay on the device. An optional local companion backend (roadmap Phase 7) is off by default behind `features.backend`, shows a visible "uses local server" notice, and makes no third-party cloud calls.
- **No source signer video.** Lexicon clips derived from WLASL are shown only as a skeleton or avatar animation, never as the original signer's video.

## 3. Current repository facts

This is a small React + Vite JavaScript prototype. There is currently no backend, no database server, no trained KSL recognition model, and no validated signer dataset in this repository. An ASL proof-of-concept model is included (section 2a).

### Implemented in the current source

- Responsive React interface and navigation.
- Overview/home screen.
- Sign-to-Khmer screen with browser camera preview via `getUserMedia`, start/stop controls, and track cleanup.
- Local capture of a **single still frame** through a canvas.
- A clearly labelled simulated sample recognition result. It is not model inference and shows no confidence percentage.
- Khmer-to-sign phrase selection interface.
- A 20-item draft phrase catalogue in `src/data/phrases.js` with stable IDs, categories, `reviewStatus: 'draft'`, and nullable local media paths.
- Phrase search/filter/lookup helpers in `src/services/phraseService.js`, with Node unit tests.
- Phrasebook search, categories, and favorites stored in `localStorage`.
- Help/document page linking to local Markdown notes, including `public/docs/architecture.md`.
- Larger-text and higher-contrast UI settings persisted in `localStorage`.
- Online/offline connectivity indicator and phrase-media readiness reporting.
- A basic hand-written service worker that caches the app shell, local docs, and same-origin GET resources after they are requested.
- A React error boundary in `src/main.jsx`.
- ASL PoC on the Sign page: uploaded or recorded clip → MediaPipe landmarks → SignNet (ONNX, in the browser) → top-5 English glosses → device voice. A third mode, **Live transcript (ASL)**, tracks the camera continuously, cuts it into single signs (`src/utils/signSegmenter.js`) and adds a word only when the top score reaches the val-chosen threshold in `policy.json` (0.42), otherwise shows "not sure" (`src/components/AslLiveTranscript.jsx`, `src/hooks/useAslLiveTranscript.js`, `src/utils/transcript.js`, `src/utils/landmarkOverlay.js`, `src/services/policyService.js`). The upload and record modes still have no rejection. Code: `src/hooks/useAslRecognition.js`, `src/services/{landmark,sequence,recognizer,tts}Service.js`, `src/workers/landmarkWorker.js` (pose and hand tracking in two Web Workers, tracked during camera recording), `src/utils/featurize.js`. Each recognition prints a step-timing table to the browser console. The ASL word list can play a skeleton animation for glosses in the landmark lexicon `public/lexicon/asl-wlasl-v1/` (all 2,000 glosses; `src/components/SkeletonPlayer.jsx`, `src/services/lexiconService.js`, `src/utils/skeleton.js`, built by `ml/build_asl_lexicon.py`).

### Not implemented / must not be claimed as completed

- A trained TCN, GRU, LSTM, or other KSL recognition model.
- Signer-independent model evaluation.
- Confidence calibration or unknown-sign rejection backed by a trained model.
- Approved KSL/CSL videos for all phrase IDs.
- Community-reviewed phrase/sign mappings.
- Bundled, reviewed Khmer speech recordings for all phrases.
- Full first-launch offline package containing model, MediaPipe assets, all videos/audio, and documents.
- Native Android APK.
- Unrestricted Khmer speech recognition or arbitrary sentence-to-sign translation.

### Important source-level behavior

- `src/App.jsx` contains the app shell and screen components. Reusable phrase data lives in `src/data/phrases.js`; phrase search/filtering lives in `src/services/phraseService.js`.
- `SignToKhmer` uses `src/services/cameraService.js` to start/stop the camera, captures one still frame, and exposes a demo action. The demo action is simulated and shows no confidence score.
- `KhmerToSign` is phrase-based. It reads `phrase.media.signVideo` and renders a local player only when a path exists; no approved videos are bundled yet.
- `DocumentsPage` links to `public/docs/user-guide.md`, `public/docs/research-notes.md`, and `public/docs/architecture.md`; the privacy card remains a placeholder.
- `SettingsPage` reports browser connectivity, app-shell cache groups, phrase-media readiness, phrase review status, and camera readiness. These indicators do not prove that the AI model or every media asset is available offline.
- Favorites use `localStorage` key `sb-favorites`; accessibility settings use `sb-large-text` and `sb-high-contrast`.
- `src/main.jsx` registers `/service-worker.js` only in production and wraps the app in an error boundary.
- `public/service-worker.js` is a basic cache-first/runtime-caching implementation that precaches the app shell and docs. It is not a complete asset-packaging or model-versioning strategy.

## 4. Repository layout

```text
signbridge-cambodia/
├── AGENTS.md                    # This file: instructions for coding agents
├── README.md                    # Human-facing project overview and setup
├── TROUBLESHOOTING.md           # Blank page / local dev troubleshooting
├── index.html                   # Vite HTML entry point
├── package.json                 # npm scripts and dependencies
├── vite.config.js               # Vite React configuration
├── public/
│   ├── manifest.webmanifest     # PWA manifest
│   ├── signbridge-mark.svg      # App mark
│   ├── service-worker.js        # Basic app-shell/doc cache
│   └── docs/
│       ├── architecture.md
│       ├── user-guide.md
│       └── research-notes.md
├── src/
│   ├── data/
│   │   └── phrases.js           # Draft catalogue, stable IDs, media slots
│   ├── hooks/
│   │   └── usePersistentBoolean.js
│   ├── services/
│   │   ├── audioService.js
│   │   ├── cameraService.js
│   │   └── phraseService.js
│   ├── utils/
│   │   └── clipboard.js
│   ├── main.jsx                 # React mount, error boundary, SW registration
│   ├── App.jsx                  # App shell and screens
│   └── styles.css               # Responsive visual system
└── tests/
    └── phraseService.test.js
```

## 5. Development environment and commands

Requirements: Node.js 20 or newer is recommended; npm is used for package management.

Run from the directory containing `package.json`:

```bash
npm install
npm run dev
```

Run the phrase data/service tests:

```bash
npm test
```

Create a production build:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

The current package scripts are `dev`, `build`, `preview`, and `test`. There is still no lint or type-check script. Do not claim tests passed unless they were actually run. Camera access normally requires `localhost` or HTTPS and user permission.

## 6. Recommended architecture for the real recognition pipeline

Keep the AI pipeline isolated from screen components. Prefer small, testable modules, for example:

```text
src/
├── components/
├── pages/
├── data/
│   └── phrases.js
├── services/
│   ├── cameraService.js
│   ├── landmarkService.js
│   ├── sequenceService.js
│   ├── recognizerService.js
│   ├── phraseService.js
│   └── audioService.js
└── utils/
    └── normalization.js

public/
├── models/<model-version>/
├── mediapipe/<version>/
├── phrases/<version>/
├── audio/<phrase-id>.mp3
└── videos/<phrase-id>.mp4
```

This is a recommended future structure, not the current repository structure. Avoid a large, risky rewrite. Refactor incrementally when a feature requires it.

### Recognition pipeline contract

Use a consistent pipeline:

1. Obtain camera frames locally.
2. Extract the same landmarks and features used during model training.
3. Normalize using the exact, versioned training-time procedure.
4. Assemble a temporal sequence (the initial research experiment may compare 32, 40, and 48 frames; do not hard-code a value before validating it).
5. Run the model locally in the browser or on-device.
6. Map the predicted class ID to a stable phrase ID.
7. Apply a validation-derived rejection/uncertainty policy.
8. Show Khmer output only for supported phrase IDs; otherwise ask the user to repeat or choose a phrase manually.

Keep the model interface independent of the UI, for example:

```js
// Suggested API; implement only when the actual model and preprocessing are ready.
await recognizer.load();
const result = await recognizer.predict(sequence);
// result should identify phraseId, score/probabilities, and modelVersion.
```

Do not make the UI depend on an unversioned array position. Store stable `phraseId` values and keep the training class-index-to-phrase-ID mapping in a versioned file.

### Model selection guidance

- Build a reproducible baseline first (GRU or LSTM) and compare it with a compact Temporal Convolutional Network (TCN).
- Use identical participant-disjoint data splits and preprocessing for model comparisons.
- Treat TCN as a candidate, not an already proven winner. Choose based on held-out-signer macro-F1, per-class recall, latency, memory/model size, and browser export compatibility.
- A 3D video model such as R3D-18 can be considered as a research comparison if compute and data allow; it is not the first deployment choice for this prototype.
- Do not assume every Keras model converts to the same TensorFlow.js model type. Verify the converter output and pair it with the correct TF.js loader (`loadLayersModel` or `loadGraphModel`). Test numerical parity between Python and browser predictions.
- Avoid adding a heavyweight model or dependency until there is an experiment or concrete product requirement supporting it.

### Signer-independent evaluation rules

- Split by signer, not by randomly splitting clips.
- Keep every final-test signer completely out of training, validation, augmentation design, normalization-statistic fitting, threshold selection, and model selection.
- Report the number of signers and clips in every split.
- Report macro-F1, per-class precision/recall, confusion matrix, and each test signer's result. Add confidence intervals where the sample size permits.
- Report false acceptance and rejection behavior for unknown/unclear signing; a softmax maximum is not automatically a calibrated confidence score.
- State limitations if the number of held-out signers is small.

## 7. Offline-first requirements

The current service worker is only a basic app-shell cache. Full offline capability is not yet established.

For any change advertised as offline:

- Bundle or pre-cache all required same-origin files: JS/CSS, model files, MediaPipe WASM/task assets, phrase metadata, approved audio/video, and documents.
- Do not load runtime scripts, model weights, fonts, audio, or videos from a CDN for core features.
- Version model assets and cache names; avoid deleting the last working model before an update is verified.
- Handle missing/corrupt model files with a clear user-facing state and a retry/update path.
- Consider storage quotas and large video files. Show download/package readiness rather than just `navigator.onLine`.
- Test a cold start and a reload in airplane mode after the resources are installed. A first PWA installation generally requires an initial online visit; first-launch offline requires prepackaged local installation such as an APK or equivalent.
- Do not claim camera access will work in every browser context. Camera access requires a supported secure context (normally HTTPS or localhost) and permission.

## 8. UI, accessibility, and code quality rules

- Preserve the current calm, accessible visual identity and responsive layout unless a redesign is requested.
- Prioritize mobile use, large touch targets, readable Khmer typography, clear status messages, and simple two-way navigation.
- Use semantic HTML, keyboard-accessible controls, visible focus states, meaningful labels, and ARIA only where needed.
- Do not communicate important status through color alone. Provide text labels for online/offline, camera, model readiness, and recognition uncertainty.
- Respect larger-text and high-contrast preferences across new components.
- Stop camera tracks when leaving the camera screen, stopping capture, or unmounting. Avoid leaked streams and duplicate animation loops.
- Do not save raw camera frames or videos unless the user explicitly initiates the action and the privacy behavior is explained.
- Prefer existing dependencies (`react`, `react-dom`, `lucide-react`, Vite) until a new dependency is justified.
- Keep changes focused. Do not rewrite all of `App.jsx` or `styles.css` when a small isolated module will solve the task.
- Keep reusable data (phrase IDs, categories, media references) separate from presentation as the codebase grows.
- Do not add secrets, credentials, private signer data, or API keys to the repository.

## 9. Suggested implementation order

1. **Stabilize the app:** verify install/build, remove console errors, and keep the prototype honest about simulated functions.
2. **Normalize phrase data:** move draft phrase data into a structured module with stable IDs, language fields, review status, and optional local asset paths.
3. **Validate content:** work with fluent Deaf signers and experts to review phrase intent, Khmer wording, sign variants, and response videos.
4. **Build recording/landmark pipeline:** capture temporal sequences; document feature shape and normalization version.
5. **Create the dataset and baseline:** consent, annotation, signer-disjoint splits, GRU/LSTM baseline.
6. **Compare TCN:** same split, same features, report metrics and deployment footprint.
7. **Integrate browser inference:** convert and test the selected model; replace simulated output only after parity and error handling are verified.
8. **Add real media assets:** reviewed Khmer audio and sign videos mapped by stable phrase IDs.
9. **Complete offline package:** cache/bundle all assets and pass airplane-mode tests.
10. **Usability evaluation:** test task completion and comprehension with consenting Deaf participants; do not infer acceptance from developer testing alone.

## 10. Definition of done for coding-agent tasks

Before marking a task complete:

- Run `npm test` and `npm run build` when dependencies are available.
- Manually test the affected screen at desktop and mobile widths where possible.
- Test keyboard access and basic accessibility for new controls.
- Test camera start/stop and confirm all media tracks are stopped on exit if camera code changed.
- If offline behavior changed, test the production build after a first online cache and then in airplane mode.
- Check browser console and terminal for errors.
- Update `README.md`, user docs, and/or this file when setup, architecture, behavior, or limitations change.
- In your final response, list files changed, commands/tests run and their actual results, what remains simulated/unverified, and the next recommended task.

## 11. Agent behavior

When working in this repository:

1. Read this file and inspect the actual files before editing.
2. State assumptions if information is missing; do not fabricate KSL facts or model metrics.
3. Prefer the smallest complete implementation over speculative scaffolding.
4. Keep changes compatible with the current JavaScript + React + Vite project unless the user asks to migrate it.
5. Do not claim that a feature is integrated merely because placeholder code or an interface exists.
6. Report blockers honestly, including unavailable datasets, missing community validation, model conversion issues, and tests that could not run.
