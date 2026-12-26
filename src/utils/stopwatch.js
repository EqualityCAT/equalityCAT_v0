/** Step timings for one recognition. Durations only: no frames or landmarks are kept. */
export function createStopwatch(now = () => performance.now()) {
  const start = now();
  let last = start;
  const steps = [];
  return {
    steps,
    /** Close the current step. `frames` adds a per-frame figure. */
    lap(step, frames) {
      const t = now();
      const ms = t - last;
      last = t;
      steps.push(frames ? { step, ms: Math.round(ms), frames, msPerFrame: Math.round(ms / frames) } : { step, ms: Math.round(ms) });
    },
    /** Time from the end of step `after` (or the start) until now. */
    since(after) {
      let t = start;
      for (const item of steps) {
        t += item.ms;
        if (item.step === after) return Math.round(now() - t);
      }
      return Math.round(now() - start);
    },
  };
}
