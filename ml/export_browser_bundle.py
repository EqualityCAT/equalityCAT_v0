"""Export a SignNet WLASL2000 checkpoint to the browser bundle public/models/<version>/.

    python ml/export_browser_bundle.py --clips DIR [--reference-out FILE]
    python ml/export_browser_bundle.py --landmarks-from OLD/parity_fixtures.json

DIR holds WLASL test clips plus picks.json: [{"video_id", "label", "gloss"}, ...].
Without the clips, --landmarks-from reuses the raw landmarks saved in an earlier parity_fixtures.json.
The first 3 clips become parity fixtures (landmarks -> features -> logits); all of them are
used for the ONNX-vs-PyTorch check. fix_hands, featurize and SignNet are copied from
ml/kaggle_run_source.py, the code that trained the checkpoint. Do not change one without the other.
Needs: numpy torch onnx onnxruntime onnxscript mediapipe opencv-python
"""
import argparse, hashlib, json, multiprocessing as mp_, os, warnings
import numpy as np

warnings.filterwarnings('ignore', message='All-NaN')
warnings.filterwarnings('ignore', message='Mean of empty')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MP_VERSION = '1.2.3'
DEFAULT_CKPT = os.path.join(ROOT, 'ml', 'checkpoints', 'scratch_wlasl2000_20261225_094318_best.pt')
MP_DIR = os.path.join(ROOT, 'public', 'mediapipe', MP_VERSION)
HAND, POSE = os.path.join(MP_DIR, 'hand_landmarker.task'), os.path.join(MP_DIR, 'pose_landmarker_lite.task')
MAX_FRAMES, N_POSE, N_HAND = 64, 23, 21
LH, RH = slice(23, 44), slice(44, 65)


def extract(path):
    """Same steps as the Colab worker, but with fresh landmarkers per clip so results are repeatable."""
    import cv2, mediapipe as mp
    from mediapipe.tasks import python as mpp
    from mediapipe.tasks.python import vision
    cap, frames = cv2.VideoCapture(path), []
    while True:
        ok, f = cap.read()
        if not ok:
            break
        frames.append(f)
    cap.release()
    total = len(frames)
    if total > MAX_FRAMES:
        frames = [frames[i] for i in np.linspace(0, total - 1, MAX_FRAMES).round().astype(int)]
    h, w = frames[0].shape[:2]
    out = np.full((len(frames), 65, 3), np.nan, np.float32)
    hand = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
        base_options=mpp.BaseOptions(model_asset_path=HAND), running_mode=vision.RunningMode.VIDEO, num_hands=2,
        min_hand_detection_confidence=0.3, min_hand_presence_confidence=0.3, min_tracking_confidence=0.3))
    pose = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
        base_options=mpp.BaseOptions(model_asset_path=POSE), running_mode=vision.RunningMode.VIDEO, num_poses=1))
    for t, bgr in enumerate(frames):
        ts = (t + 1) * 33
        img = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)))
        pr = pose.detect_for_video(img, ts)
        if pr.pose_landmarks:
            out[t, :N_POSE] = [[p.x, p.y, p.z] for p in pr.pose_landmarks[0][:N_POSE]]
        hr = hand.detect_for_video(img, ts)
        for lms, hd in zip(hr.hand_landmarks, hr.handedness):
            side = 0 if hd[0].category_name == 'Left' else 1
            s = N_POSE + side * N_HAND
            if not np.isnan(out[t, s, 0]):
                s = N_POSE + (1 - side) * N_HAND
            out[t, s:s + N_HAND] = [[p.x, p.y, p.z] for p in lms]
    hand.close(); pose.close()
    out[..., 0] *= w / h
    return out.astype(np.float16), total


def fix_hands(x):
    x = x.copy()
    lw, rw, a, b = x[:, 15, :2], x[:, 16, :2], x[:, 23, :2], x[:, 44, :2]
    d = lambda p, q: np.linalg.norm(p - q, axis=-1)
    with np.errstate(all='ignore'):
        keep = np.nansum(np.stack([d(a, lw), d(b, rw)]), 0)
        swap = np.nansum(np.stack([d(a, rw), d(b, lw)]), 0)
    s = swap < keep
    if s.any():
        tmp = x[s, LH].copy(); x[s, LH] = x[s, RH]; x[s, RH] = tmp
    return x


