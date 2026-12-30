# Decision log (ADR-lite)

Short records of decisions for the ASL proof-of-concept track. Add a new entry instead of editing an old one; mark an entry "Superseded by ADR-NNN" when it changes.

Format: **ID · date · status**, then the decision, why, and consequences.

---

### ADR-001 · 2026-12-19 · Accepted
**Everything core runs in the browser.** React + Vite (existing), no required backend.
- Why: keeps AGENTS.md's offline-first and no-cloud rules; static hosting (Vercel) is enough.
- Consequence: models, MediaPipe assets and lexicon are self-hosted static files.

### ADR-002 · 2026-12-19 · Accepted
**Sign → text model is our own MediaPipe-landmark Transformer trained in Colab on WLASL2000** (`WLASL2000_MediaPipe_Transformer.ipynb`).
- Why: the earlier I3D weights were only ImageNet/Kinetics initialisation weights, not WLASL-trained.
- Consequence: the I3D + FastAPI `/predict` approach is dropped. The uncommitted prototype of that approach (`recognitionService.js` + `App.jsx` edits) was discarded on 2026-12-19; roadmap Phase 3 replaces it.

### ADR-003 · 2026-12-19 · Accepted
**Inference runtime is ONNX Runtime Web (wasm), self-hosted.**
- Why: the model is PyTorch, so ONNX is the most direct export; no TF.js conversion.
- Consequence: add `onnxruntime-web` in Phase 3; verify Python↔browser parity with fixtures.

### ADR-004 · 2026-12-19 · Accepted
**Landmarks come from the MediaPipe Tasks API** (`@mediapipe/tasks-vision` in JS, `mediapipe` Tasks in Python).
- Why: the legacy `mp.solutions.holistic` API is gone from current mediapipe releases.
- Consequence: same `.task` models and thresholds on both sides (roadmap §3.1).

### ADR-005 · 2026-12-19 · Accepted
**Text → voice uses browser `speechSynthesis`, labelled "device voice".**
- Why: no reviewed recordings exist yet; device voices work offline on many devices.
- Consequence: offline availability depends on the device. Reviewed, pre-recorded Khmer audio remains the long-term goal for KSL phrases.

### ADR-006 · 2026-12-19 · Accepted
**The visual design stays the same.** New features reuse the existing layout, styles, accessibility settings and component patterns.

### ADR-007 · 2026-12-19 · Accepted
**ASL is always labelled as ASL** (badge, page copy, docs). It is never presented as KSL/CSL.

### ADR-008 · 2026-12-19 · Accepted
**AGENTS.md gains section 2a "ASL proof-of-concept track"** (proposal: `docs/proposals/agents-asl-poc-track.md`).
- Approved by the project owner on 2026-12-19 and applied to AGENTS.md. No KSL rule was removed.

---

## Phase 0 baseline (2026-12-19, branch `feat/asl-poc` from `851d175`)

Node v25.8.1, npm 11.11.0, Windows 11.

| Tree | `npm test` | `npm run build` |
|---|---|---|
| Clean committed HEAD `851d175` (`npm ci`) | 10/10 pass | OK, JS 206.92 kB (63.28 kB gzip) |
| Working tree incl. uncommitted I3D/backend WIP | 10/10 pass | OK, JS 210.59 kB (64.37 kB gzip) |

Not run: manual browser check, lint/type-check (no scripts exist).

---

### ADR-009 · 2026-12-21 · Accepted (supersedes the model named in ADR-002)
**The recognizer is SignNet (`ft_best.pt`)**, pretrained on ISLR and fine-tuned on WLASL2000 on Kaggle.
- Consequence: `fix_hands` (move each hand to the nearest pose wrist) runs before `featurize`, in Python and JS. Opset is 18, not 17.

### ADR-010 · 2026-12-21 · Accepted
**Clips are sampled to 64 frames before landmark detection**, for uploads and camera alike, as in training. Camera frames are held in memory for at most 4 seconds.

### ADR-011 · 2026-12-21 · Accepted
**A Content-Security-Policy limits connections to our own origin** (`index.html`).
- Why: `@mediapipe/tasks-vision` posts usage logs to `odml.pa.googleapis.com` and we found no option to turn that off.
- Consequence: the browser console shows a "Refused to connect" message after a recognition. That is the block working.

### ADR-012 · 2026-12-21 · Accepted
**No accept/reject decision in the MVP.** The threshold must come from WLASL validation landmarks, which are on Kaggle. The UI says the scores are uncalibrated.

### ADR-013 · 2026-12-21 · Accepted
**New dependencies, pinned.** `onnxruntime-web` 1.31.1 runs the model locally; `@mediapipe/tasks-vision` 1.2.3 finds landmarks locally and matches the Python version used for the export.

### ADR-014 · 2026-12-21 · Accepted
**The Phase 1 page split was skipped for the MVP.** New code lives in its own modules and `App.jsx` got small edits.

