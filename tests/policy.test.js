import test from 'node:test';
import assert from 'node:assert/strict';
import { readThreshold } from '../src/services/policyService.js';

test('only a validation-chosen threshold in [0, 1) is used', () => {
  assert.equal(readThreshold({ chosen_on: 'val', reject_below_top1_prob: 0.42 }), 0.42);
  assert.equal(readThreshold({ chosen_on: 'test', reject_below_top1_prob: 0.42 }), null);
  assert.equal(readThreshold({ chosen_on: 'val', reject_below_top1_prob: 1.5 }), null);
  assert.equal(readThreshold({ chosen_on: 'val' }), null);
  assert.equal(readThreshold(null), null);
});
