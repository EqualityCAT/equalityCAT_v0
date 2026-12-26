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

Export check (2026-12-25): ONNX vs PyTorch logits on the 3 parity clips (49 and 64 frames), max absolute difference 5.7e-6. The landmarks of those clips were reused from the v1 fixtures because the source videos are not on this machine. Browser-vs-Python agreement has **not** been re-measured for v2.

## Limitations
- WLASL splits are **not strictly signer-independent**: signers in the test split can also appear in training.
- The validation split was used to choose the best checkpoint.
- Scores are softmax values, not calibrated confidence. There is **no rejection policy** (`policy.json` does not exist yet), so the model always guesses, even for something that is not a sign.
- Not evaluated on real webcam signing, on continuous signing, or with Deaf users.
- Not for medical, legal, emergency or other high-stakes use.

## Files
`model.onnx`, `labels.json` (English glosses, index = class id), `preprocessing.json`, `parity_fixtures.json` (landmarks from 3 WLASL clips, no video), `labels_km.json` (draft, unreviewed Khmer meaning of each gloss; not Cambodian Sign Language).

## License
WLASL is for academic, non-commercial use only.
