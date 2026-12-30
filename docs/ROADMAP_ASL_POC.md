# ASL Proof-of-Concept Roadmap — equalityCAT_v0 (SignBridge Cambodia)

> **Status:** Phase 0 done (2026-12-19). MVP done (2026-12-21): the core of Phases 2-4. Ticked boxes are done; the rest are open.
> **Audience:** Claude Code (and the team). Read `AGENTS.md` first; this roadmap works *within* its rules, and Phase 0 proposes the few amendments it needs.
> **One-line goal:** a browser app that does **ASL sign → English text → voice** and **English text → ASL sign animation** (sign.mt-style dictionary pipeline), as a clearly labelled **ASL proof of concept** while Cambodian Sign Language (KSL) data is unavailable.

---

## 1. What we are building

```mermaid
flowchart LR
  subgraph A[Sign → Text → Voice]
    cam[Camera or uploaded video] --> mp[MediaPipe Tasks JS<br/>Pose + Hands, 65 pts/frame]
    mp --> seq[Sequence capture<br/>≤64 frames]
    seq --> feat[featurize.js<br/>= Python featurize]
    feat --> onnx[ONNX Runtime Web<br/>WLASL Transformer]
    onnx --> top5[Top-5 glosses<br/>+ rejection policy]
    top5 --> tts[Text → voice<br/>speechSynthesis]
  end
  subgraph B[Text → Sign  (sign.mt method)]
    txt[English text] --> norm[Normalize + split sentences]
    norm --> gloss[Text → gloss<br/>lemmatize, drop function words]
    gloss --> lex[Lexicon lookup<br/>WLASL-derived pose clips]
    lex --> concat[Concatenate + smooth transitions]
    concat --> r2d[2D skeleton renderer]
    concat --> r3d[3D avatar<br/>three-vrm + Kalidokit]
  end
```

### The sign.mt pipeline, and what we keep from it
Reference: Moryossef, *sign.mt: Real-Time Multilingual Sign Language Translation Application* (arXiv:2310.05064) and its gloss-based baseline (`spoken-to-signed-translation`).

| sign.mt stage | Our version | Notes |
|---|---|---|
| Text normalization | Light rules in JS (case, punctuation, contractions) | Optional LLM normalization is skipped (cloud) |
| Sentence splitting | `Intl.Segmenter` | Same as sign.mt |
| Text → SignWriting → pose | **Text → gloss → pose (dictionary baseline)** | sign.mt itself falls back to this because its SignWriting→pose model doesn't exist yet. SignWriting display is an *optional* Phase 7 extra |
| Lexicon | **Built by us from WLASL videos** with MediaPipe | No public ASL lexicon exists for the offline baseline (it ships SignSuisse only) |
| Missing words | Fingerspelling **card** (letters shown as text) | No ASL alphabet pose clips yet; flagged as a gap |
| Appearance transfer / anonymization | Skeleton and avatar only, never the WLASL signer's video | Avatar also anonymizes |
| Rendering | 2D skeleton (Phase 5) → 3D avatar (Phase 6) | Pix2Pix human video is out of scope |

---

## 2. Decisions already made (don't re-litigate)

1. **Everything core runs in the browser**: React + Vite (existing), no required backend. This keeps AGENTS.md's offline-first rule and makes Vercel static hosting enough.
2. **Sign → text model** = our own MediaPipe-landmark Transformer trained in Colab on WLASL2000 (`WLASL2000_MediaPipe_Transformer.ipynb`). The old I3D weights plan is dropped (those files were only ImageNet/Kinetics init weights, not WLASL-trained).
3. **Inference runtime** = ONNX Runtime Web (wasm). The model is PyTorch, so ONNX is the most direct export. No TF.js conversion.
4. **Landmarks** = MediaPipe **Tasks** API (`@mediapipe/tasks-vision` in JS, `mediapipe` Tasks in Python). The legacy `mp.solutions.holistic` API is gone from current mediapipe releases.
5. **Text → voice** = browser `speechSynthesis` (device voices), labelled "device voice". Pre-recorded, reviewed Khmer audio stays the long-term goal for KSL phrases.
6. **Design stays the same.** New features reuse the existing layout, styles, accessibility settings and component patterns.
7. **ASL is clearly labelled as ASL** everywhere (badge, page copy, docs). It is never presented as KSL.

---

## 3. Data contracts (must match between Colab and browser)

### 3.1 Landmark layout (recognition), per frame
`float[65][3]` = `(x, y, z)`, NaN when missing:

