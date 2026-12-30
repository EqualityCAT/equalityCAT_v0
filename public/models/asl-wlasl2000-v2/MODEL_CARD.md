# asl-wlasl2000-v2 (ASL proof of concept)

Recognises one isolated **American Sign Language** sign per clip as an English gloss (2,000 classes). It is **not** a Cambodian Sign Language model, and its results say nothing about KSL performance.

- **Model:** SignNet (1D-CNN + Transformer), ONNX opset 18, about 10 MB. Same architecture, inputs and labels as v1.
- **Input:** up to 64 frames of MediaPipe pose and hand landmarks, 431 features per frame. See `preprocessing.json`.
- **Training:** trained **from scratch on WLASL2000 landmarks only**, with no pretraining on other datasets (`PRETRAIN = False`). Notebook: `WLASL2000_MediaPipe_Transformer.ipynb`, run of 2026-12-25, 100 epochs. Checkpoint: `scratch_wlasl2000_20261225_094318_best.pt` (not in the repo). Export: `ml/export_browser_bundle.py`.
- **Replaces** `asl-wlasl2000-v1`, which was pretrained on Google ISLR before fine-tuning on WLASL2000.

## Measured results
| Set | Top-1 | Top-5 | Conditions |
|---|---|---|---|
| WLASL2000 test split | 0.454 | 0.780 | 2,878 clips, PyTorch, reported by the training notebook (section 5) |
| WLASL2000 val split, best epoch | 0.458 | not recorded | used to choose the checkpoint |

For comparison, v1 (ISLR-pretrained) measured 0.493 / 0.794 on the same test split.

### Rejection threshold (`policy.json`, 2026-12-30)
- Chosen on the **WLASL2000 val split only** by `ml/choose_threshold.py`: 3,916 val clips, re-extracted locally with the export pipeline and run through `model.onnx`. That pipeline scores val top-1 0.457, top-5 0.784 (training notebook: 0.458).
- Rule: the smallest top-1 probability whose accepted val clips are right at least 60 % of the time. Result: **0.42**; 54 % of val clips are accepted, and 60.0 % of those are correct.
- An 80 % target is not reachable: precision of the accepted clips peaks at about 0.64 (threshold 0.64) and falls again for higher scores, because the model is very sure about some wrong signs. The full curve is in `policy.json`.
- Used by the live transcript (a word is added only at or above 0.42). Measured on pre-cut val clips; live webcam precision is not measured and will likely be lower.

Export check (2026-12-25): ONNX vs PyTorch logits on the 3 parity clips (49 and 64 frames), max absolute difference 5.7e-6. The landmarks of those clips were reused from the v1 fixtures because the source videos are not on this machine. Live-transcript parity (2026-12-30, headless Chrome, 7 local demo clips): for all 9 segments the browser cut, Python `fix_hands` + `featurize` + `model.onnx` on the same browser landmarks gave the same top-5, max probability difference 4.7e-7.

## Limitations
- WLASL splits are **not strictly signer-independent**: signers in the test split can also appear in training.
- The validation split was used to choose the best checkpoint.
- Scores are softmax values, not calibrated confidence. The rejection threshold in `policy.json` is used by the live transcript only; the upload and record modes still always show 5 guesses.
- Not evaluated on real webcam signing, on continuous signing, or with Deaf users. The live transcript cuts continuous signing into single signs with simple rules; that cutting is not evaluated either.
- Not for medical, legal, emergency or other high-stakes use.

## Files
`model.onnx`, `labels.json` (English glosses, index = class id), `preprocessing.json`, `policy.json` (val-chosen rejection threshold), `parity_fixtures.json` (landmarks from 3 WLASL clips, no video), `labels_km.json` (draft, unreviewed Khmer meaning of each gloss; not Cambodian Sign Language).

## License
WLASL is for academic, non-commercial use only.
