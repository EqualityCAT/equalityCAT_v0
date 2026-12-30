import { ASL_MODEL_VERSION } from '../config/features.js';

/** Threshold from policy.json, or null when the file is missing or malformed. Pure. */
export function readThreshold(policy) {
  const t = policy?.reject_below_top1_prob;
  return policy?.chosen_on === 'val' && Number.isFinite(t) && t >= 0 && t < 1 ? t : null;
}

let loading = null;

/** policy.json of the bundled ASL model: the validation-chosen rejection threshold. Null if it is not there. */
export function loadPolicy() {
  if (!loading) {
    loading = fetch(`/models/${ASL_MODEL_VERSION}/policy.json`)
      .then((response) => {
        if (!response.ok || (response.headers.get('content-type') || '').includes('text/html')) return null;
        return response.json();
      })
      .catch(() => null);
  }
  return loading;
}
