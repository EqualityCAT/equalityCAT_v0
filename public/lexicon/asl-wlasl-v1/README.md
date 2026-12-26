# ASL PoC sign lexicon `asl-wlasl-v1` (landmarks only)

Skeleton animations for the **ASL proof of concept** word list. American Sign Language, English glosses. **Not Cambodian Sign Language.**

## What is in it
- `index.json`: `{version, source, glosses: {gloss: {file, frames, fps, source_video_id}}, aliases, mean_body}`, in model label order.
- `<gloss>.json`: `{gloss, fps, frames, pose: [T][33][3], pose_world: [T][33][3], left: [T][21][3], right: [T][21][3]}`. `null` marks a missing point. Coordinates are centred on the shoulders and scaled by shoulder width, then rounded to 3 decimals (`pose_world` to 2, about 3 mm).
- Coverage: all 2,000 WLASL glosses (every model label), one clip each. `aliases` maps 1,933 word forms to a gloss: the plural or third-person -s form of each one-word gloss (books → book, eats → eat), a few irregular plurals, and singulars of glosses WLASL lists only in the plural (shoe → shoes). An alias never replaces a real gloss (CARD and CARDS are separate signs). No synonyms: two English words with the same meaning may still be different signs.
- Size: 200 MB raw, 40 MB gzip (was 241 MB / 65 MB at 4 decimals). Files load one at a time when a sign is opened; none are precached.

## Source and licence
- Built by `ml/build_asl_lexicon.py` from **WLASL v0.3 train-split videos**. WLASL is for **academic, non-commercial use only**; so is this bundle.
- For each gloss the script checks up to 3 train clips and keeps the one with the most frames showing both hands, then the longest.
- **No video, image or signer identity is stored or shown.** Only MediaPipe landmarks (Tasks API, `pose_landmarker_lite` + `hand_landmarker`) are kept. `source_video_id` is the WLASL id, for traceability only.

## Clean-up steps
1. Trim to the frames where a wrist is above its elbow, plus 5 frames each side. If that span is under 0.5 s (signs made low on the body), keep the whole clip.
2. Hide hands resting near a visible hip, unless that would hide every hand in the clip (signs made at the hips, e.g. PANTS). Drop hips and legs MediaPipe only guessed (visibility < 0.5).
3. Trim leading and trailing frames with no visible hand down to 3.
4. Normalise by shoulder centre and width. **Remove the signer's body shape:** body points move from the signer's resting pose to `mean_body`, the median resting body of this batch. The arm ends and the hands keep their real movement.
5. Smooth with a 3-frame moving average.

The methods are adapted, as our own code, from the MIT-licensed `spoken-to-signed-translation` (trimming, smoothing) and `pose-anonymization` (mean-body appearance removal) projects by Amit Moryossef et al. No code or data from them is included.

## Limitations
- One signer's version per sign: other variants exist. These are dictionary signs, played one at a time, without ASL grammar.
- Hand tracking drops fast-moving hands: 36 of 2,000 clips miss both hands in over 30 % of frames (e.g. UNDERSTAND shows the arm but not the finger flick). The hand and pose wrists can disagree slightly.
- Not reviewed by ASL users. The quality check so far is developer viewing of about 15 signs plus automatic checks on every file.
