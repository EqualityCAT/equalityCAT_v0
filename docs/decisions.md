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
