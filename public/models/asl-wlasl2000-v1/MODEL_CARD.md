# asl-wlasl2000-v1 (ASL proof of concept)

Recognises one isolated **American Sign Language** sign per clip as an English gloss (2,000 classes). It is **not** a Cambodian Sign Language model, and its results say nothing about KSL performance.

- **Model:** SignNet (1D-CNN + Transformer), 2.46 M parameters, ONNX opset 18, about 10 MB.
- **Input:** up to 64 frames of MediaPipe pose and hand landmarks, 431 features per frame. See `preprocessing.json`.
- **Training:** pretrained on Google ISLR (250 signs), then fine-tuned on WLASL2000 landmarks. Code: `ml/kaggle_run_source.py`. Export: `ml/export_browser_bundle.py`.

## Measured results
| Set | Top-1 | Top-5 | Conditions |
|---|---|---|---|
| WLASL2000 test split | 0.493 | 0.794 | 2,878 clips, PyTorch, reported by the training run (`ml/results.txt`) |
| ISLR validation, pretraining only | 0.649 | not reported | 2 held-out signers |

Export and browser checks on 24 evenly spaced WLASL test clips (2026-12-21). This sample is too small to be an accuracy score:
- ONNX vs PyTorch logits: max absolute difference 8.6e-6.
- Chrome vs Python on the same VP9 clips: same top guess on 21 of 24; on average 4.5 of the 5 top glosses shared. Correct top-1 13 (Chrome) and 12 (Python); correct in top-5, 20 for both. Sampled frames line up, so the remaining difference is attributed to MediaPipe's web and Python builds.

## Limitations
- WLASL splits are **not strictly signer-independent**: signers in the test split can also appear in training.
- The validation split was used to choose the best checkpoint.
- Scores are softmax values, not calibrated confidence. There is **no rejection policy** (`policy.json` does not exist yet), so the model always guesses, even for something that is not a sign.
- Not evaluated on real webcam signing, on continuous signing, or with Deaf users.
- Not for medical, legal, emergency or other high-stakes use.

## License
WLASL is for academic, non-commercial use only. Check the ISLR competition data terms before any other use. `parity_fixtures.json` holds landmarks from 3 WLASL clips, no video.