### ADR-015 · 2026-12-25 · Accepted
**Khmer meanings for the ASL glosses live in `public/models/asl-wlasl2000-v1/labels_km.json`** (now `asl-wlasl2000-v2/`, ADR-016), a separate file; `labels.json` is unchanged because the model's class ids depend on it.
- Each entry is `{id, gloss, km, note}`. Notes flag glosses with more than one meaning. Translations are a draft by Claude and are not reviewed by a fluent Khmer speaker yet.
- The app shows the Khmer under each English gloss only when the file lines up exactly with `labels.json`; otherwise it shows English only. Khmer here translates the English word and is not Cambodian Sign Language.
- No new dependencies.
- 2026-12-25 addendum: an "ASL word list" page (sidebar, ASL track only) lists all 2,000 glosses with their Khmer and notes, with search and a "Needs a check" filter for review. It loads both files and refuses them if they do not line up.

### ADR-016 · 2026-12-25 · Accepted (supersedes the checkpoint in ADR-009)
**The recognizer is now `asl-wlasl2000-v2`: SignNet trained from scratch on WLASL2000 only** (`scratch_wlasl2000_20261225_094318_best.pt`, `PRETRAIN = False`).
- Why: drop the dependency on Google ISLR competition data. Same architecture, features and labels, so no browser code changed.
- Measured WLASL2000 test: top-1 0.454, top-5 0.780 (v1 with ISLR pretraining: 0.493 / 0.794).
- The v1 bundle was removed from `public/models/` (recoverable from git history) and the ISLR checkpoints `ft_best.pt` and `pre_best.pt` were deleted from `ml/checkpoints/` (git-ignored; copies remain on Kaggle/Drive). `ml/export_browser_bundle.py` gained `--checkpoint`, `--version` and `--landmarks-from`.

### ADR-017 · 2026-12-25 · Accepted (amends ADR-010 for the camera; ADR-011 now also covers workers)
**Recognition latency: landmarks run in two Web Workers during recording.**
- Measured before (headless Chrome, 640×480 fake camera, this laptop): 4.8–5.1 s from "Done signing" to result; 20.7 s with 4× CPU throttling (20 s of it landmark detection at ~315 ms/frame). The ONNX model takes ~11–45 ms; it was never the bottleneck.
- Changes: pose and hand landmarkers each run in their own worker, in parallel, on the GPU with a CPU fallback. The camera path tracks frames in capture order while recording, then only the sampled frames still untracked. Files and trackers are prepared when the Sign page opens; fresh trackers for the next clip are made in the background, so every clip still starts clean. GPU shaders are compiled on a blank frame during warm-up. Uploads seek the next frame while the last is tracked.
- Measured after: about 0.1 s from "Done signing" to result with GPU workers; about 1.3 s with workers forced to CPU (52 ms/frame). The 4× throttle no longer simulates a slow laptop, because it does not slow the workers.
- ADR-010 change: camera frames are now tracked densely during recording before the 64-frame sample is taken (uploads still sample before detection). The model still receives the same uniform 64-frame sample. Uploads of 7 demo clips match Python: same top-1 7/7 (GPU) and 6/7 (CPU).
- ADR-011: workers do not inherit the page CSP, so the worker refuses any off-origin `fetch`. A camera run showed no off-device requests.
- Every recognition prints a timing table to the browser console (durations only, all builds).
- No new dependencies.

### ADR-018 · 2026-12-25 · Accepted
**Khmer to Sign and Phrasebook are hidden in the ASL track** (`KSL_PHRASE_PAGES = !ASL_ENABLED` in `src/config/features.js`): sidebar tabs, the Home hero button, the Khmer to Sign card (replaced by an ASL word list card) and the Quick phrases section. The pages, the KSL draft phrase data and the phrase picker are unchanged and return with `track: 'ksl-draft'`.

### ADR-019 · 2026-12-25 · Accepted
**ASL sign animations: our own landmark lexicon and canvas player, no new dependencies.** `public/lexicon/asl-wlasl-v1/` (roadmap §3.4) holds one landmark clip per gloss, built locally by `ml/build_asl_lexicon.py` from WLASL train videos. The ASL word list shows a "Show sign" button on glosses with a clip, which plays `SkeletonPlayer` (canvas).
- Why not sign.mt's tools: `pose-format` and `pose-viewer` are MIT, but the viewer is 19.7 MB with three.js and Stencil, and the Python reader pins the legacy Holistic API. `sign/translate` is CC BY-NC-SA or commercial. Its ASL fingerspelling clips have no stated licence or source. We adapted only *methods* from the MIT `spoken-to-signed-translation` and `pose-anonymization` (trim, smooth, mean-body appearance removal), as our own code.
- Privacy (AGENTS §2a): only landmarks, never the WLASL signer's video. Body shape is replaced by a median resting body. Videos stay outside the repo (`wlasl-complete/` is git-ignored).
- Measured: the first 100 glosses (WLASL100) built, none skipped. Extraction 0.72 s per clip (4 workers, this laptop, 300 candidate clips in 215 s). Files: median 98 KB, max 384 KB, total 11.0 MB raw, 2.9 MB gzip. 3 of 100 clips miss both hands in over 30 % of frames.
- Clips load only when "Show sign" is pressed; nothing is precached yet (Phase 8).
- 2026-12-25 addendum: all 2,000 glosses built, none skipped (six batches, 0.57–0.74 s per clip, about 62 min). Total 241 MB raw, 65 MB gzip. Two trimming fixes for signs made low on the body (keep the clip when the wrist-above-elbow span is under 0.5 s; never hide every hand), then 90 affected glosses were rebuilt with `--only`. Result: no clip without hands; 36 of 2,000 miss both hands in over 30 % of frames. The lexicon test now parses all 2,000 files (about 3.6 s).
- Known: Python MediaPipe tried to send its own usage log to `play.googleapis.com` during the build (build time only; the app makes no such request).
- No new dependencies.

