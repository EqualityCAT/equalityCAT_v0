/**
 * Which captured frame to track next.
 * While recording (`sample` is null) every frame is tracked in order, so the work overlaps the signing.
 * Once recording ends, only the frames the model will use (`sample`, ascending) that are still untracked are left.
 * Returns null when there is nothing to do yet (or at all).
 */
export function nextFrame({ done, captured, sample }) {
  if (!sample) return done + 1 < captured ? done + 1 : null;
  for (const index of sample) {
    if (index > done) return index < captured ? index : null;
  }
  return null;
}
