# CLAUDE.md

Claude Code loads this file automatically. Project rules live in AGENTS.md; the current plan lives in the ASL roadmap. Both are imported so they are always in context.

@AGENTS.md
@docs/ROADMAP_ASL_POC.md

## How to work in this repo
1. Do one roadmap phase at a time: show a short plan (files, new deps and why, how you'll test), wait for OK, then stop at the end of the phase.
2. Follow the data contracts in roadmap §3 exactly; the notebook `ml/WLASL2000_MediaPipe_Transformer.ipynb` ("worker" and "features" cells) is the reference implementation.
3. Run `npm test` and `npm run build` before reporting, and show real output; never claim something works without running it.
4. Report per AGENTS.md §10 (files changed, commands + real results, what is simulated/unverified, next step) and tick the phase's roadmap checkboxes.
5. Log decisions and every new dependency (one-line justification) in `docs/decisions.md`.

## Project rules (ASL proof of concept)
- Keep the existing visual design, styles and accessibility settings. No redesign; smallest change, keep existing markup and classes.
- Never present a simulated or placeholder result as real; never invent metrics.
- Label everything ASL as "ASL PoC". Never call it Cambodian Sign Language.
- No CDN or cloud calls for core features; self-host MediaPipe and ONNX Runtime assets.
- Prefer small pure modules with unit tests over big components.