### ADR-020 · 2026-12-26 · Accepted (amends ADR-019 and roadmap §3.4 rounding)
**Lexicon shrunk by rounding; aliases added.**
- `pose`, `left`, `right` are rounded to 3 decimals (0.001 shoulder width, far below a screen pixel) and `pose_world` to 2 (about 3 mm; kept for the Phase 6 avatar). `python ml/build_asl_lexicon.py --repack` re-rounds the existing files without re-running MediaPipe.
- Measured: clip files 230 MB → 200 MB raw, 65 MB → 40 MB gzip (git stores objects compressed, so the gzip figure is closer to the repository cost). Shape tests pass on all 2,000 files; the drawing was not re-checked by eye.
- Considered and rejected: dropping `pose_world` (needed for Phase 6), dropping the hip and leg points (almost always `null`; saves under 1 MB gzip and would change the 33-point layout).
- `aliases` in `index.json`: 1,933 entries, generated by `add_aliases()`: plural / third-person -s of each one-word gloss, irregular plurals, and a hand-picked list of singulars for plural-only glosses (an automatic "strip the -s" rule would send "hi" to HIS). Aliases never shadow a real gloss. No synonyms, because same meaning in English does not mean same ASL sign. `loadSignClip` and the ASL word list search use them (searching "books" finds BOOK).
- No new dependencies.

### ADR-021 · 2026-12-30 · Accepted
**Live ASL transcript on the Sign page, with a validation-chosen rejection threshold.** No new dependencies.
- **Threshold:** `ml/choose_threshold.py` re-extracts the 3,916 WLASL2000 val clips with the export pipeline (2,515 s, 0.64 s per clip, 4 workers, this laptop; landmarks cached in the git-ignored `ml/checkpoints/val_landmarks.npz`) and runs `model.onnx`. Val top-1 0.457, top-5 0.784 (notebook: 0.458), which confirms the pipeline. The first target, 80 % precision, is unreachable (val precision peaks near 0.64), so the rule is precision ≥ 60 %: threshold **0.42**, 54 % of val clips kept. Written to `policy.json` with the full curve.
- **Segmentation (rules, not learned):** a sign starts after 3 frames with a hand in view and not resting low (or, after a pause, when the hands move faster than 0.7 shoulder widths/s) and ends when the hands leave the view or rest for 300 ms, stay still (< 0.35 shoulder widths/s) for 450 ms, or after 4 s. It keeps 250 ms of lead-in, drops segments with under 300 ms of hands up, and samples each segment to 64 frames like training. The values are first guesses checked on 7 demo clips, not tuned.
- **Transcript:** a word is added only when the top score reaches the threshold, otherwise "Not sure". The same word again within 1.2 s extends the previous word instead of repeating it (a held or split sign). Undo and Clear. Khmer from `labels_km.json` (draft) under each English gloss; top 3 with scores.
- **Tracking:** one landmark session for the whole run (frames dropped while the last is tracked), so the trackers carry state from sign to sign; training used fresh trackers per clip. A local test video can be played through the same path at half speed.
- **Measured (headless Chrome, production build, this laptop):** (1) parity: Python on the exact browser landmarks of 9 live segments gave identical top-5, max probability difference 4.7e-7; (2) live vs the notebook on whole clips: same top-1 on 3 of 7 clips in one run and 4 of 7 in another, because the live path sees other frames (its own cut, frames dropped at playback); results also vary between runs (HAT: 79.5 % in one run, 20.1 % in the next); (3) camera path with a fake webcam playing DRUNK, EFFORT and TROPHY clips in a loop: 23–26 frames/s tracked, transcript `AWARD DRUNK TRY AWARD DRUNK TRY AWARD` (EFFORT is recognised as TRY, TROPHY as AWARD, as in the notebook), the partial first segment correctly marked "not sure", camera tracks stopped on Stop and on leaving the mode, no console errors. Not tested: a real person signing to a real webcam.
- Opt-in test hook: `window.__aslLiveDebug = []` collects each segment's landmarks and top-5 (landmarks only, never video).
