# Proposal: AGENTS.md "ASL proof-of-concept track" amendment

Status: **approved and applied** to AGENTS.md on 2026-12-19 (ADR-008).

Where: insert as a new section **2a** in `AGENTS.md`, directly after "## 2. Product and research guardrails". No existing line is deleted; every KSL/CSL rule stays.

```diff
@@ AGENTS.md, after the last bullet of section 2 @@
 - Do not describe the app as suitable for legal, medical, emergency, or other high-stakes interpretation. It is a basic phrase-level support tool.
+
+## 2a. ASL proof-of-concept track
+
+While KSL/CSL data is unavailable, the team is building an American Sign Language (ASL) proof of concept on branch `feat/asl-poc`. Plan: `docs/ROADMAP_ASL_POC.md`. Decisions: `docs/decisions.md`. Every rule in section 2 still applies. This section only adds the exceptions below, and only for the ASL track.
+
+- **ASL only when labelled ASL.** Models and lexicons trained or built from WLASL are allowed only when labelled "ASL" in the UI (badge and page copy), docs and model card. Never present ASL output as KSL/CSL or Khmer, and never map ASL glosses to KSL phrase IDs or `phrases.js` sign content.
+- **Switchable track.** The ASL features sit behind `src/config/features.js` (`track: 'asl-poc' | 'ksl-draft'`). The KSL draft content and phrase picker stay unchanged.
+- **Device voice allowed.** Browser `speechSynthesis` text-to-speech is allowed when labelled "device voice", with the note that offline availability depends on the device. It lives in `src/services/ttsService.js`; `audioService.js` stays local-file playback only. Reviewed, pre-recorded Khmer audio remains the goal for KSL phrases.
+- **Build-time ML artifacts allowed.** ONNX models, labels, preprocessing and policy files, parity fixtures and lexicon clips produced in Colab may be committed under `public/models/<version>/` and `public/lexicon/<version>/`. Each bundle needs a model card or README with its data source, license (WLASL: academic, non-commercial use only), measured metrics and their test conditions, and the note that WLASL splits are not strictly signer-independent. WLASL results are not evidence for KSL performance or for the signer-independent claim in section 1.
+- **ASL output is English glosses, not phrase IDs.** For the ASL model, steps 6 and 8 of the section 6 pipeline contract ("map to a stable phrase ID", "show Khmer output only") become: map the class index to an English gloss through the versioned `labels.json`, and label the output "ASL PoC (English gloss)". The sequence length comes from the bundle's `preprocessing.json` (64 for `asl-wlasl2000-v1`), not a hard-coded JS constant. The 32/40/48-frame comparison in section 6 still applies to the future KSL model.
+- **Probabilities are not confidence.** A WLASL softmax probability is not a calibrated confidence. Any rejection threshold is chosen on the validation split only and recorded in `policy.json`.
+- **No cloud for core features.** Landmarks, recognition and text-to-sign run in the browser with self-hosted assets (no runtime CDN). Camera frames and videos stay on the device. An optional local companion backend (roadmap Phase 7) is off by default behind `features.backend`, shows a visible "uses local server" notice, and makes no third-party cloud calls.
+- **No source signer video.** Lexicon clips derived from WLASL are shown only as a skeleton or avatar animation, never as the original signer's video.
```

Related follow-up when the matching features land (not part of this amendment): update the README line describing `audioService.js` ("never synthesizes or streams") and section 3 "Current repository facts" of AGENTS.md.
