"""Choose the ASL PoC rejection threshold on the WLASL2000 *validation* split only, and write policy.json.

    python ml/choose_threshold.py                     # extract val landmarks (resumable), then choose
    python ml/choose_threshold.py --target-precision 0.6   # the default; val precision peaks near 0.64

Runs the browser's own model file (public/models/<version>/model.onnx) with onnxruntime on every val clip,
prepared exactly as ml/export_browser_bundle.py does (same extract, fix_hands, featurize). No training, no
test-split data. Landmarks are cached in ml/checkpoints/val_landmarks.npz (git-ignored) so a stopped run resumes.

Rule: the smallest top-1 probability threshold whose accepted val clips are right at least `target_precision`
of the time. The whole curve is stored too. WLASL softmax values are not calibrated confidence, and val
signers can also appear in training, so live webcam precision will likely be lower.
"""
import argparse, json, multiprocessing as mp_, os, sys, time
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from export_browser_bundle import ROOT, extract, featurize, fix_hands  # noqa: E402

DATA = os.path.join(ROOT, 'wlasl-complete')
CACHE = os.path.join(ROOT, 'ml', 'checkpoints', 'val_landmarks.npz')


def job(item):
    video_id, path = item
    try:
        raw, _ = extract(path)
        return video_id, raw
    except Exception as error:  # unreadable video: reported, not fatal
        return video_id, str(error)


def save(cache):
    ids = sorted(cache)
    tmp = CACHE + '.tmp.npz'
    np.savez_compressed(tmp, ids=np.array(ids), lengths=np.array([len(cache[i]) for i in ids]),
                        data=np.concatenate([cache[i] for i in ids]) if ids else np.zeros((0, 65, 3), np.float16))
    os.replace(tmp, CACHE)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--version', default='asl-wlasl2000-v2')
    ap.add_argument('--target-precision', type=float, default=0.6)  # 0.8 is not reachable: val precision peaks near 0.64
    ap.add_argument('--workers', type=int, default=min(4, os.cpu_count() or 1))
    a = ap.parse_args()
    out_dir = os.path.join(ROOT, 'public', 'models', a.version)
    labels = json.load(open(os.path.join(out_dir, 'labels.json'), encoding='utf-8'))

    wlasl = json.load(open(os.path.join(DATA, 'WLASL_v0.3.json'), encoding='utf-8'))[:len(labels)]
    assert [e['gloss'] for e in wlasl] == labels, 'WLASL order differs from labels.json'
    val = {i['video_id']: c for c, e in enumerate(wlasl) for i in e['instances'] if i['split'] == 'val'}
    have = {v: c for v, c in val.items() if os.path.exists(os.path.join(DATA, 'videos', v + '.mp4'))}
    print(f'val split: {len(val)} clips listed, {len(have)} videos on disk')

    cache = {}
    if os.path.exists(CACHE):
        z = np.load(CACHE)
        for vid, arr in zip(z['ids'], np.split(z['data'], np.cumsum(z['lengths'])[:-1])):
            cache[str(vid)] = arr
    todo = [(v, os.path.join(DATA, 'videos', v + '.mp4')) for v in sorted(have) if v not in cache]
    print(f'{len(cache)} cached, {len(todo)} to extract with {a.workers} workers')
    failed = {}
    if todo:
        t0, done = time.time(), 0
        with mp_.Pool(a.workers) as pool:
            for vid, raw in pool.imap_unordered(job, todo, chunksize=2):
                done += 1
                if isinstance(raw, str):
                    failed[vid] = raw
                else:
                    cache[vid] = raw
                if done % 200 == 0 or done == len(todo):
                    save(cache)
                    rate = (time.time() - t0) / done
                    print(f'  {done}/{len(todo)}  {rate:.2f} s/clip  about {rate * (len(todo) - done) / 60:.0f} min left', flush=True)
        print(f'extraction: {time.time() - t0:.0f} s')

    import onnxruntime as ort
    sess = ort.InferenceSession(os.path.join(out_dir, 'model.onnx'), providers=['CPUExecutionProvider'])
    top1, correct, in5 = [], [], []
    for vid in sorted(cache):
        if vid not in have:
            continue
        f = featurize(fix_hands(cache[vid].astype(np.float32)))
        logits = sess.run(None, {'x': f[None], 'pad': np.zeros((1, len(f)), bool)})[0][0]
        p = np.exp(logits - logits.max()); p /= p.sum()
        order = np.argsort(-p)
        top1.append(float(p[order[0]])); correct.append(int(order[0] == have[vid])); in5.append(int(have[vid] in order[:5]))
    top1, correct = np.array(top1), np.array(correct)
    n = len(top1)
    print(f'val (this pipeline, ONNX): {n} clips, top-1 {correct.mean():.3f}, top-5 {np.mean(in5):.3f}')

    curve = []
    for t in np.round(np.arange(0.0, 1.0, 0.02), 2):
        keep = top1 >= t
        curve.append(dict(threshold=float(t), kept=round(float(keep.mean()), 4),
                          precision=round(float(correct[keep].mean()), 4) if keep.any() else None))
    print(' threshold  kept  precision')
    for c in curve[::2]:
        print(f'   {c["threshold"]:.2f}   {c["kept"]:.3f}   {c["precision"]}')
    ok = [c for c in curve if c['precision'] is not None and c['precision'] >= a.target_precision and c['kept'] >= 0.01]
    if not ok:
        sys.exit(f'no threshold reaches precision {a.target_precision} on val (with at least 1 % of clips kept)')
    chosen = ok[0]
    print(f'chosen: {chosen}')

    policy = dict(
        version=a.version, reject_below_top1_prob=chosen['threshold'], chosen_on='val',
        rule=f'smallest top-1 probability (0.02 steps) whose accepted val clips have precision >= {a.target_precision}',
        val_metrics=dict(clips=n, top1=round(float(correct.mean()), 4), top5=round(float(np.mean(in5)), 4),
                         kept_at_threshold=chosen['kept'], precision_at_threshold=chosen['precision']),
        curve=curve, failed_videos=len(failed),
        note='Softmax probability, not calibrated confidence. WLASL splits are not strictly signer-independent; '
             'measured on pre-cut val clips, not live webcam signing.')
    with open(os.path.join(out_dir, 'policy.json'), 'w', encoding='utf-8') as fh:
        json.dump(policy, fh, indent=1)
    print('wrote', os.path.join(out_dir, 'policy.json'))


if __name__ == '__main__':
    main()