def featurize(x):
    xy = x[..., :2].astype(np.float32)
    with np.errstate(all='ignore'):
        sh = (xy[:, 11] + xy[:, 12]) / 2
        center = np.nanmean(sh, axis=0)
        width = np.nanmean(np.linalg.norm(xy[:, 11] - xy[:, 12], axis=-1))
        if not np.all(np.isfinite(center)):
            center = np.nanmean(xy.reshape(-1, 2), axis=0)
        if not np.isfinite(width) or width < 1e-3:
            width = 0.3
        center = np.nan_to_num(center)
        g = (xy - center) / width
        hands = []
        for sl in (LH, RH):
            hnd = g[:, sl]
            rel = hnd - hnd[:, :1]
            size = np.nanmax(np.linalg.norm(rel, axis=-1), axis=1, keepdims=True)
            hands.append(rel / np.where(size > 1e-4, size, 1)[..., None])
    present = np.stack([np.isfinite(g[:, 23, 0]), np.isfinite(g[:, 44, 0]), np.isfinite(g[:, 0, 0])], 1).astype(np.float32)
    pos = np.concatenate([g.reshape(len(g), -1)] + [h.reshape(len(h), -1) for h in hands], 1)
    pos = np.nan_to_num(pos, nan=0.0)
    vel = np.diff(pos, axis=0, prepend=pos[:1])
    return np.concatenate([pos, vel, present], 1).astype(np.float32)


