# SignBridge — Research and Validation Notes

## Primary research contribution
Signer-independent evaluation: all recordings from final-test signers must be excluded from training, validation, feature selection, threshold selection, and model selection.

## Recommended evaluation
- Signer-disjoint train/development/test partitions.
- Macro-F1 and per-phrase precision/recall.
- Confusion matrix and confidence intervals where feasible.
- False acceptance and rejection rates for uncertain predictions.
- Inference latency measured on a named reference device.

## Current prototype status
No trained model, signer dataset, or evaluation result is present in this repository. The Sign-to-Khmer sample result is simulated. It deliberately shows no confidence percentage because a softmax maximum would not be a calibrated confidence score.

Do not add a model accuracy, latency, dataset-size, or user-testing claim to the interface or documentation until it has been measured under stated conditions.

## Phrase and media validation
- `src/data/phrases.js` marks every phrase as `reviewStatus: 'draft'`.
- `media.audio` and `media.signVideo` stay `null` until a consented, community-reviewed local asset exists.
- Settings reports media readiness so the prototype does not imply that approved videos/audio are bundled.
- Khmer wording, phrase intent, sign variants, and response videos need review by fluent Cambodian Deaf signers and relevant language experts.

## Claims policy
Do not describe simulated outputs as model predictions. Do not report target metrics as achieved results. Do not claim that a phrase translation is linguistically correct until it has been reviewed by fluent Cambodian Deaf signers and appropriate language experts.

## Dataset ethics
Collect video only with informed consent. Document whether consent covers model training, testing, demonstrations, publication, and future distribution. Store signer identifiers separately from public sample identifiers. Respect withdrawal and retention requests.