| Index | Content |
|---|---|
| 0–22 | Pose landmarks 0–22 (face + upper body, no legs) |
| 23–43 | Hand slot "Left" (MediaPipe handedness label) |
| 44–64 | Hand slot "Right" |

Rules (identical in Python and JS):
- Sample frames **before** detection, round landmarks to float16, then run `fix_hands` (each hand goes to the nearest pose wrist) before `featurize` (ADR-009, ADR-010).
- Feed **un-mirrored** frames to MediaPipe. Mirror only the on-screen preview with CSS. Otherwise handedness flips.
- If both detected hands get the same label, the second goes into the other slot.
- `x *= width / height` after detection.
- Uniformly sample to at most `MAX_FRAMES = 64` frames (`linspace(0, T-1, 64).round()`).
- Models: `hand_landmarker.task` (float16), `pose_landmarker_lite.task` (float16); `num_hands=2`; hand detection, presence and tracking confidence = 0.3; VIDEO running mode.

### 3.2 Features
`featurize(x) → float[T][431]`. Exact algorithm is in the notebook's *features* cell: shoulder-centred, shoulder-width-scaled 2D coords (130) + wrist-relative, size-normalized hand shape (84) + first-difference velocities (214) + 3 presence flags. NaN → 0. **The JS port must reproduce this to within 1e-4** (Phase 3 parity test).

### 3.3 Model bundle: `public/models/asl-wlasl2000-v2/` (v1, ISLR-pretrained, was removed 2026-12-25)
```
model.onnx            # input "x" float32 [1, T, 431] + "pad" bool [1, T]; output "logits" [1, 2000]
labels.json           # ["book", "drink", ...]  index = class id (WLASL_v0.3.json order)
preprocessing.json    # {version, max_frames, n_points, feat_dim, mediapipe models + thresholds}
policy.json           # {reject_below_top1_prob, chosen_on: "val", val_metrics...}
parity_fixtures.json  # 3 raw landmark seqs → expected features → expected logits
MODEL_CARD.md         # data, splits, test top-1/top-5, limitations
```

### 3.4 Lexicon bundle (text → sign): `public/lexicon/asl-wlasl-v1/`
```
index.json            # {version, fps, glosses: {"book": {file, frames, source_video_id}}, aliases: {"books": "book"}}
<gloss>.json          # {fps, frames: T, pose_world: [T][33][3], pose: [T][33][3], left: [T][21][3], right: [T][21][3]}
```
Values are rounded to 3 decimals (`pose_world` to 2; ADR-020). Lazy-loaded per gloss and cached by the service worker.

---

## 4. Phases

Each phase ends with: `npm test` + `npm run build` passing, a manual check, docs updated, and a report in the AGENTS.md §10 format. **Stop after each phase for review.**