def build_model(sd, n_classes):
    import torch, torch.nn as nn, torch.nn.functional as F

    class ECA(nn.Module):
        def __init__(self, k=5):
            super().__init__(); self.conv = nn.Conv1d(1, 1, k, padding=k // 2, bias=False)
        def forward(self, x, keep):
            m = (x * keep).sum(1) / keep.sum(1).clamp(min=1)
            return x * torch.sigmoid(self.conv(m[:, None]))

    class Conv1DBlock(nn.Module):
        def __init__(self, d, k=17, expand=2, drop=0.2):
            super().__init__()
            e = d * expand
            self.inp = nn.Linear(d, e)
            self.dw = nn.Conv1d(e, e, k, padding=k // 2, groups=e)
            self.bn = nn.BatchNorm1d(e, momentum=0.05)
            self.eca = ECA(); self.out = nn.Linear(e, d); self.drop = nn.Dropout(drop)
        def forward(self, x, keep):
            h = F.silu(self.inp(x)) * keep
            h = self.bn(self.dw(h.transpose(1, 2))).transpose(1, 2)
            return (x + self.drop(self.out(self.eca(h, keep)))) * keep

    class TransformerBlock(nn.Module):
        def __init__(self, d, heads=4, expand=2, drop=0.2):
            super().__init__()
            self.n1, self.n2 = nn.LayerNorm(d), nn.LayerNorm(d)
            self.attn = nn.MultiheadAttention(d, heads, dropout=drop, batch_first=True)
            self.ff = nn.Sequential(nn.Linear(d, d * expand), nn.SiLU(), nn.Dropout(drop), nn.Linear(d * expand, d))
            self.drop = nn.Dropout(drop)
        def forward(self, x, pad, keep):
            h = self.n1(x)
            x = x + self.drop(self.attn(h, h, h, key_padding_mask=pad, need_weights=False)[0])
            return (x + self.drop(self.ff(self.n2(x)))) * keep

    class SignNet(nn.Module):
        def __init__(self, in_dim, n, d=192, repeats=2, drop=0.2, head_drop=0.4):
            super().__init__()
            self.stem = nn.Sequential(nn.Linear(in_dim, d, bias=False), nn.LayerNorm(d))
            blocks = []
            for _ in range(repeats):
                blocks += [Conv1DBlock(d, drop=drop) for _ in range(3)] + [TransformerBlock(d, drop=drop)]
            self.blocks = nn.ModuleList(blocks)
            self.top = nn.Linear(d, 2 * d)
            self.head = nn.Sequential(nn.Dropout(head_drop), nn.Linear(2 * d, n))
        def forward(self, x, pad):
            keep = (~pad).unsqueeze(-1).to(x.dtype)
            h = self.stem(x) * keep
            for b in self.blocks:
                h = b(h, pad, keep) if isinstance(b, TransformerBlock) else b(h, keep)
            h = F.silu(self.top(h)) * keep
            return self.head(h.sum(1) / keep.sum(1).clamp(min=1))

    torch.backends.mha.set_fastpath_enabled(False)      # the fused eval path cannot be exported
    m = SignNet(431, n_classes)
    m.load_state_dict(sd, strict=True)
    return m.eval()


def jnum(a, nd):
    return [None if not np.isfinite(v) else round(float(v), nd) for v in np.asarray(a, np.float64).ravel()]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--clips')
    ap.add_argument('--landmarks-from', help='parity_fixtures.json whose raw landmarks are reused when no clips exist')
    ap.add_argument('--checkpoint', default=DEFAULT_CKPT)
    ap.add_argument('--version', default='asl-wlasl2000-v2')
    ap.add_argument('--reference-out')
    a = ap.parse_args()
    if bool(a.clips) == bool(a.landmarks_from):
        ap.error('give exactly one of --clips or --landmarks-from')
    VERSION, OUT = a.version, os.path.join(ROOT, 'public', 'models', a.version)

    import torch, onnx, onnxruntime as ort
    ck = torch.load(a.checkpoint, map_location='cpu', weights_only=True)
    assert ck['feat_dim'] == 431 and ck['max_frames'] == MAX_FRAMES

    if a.clips:
        picks = json.load(open(os.path.join(a.clips, 'picks.json')))
        with mp_.Pool(min(4, os.cpu_count() or 1)) as pool:
            ex = pool.map(extract, [os.path.join(a.clips, p['video_id'] + '.mp4') for p in picks], chunksize=1)
    else:
        old = json.load(open(a.landmarks_from, encoding='utf-8'))['fixtures']
        picks = [dict(video_id=f['video_id'], gloss=f['gloss'], label=ck['glosses'].index(f['gloss'])) for f in old]
        ex = [(np.array([np.nan if v is None else v for v in f['landmarks']], np.float32).reshape(-1, 65, 3), None)
              for f in old]
    model = build_model(ck['model'], ck['num_classes'])
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, 'model.onnx')
    T = torch.export.Dim('frames', min=2, max=MAX_FRAMES)
    torch.onnx.export(model, (torch.randn(1, 40, 431), torch.zeros(1, 40, dtype=torch.bool)), path,
                      input_names=['x', 'pad'], output_names=['logits'], opset_version=18, dynamo=True,
                      dynamic_shapes={'x': {1: T}, 'pad': {1: T}}, external_data=False)
    onnx.checker.check_model(path)
    sess = ort.InferenceSession(path, providers=['CPUExecutionProvider'])

    worst, t1, t5, ref, fixtures = 0.0, 0, 0, [], []
    for k, (p, (raw, total)) in enumerate(zip(picks, ex)):
        f = featurize(fix_hands(raw.astype(np.float32)))
        pad = np.zeros((1, len(f)), bool)
        with torch.no_grad():
            pt = model(torch.from_numpy(f)[None], torch.from_numpy(pad)).numpy()[0]
        ox = sess.run(None, {'x': f[None], 'pad': pad})[0][0]
        worst = max(worst, float(np.abs(pt - ox).max()))
        prob = np.exp(pt - pt.max()); prob /= prob.sum()
        top = np.argsort(-pt)[:5]
        t1 += int(top[0] == p['label']); t5 += int(p['label'] in top)
        ref.append(dict(video_id=p['video_id'], gloss=p['gloss'], video_frames=total, frames=len(f),
                        top5=[[ck['glosses'][i], round(float(prob[i]), 4)] for i in top]))
        if k < 3:
            fixtures.append(dict(video_id=p['video_id'], gloss=p['gloss'], frames=len(f), landmarks=jnum(raw, 7),
                                 features=jnum(f, 6), logits=jnum(pt, 5)))
    print(f'ONNX vs PyTorch, {len(picks)} clips, lengths {sorted({r["frames"] for r in ref})}: max abs diff {worst:.2e}')
    print(f'sanity on these clips only (NOT the test score): top-1 {t1}/{len(picks)}, top-5 {t5}/{len(picks)}')
    assert worst < 1e-3

    sha = lambda q: hashlib.sha256(open(q, 'rb').read()).hexdigest()
    dump = lambda name, o, **kw: json.dump(o, open(os.path.join(OUT, name), 'w', encoding='utf-8'), **kw)
    dump('labels.json', ck['glosses'])
    dump('preprocessing.json', dict(
        version=VERSION, arch='SignNet', checkpoint=os.path.basename(a.checkpoint), max_frames=MAX_FRAMES, n_points=65, feat_dim=431,
        steps=['sample_frames', 'detect', 'x*=w/h', 'float16', 'fix_hands', 'featurize'], frame_step_ms=33,
        mediapipe=dict(version=MP_VERSION, num_hands=2, hand_confidence=0.3, num_poses=1, pose_confidence=0.5,
                       hand_sha256=sha(HAND), pose_sha256=sha(POSE)), model_sha256=sha(path)), indent=2)
    dump('parity_fixtures.json', dict(version=VERSION, fixtures=fixtures))
    if a.reference_out:
        json.dump(ref, open(a.reference_out, 'w'), indent=1)
    print({n: os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT)})


if __name__ == '__main__':
    main()