### Phase 0 — Ground rules and setup
**Goal:** Claude Code knows the project and its rules, and the team approves the ASL-track amendments.
- [x] Create `CLAUDE.md` containing `@AGENTS.md` and `@docs/ROADMAP_ASL_POC.md` (Claude Code loads CLAUDE.md automatically; importing AGENTS.md there guarantees its rules are always in context).
- [x] Add this file as `docs/ROADMAP_ASL_POC.md`; create `docs/decisions.md` (short ADR log, seeded with §2).
- [x] **Propose (show diff, don't apply until approved)** an "ASL proof-of-concept track" section in AGENTS.md that:
  - allows ASL (WLASL) models and lexicons **only when labelled ASL**, and keeps every KSL rule;
  - allows `speechSynthesis` TTS when labelled "device voice", replacing "never synthesizes";
  - allows build-time ML artifacts (model, lexicon) produced in Colab;
  - keeps "no cloud for core features"; any optional backend (Phase 7) is off by default.
- [x] Create branch `feat/asl-poc`. Run `npm install && npm test && npm run build` and record the results.

**Done when:** amendments approved, the baseline builds, and the decisions are logged.

### Phase 1 — Light refactor so features have homes (no visual change)
- [ ] Move screen components out of `src/App.jsx` into `src/pages/*.jsx` **only as far as needed** (SignToKhmer, KhmerToSign, Settings). Keep the same markup and classes.
- [x] Add `src/config/features.js`: `{ track: 'asl-poc' | 'ksl-draft', backend: false }`, plus an "ASL PoC" badge component.
- [x] Add a minimal test setup for the new pure modules (keep `node --test`; add files to the `test` script).

**Done when:** the app looks and behaves identically, and tests and build pass.

### Phase 2 — Colab side: export the recognizer (notebook work)
Add a **"6 · Export for the browser"** section to `ml/WLASL2000_MediaPipe_Transformer.ipynb` (copy the notebook into the repo under `ml/`):
- [x] (local script `ml/export_browser_bundle.py`, opset 18) `torch.onnx.export` (opset 17, dynamic axis on T) → verify with `onnxruntime` in Python (max abs diff vs PyTorch < 1e-3).
- [x] Write `labels.json`, `preprocessing.json`.
- [x] (local script `ml/choose_threshold.py`, rule: precision ≥ 60 % → 0.42; ADR-021) Choose a rejection threshold **on the validation split only** (e.g. the top-1 probability that keeps ~80 % of val clips) → `policy.json` with val numbers.
- [x] Write `parity_fixtures.json`: 3 real test clips (raw landmarks, features, logits).
- [x] Write `MODEL_CARD.md` with **measured** test top-1 and top-5 and their conditions. WLASL splits are not strictly signer-independent, so say so.
- [ ] Zip everything to Drive for download into `public/models/asl-wlasl2000-v1/`.

**Done when:** the bundle exists and the Python ONNX check passes. *(Aj runs this in Colab; Claude Code writes the cells.)*

### Phase 3 — Sign → text in the browser
- [x] `public/mediapipe/<version>/`: self-host the `tasks-vision` wasm files and both `.task` models (no CDN, per AGENTS.md §7). Add a script `scripts/fetch-mediapipe-assets.mjs` that downloads them at build or setup time.
- [x] `src/services/landmarkService.js`: create landmarkers, `detectFrame(videoEl, ts)` → `Float32Array(65*3)` following §3.1 exactly.
- [x] (no auto-stop on missing hands) `src/services/sequenceService.js`: record from the camera (start/stop button; optional auto-stop when hands are absent for ~0.7 s) **or from an uploaded video file** (Aj has no webcam). Uniform sample to 64 frames.
- [x] `src/utils/featurize.js`: port of §3.2. **Parity test** in `tests/featurize.test.js` against `parity_fixtures.json` (max abs diff < 1e-4).
- [x] (`accepted` is null until `policy.json` exists) `src/services/recognizerService.js`: `load()`, `predict(sequence)` → `{ top5: [{gloss, prob}], accepted, modelVersion }`, using `onnxruntime-web` (wasm, self-hosted wasm files). Parity test on fixture logits where Node can run ORT.
- [ ] UI on the Sign page: Camera | Upload video tabs, record state, landmark overlay toggle, results list (top-5), "Not sure, try again" when rejected, model-loading and error states. Remove the simulated result **only** when the real one works; keep the demo explicitly labelled until then.
- [ ] Optional **demo vocabulary filter**: restrict the softmax to a chosen word list (e.g. 50 words), labelled as such. This makes demos far more reliable than open 2,000-way recognition.

**Done when:** an uploaded WLASL test video gives the same top-5 in the browser as in Colab, and camera tracks stop on leave or unmount.

### Phase 4 — Text → voice
- [x] `src/services/ttsService.js`: `listVoices()`, `speak(text, {lang, rate})`, `stop()`. Handles the async `voiceschanged` event and the no-voices case.
- [ ] Speak buttons on recognized results, the text-to-sign input, and phrase cards. Settings: voice, rate, auto-speak recognized words (off by default).
- [ ] Copy: "Uses your device's voice. Offline availability depends on your device." Detect and show whether a Khmer (`km-KH`) voice exists.

**Done when:** it works in Chrome and Edge, degrades cleanly when no voice exists, and is keyboard accessible.

### Phase 5 — Text → sign v1 (sign.mt dictionary method, 2D)
5a **Lexicon builder (Colab)**: `ml/02_build_asl_lexicon.ipynb`
- [x] (local script `ml/build_asl_lexicon.py`, all 2,000 glosses; best of up to 3 train clips) For each gloss in the chosen vocabulary (start with the top 300 + words from `phrases.js` English text), choose the best `train` clip: most frames with both hands detected, then longest.
- [x] (plus appearance removal with a mean body; trim uses wrist above elbow) Extract with the Tasks API: full pose (33) **+ pose world landmarks** + both hands. Trim idle frames at start and end (wrists below a resting threshold). Light temporal smoothing. Normalize (shoulder centre, shoulder width).
- [x] (aliases are plural and -s forms only, no synonyms: ADR-020) Write the §3.4 bundle + `aliases` (plurals, simple synonyms). Report coverage.

5b **Text → gloss (JS)** `src/services/glossService.js`, pure and fully unit-tested:
- [ ] normalize → `Intl.Segmenter` sentences → tokens → lemma rules (plural, -ing, -ed, irregular map) → drop function words (articles, copula, most prepositions, per the gloss baseline's "rules" glosser idea) → map via `index.json` + aliases → unknown words become `{type: 'fingerspell', text}`.
- [ ] Show the gloss sequence as editable chips before playing (the user can fix glossing mistakes).

5c **Sequence builder** `src/services/signSequenceService.js`:
- [ ] Load clips lazily, concatenate, insert ~6-frame interpolated transitions between signs, keep a timeline (which gloss is playing).

5d **2D renderer** `src/components/SkeletonPlayer.jsx` (canvas, no new dependency):
- [ ] (partly done: bones, play/pause/replay/speed/loop, reduced motion, high contrast; no scrub or gloss chips yet. Shown from the ASL word list) Bones for pose and hands, play/pause/scrub/speed/loop, highlights the current gloss chip, respects `prefers-reduced-motion` and high contrast.
- [ ] Wire into the Khmer→Sign page as a new "Type text (ASL PoC)" mode. Keep the existing phrase picker untouched.

**Done when:** "I want to drink water" → chips `WANT DRINK WATER` → smooth skeleton playback, and unknown words show a fingerspelling card.

### Phase 6 — Text → sign v2: 3D avatar
- [ ] Add `three`, `@pixiv/three-vrm`, `kalidokit` (justify each in `decisions.md`).
- [ ] Bundle one **CC0 or permissively licensed VRM** avatar locally in `public/avatars/` (record its license).
- [ ] `AvatarPlayer.jsx`: drive the arms and torso from `pose_world` + `pose` (Kalidokit `Pose.solve`) and the fingers from hand landmarks (`Hand.solve`), with slerp smoothing. Same timeline API as SkeletonPlayer, and a 2D/3D toggle.
- [ ] Lazy-load three.js only when 3D is chosen (keep the main bundle small). Fall back to 2D if WebGL fails.

**Done when:** the avatar plays the same sequence at ≥24 fps on a mid laptop, with recognisable hand shapes for at least the 20 most common glosses (team check).

### Phase 7 — Optional companion backend (off by default; decide before starting)
A port of Sign-bridge's FastAPI pieces, **only** behind `features.backend = true` with a visible "uses local server" notice:
- [ ] `/transcribe` (Whisper, local) for speech input → text → sign.
- [ ] `/translate_signwriting` (sign.mt's Sockeye text→SignWriting model) + SignWriting display with `@sutton-signwriting` fonts. This is sign.mt's intermediate representation, shown next to the animation.
- [ ] No Groq or other cloud calls in this phase.

### Phase 8 — Offline, performance, deployment
- [ ] Version and precache the app shell + `mediapipe/<v>` + `models/<v>` + the lexicon index (gloss clips on demand). Settings shows real readiness per asset group.
- [ ] Performance: process recognition at ~15 fps with lite pose, use a Web Worker for inference if the UI stutters, and lazy-load ORT and three.js.
- [ ] Airplane-mode test after the first online load (AGENTS.md §7). Deploy to Vercel. Check camera on HTTPS.

### Phase 9 — Evaluation, honesty and demo
- [ ] Browser vs Colab accuracy on 50 test videos (same top-1 within noise).
- [ ] A small human check of text→sign intelligibility (if any ASL users are available). Otherwise state that it is unevaluated.
- [ ] README, user guide, architecture docs and MODEL_CARD updated. Demo script with known-good inputs.

---

## 5. Risks and mitigations

| Risk | Mitigation |
|---|---|
| JS and Python landmarks differ (mirroring, handedness, aspect) | §3.1 rules + parity fixtures + the uploaded-video comparison in Phase 3 |
| Low 2,000-way accuracy | Show top-5, a validated rejection threshold, and the optional demo vocabulary filter. A WLASL100 model is the fallback for demos |
| Weak laptop | Lite pose, 15 fps, worker inference, lazy loading. Upload-video mode needs no webcam |
| Dictionary signing ignores ASL grammar | Stated limitation (sign.mt says the same about its baseline). Editable gloss chips |
| No fingerspelling clips | Text card now; alphabet clips are a future dataset task |
| Licensing | WLASL is for academic, non-commercial use; sign.mt code is CC BY-NC-SA. Record both in docs; no commercial use |
| Signer privacy | Only landmarks and an avatar are shown, never source videos |
| Scope creep | One phase at a time; stop and review after each |
