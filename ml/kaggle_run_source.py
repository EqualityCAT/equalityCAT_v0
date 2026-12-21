


# ---------------- CONFIG ----------------
NUM_CLASSES = 2000          # must match NUM_CLASSES in your Colab notebook
MAX_FRAMES  = 64
SEED        = 42
PRE_EPOCHS  = 60            # ISLR pretraining (~1 min/epoch on a T4)
FT_EPOCHS   = 100           # WLASL fine-tuning
# ----------------------------------------
import os, glob, json, time
import numpy as np, pandas as pd
OUT = '/kaggle/working'

def find(pattern):
    hits = sorted(glob.glob(f'/kaggle/input/**/{pattern}', recursive=True))
    return hits
islr_map = find('sign_to_prediction_index_map.json')
ISLR_ROOT = os.path.dirname(islr_map[0]) if islr_map else None
WLASL_SHARDS = find('shard_*.npz')
WLASL_JSON = find('WLASL_v0.3.json')
OLD_PRE = find('pre_best.pt')                  # attach an earlier run's output to skip pretraining
print('ISLR competition data :', ISLR_ROOT or '❌ not attached (Add Input → Competitions → asl-signs)')
print('WLASL landmark shards :', len(WLASL_SHARDS), '' if WLASL_SHARDS else '(none attached: pretraining only)')
print('earlier pre_best.pt   :', OLD_PRE[0] if OLD_PRE else 'none (will pretrain)')
get_ipython().getoutput("nvidia-smi --query-gpu=name,memory.total --format=csv")





import numpy as np, warnings
warnings.filterwarnings('ignore', message='All-NaN')   # frames with a missing hand are expected

N_POSE, N_HAND = 23, 21
LH, RH = slice(23, 44), slice(44, 65)
# left<->right pose pairs for mirroring (MediaPipe pose indices 0-22)
FLIP_POSE = [0, 4, 5, 6, 1, 2, 3, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15, 18, 17, 20, 19, 22, 21]

def fix_hands(x):
    # Put each hand in the slot of the pose wrist it's nearest to (pose 15 = left wrist, 16 = right wrist).
    x = x.copy()
    lw, rw, a, b = x[:, 15, :2], x[:, 16, :2], x[:, 23, :2], x[:, 44, :2]
    d = lambda p, q: np.linalg.norm(p - q, axis=-1)
    with np.errstate(all='ignore'):
        keep = np.nansum(np.stack([d(a, lw), d(b, rw)]), 0)
        swap = np.nansum(np.stack([d(a, rw), d(b, lw)]), 0)
    s = swap < keep                                            # NaN distances count as 0 -> no swap
    if s.any():
        tmp = x[s, LH].copy(); x[s, LH] = x[s, RH]; x[s, RH] = tmp
    return x

def augment(x, rng):
    # x: (T, 65, 3) float32 with NaNs, raw MediaPipe coordinates
    x = x.copy()
    if rng.random() < 0.5:                                   # mirror = left-handed signer
        x[..., 0] = -x[..., 0]
        x = np.concatenate([x[:, :N_POSE][:, FLIP_POSE], x[:, RH], x[:, LH]], axis=1)
    x[..., 0] *= rng.uniform(0.8, 1.25)                      # aspect-ratio jitter (ISLR vs WLASL)
    a = np.deg2rad(rng.uniform(-15, 15))                     # rotate / scale / shear
    s = rng.uniform(0.85, 1.15)
    sh = rng.uniform(-0.1, 0.1)
    M = s * np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]) @ np.array([[1, sh], [0, 1]])
    x[..., :2] = x[..., :2] @ M.T
    T = len(x)                                               # speed change + random crop
    newT = max(4, int(round(T * rng.uniform(0.8, 1.2))))
    x = x[np.linspace(0, T - 1, newT).round().astype(int)]
    if len(x) > 8 and rng.random() < 0.5:
        keep = int(len(x) * rng.uniform(0.8, 1.0))
        st = rng.integers(0, len(x) - keep + 1)
        x = x[st:st + keep]
    return x

def featurize(x):
    # (T, 65, 3) -> (T, F). Body-centred, shoulder-scaled 2D coords + hand-local shape + velocities.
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
        g = (xy - center) / width                                  # (T,65,2) global
        hands = []
        for sl in (LH, RH):                                        # hand shape, wrist-relative
            hnd = g[:, sl]
            rel = hnd - hnd[:, :1]
            size = np.nanmax(np.linalg.norm(rel, axis=-1), axis=1, keepdims=True)
            hands.append(rel / np.where(size > 1e-4, size, 1)[..., None])
    present = np.stack([np.isfinite(g[:, 23, 0]), np.isfinite(g[:, 44, 0]),
                        np.isfinite(g[:, 0, 0])], 1).astype(np.float32)
    pos = np.concatenate([g.reshape(len(g), -1)] + [h.reshape(len(h), -1) for h in hands], 1)
    pos = np.nan_to_num(pos, nan=0.0)
    vel = np.diff(pos, axis=0, prepend=pos[:1])
    return np.concatenate([pos, vel, present], 1).astype(np.float32)

FEAT_DIM = featurize(np.zeros((2, 65, 3), np.float32)).shape[1]
print('feature dim:', FEAT_DIM)


import torch, math, glob
from torch.utils.data import Dataset, DataLoader
NUM_WORKERS = min(4, os.cpu_count() or 2)

def load_shards(pattern):
    out = {}
    for fpath in sorted(glob.glob(pattern)):
        z = np.load(fpath)
        for vid, arr in zip(z['ids'], np.split(z['data'], np.cumsum(z['lengths'])[:-1])):
            out[str(vid)] = arr
    return out

class SignDataset(Dataset):
    # store: dict id -> (T,65,3) float16 array
    def __init__(self, store, ids, labels, train):
        self.store, self.ids, self.labels, self.train = store, list(ids), list(labels), train
    def __len__(self): return len(self.ids)
    def __getitem__(self, i):
        x = fix_hands(self.store[self.ids[i]].astype(np.float32))
        if self.train:
            x = augment(x, np.random.default_rng())
        if len(x) > MAX_FRAMES:
            x = x[np.linspace(0, len(x) - 1, MAX_FRAMES).round().astype(int)]
        return torch.from_numpy(featurize(x)), self.labels[i]

def collate(batch):
    xs, ys = zip(*batch)
    T = max(len(x) for x in xs)
    out = torch.zeros(len(xs), T, xs[0].shape[1])
    pad = torch.ones(len(xs), T, dtype=torch.bool)          # True = padding
    for i, x in enumerate(xs):
        out[i, :len(x)] = x; pad[i, :len(x)] = False
    return out, pad, torch.tensor(ys)

def make_loader(ds, bs, train):
    return DataLoader(ds, bs, shuffle=train, num_workers=NUM_WORKERS, collate_fn=collate,
                      drop_last=train and len(ds) > bs, persistent_workers=train)





import torch.nn as nn, torch.nn.functional as F

class ECA(nn.Module):                       # efficient channel attention
    def __init__(self, k=5):
        super().__init__(); self.conv = nn.Conv1d(1, 1, k, padding=k // 2, bias=False)
    def forward(self, x, keep):             # x (B,T,C), keep (B,T,1)
        m = (x * keep).sum(1) / keep.sum(1).clamp(min=1)
        return x * torch.sigmoid(self.conv(m[:, None]))       # (B,1,C) gate

class Conv1DBlock(nn.Module):
    def __init__(self, d, k=17, expand=2, drop=0.2):
        super().__init__()
        e = d * expand
        self.inp = nn.Linear(d, e)
        self.dw = nn.Conv1d(e, e, k, padding=k // 2, groups=e)
        self.bn = nn.BatchNorm1d(e, momentum=0.05)
        self.eca = ECA()
        self.out = nn.Linear(e, d)
        self.drop = nn.Dropout(drop)
    def forward(self, x, keep):
        h = F.silu(self.inp(x)) * keep
        h = self.bn(self.dw(h.transpose(1, 2))).transpose(1, 2)
        h = self.eca(h, keep)
        return (x + self.drop(self.out(h))) * keep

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
    def __init__(self, in_dim, n_classes, d=192, repeats=2, drop=0.2, head_drop=0.4):
        super().__init__()
        self.stem = nn.Sequential(nn.Linear(in_dim, d, bias=False), nn.LayerNorm(d))
        blocks = []
        for _ in range(repeats):
            blocks += [Conv1DBlock(d, drop=drop) for _ in range(3)] + [TransformerBlock(d, drop=drop)]
        self.blocks = nn.ModuleList(blocks)
        self.top = nn.Linear(d, 2 * d)
        self.head = nn.Sequential(nn.Dropout(head_drop), nn.Linear(2 * d, n_classes))
    def forward(self, x, pad):
        keep = (~pad).unsqueeze(-1).to(x.dtype)
        h = self.stem(x) * keep
        for b in self.blocks:
            h = b(h, pad, keep) if isinstance(b, TransformerBlock) else b(h, keep)
        h = F.silu(self.top(h)) * keep
        h = h.sum(1) / keep.sum(1).clamp(min=1)                  # masked average pool
        return self.head(h)

device = 'cuda' if torch.cuda.is_available() else 'cpu'
print('device:', device, '(switch to a T4 GPU runtime for training)' if device == 'cpu' else '')
print(f'params: {sum(p.numel() for p in SignNet(FEAT_DIM, 250).parameters()) / 1e6:.2f} M')


# Generic train/eval helpers (resumable, checkpoint every epoch to Drive).
import time
@torch.no_grad()
def evaluate(model, loader):
    model.eval()
    n = top1 = top5 = 0
    for x, pad, y in loader:
        x, pad, y = x.to(device), pad.to(device), y.to(device)
        with torch.autocast(device_type=device, dtype=torch.float16, enabled=device == 'cuda'):
            logits = model(x, pad)
        k = min(5, logits.shape[1])
        pred = logits.topk(k, 1).indices
        top1 += (pred[:, 0] == y).sum().item()
        top5 += (pred == y[:, None]).any(1).sum().item()
        n += len(y)
    return top1 / max(n, 1), top5 / max(n, 1)

def fit(model, param_groups, train_loader, val_loader, epochs, warmup, ckpt_dir, prefix, meta, wd=0.05):
    opt = torch.optim.AdamW(param_groups, weight_decay=wd)
    spe = len(train_loader); total, warm = epochs * spe, warmup * spe
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt, lambda s: s / max(1, warm) if s < warm else 0.5 * (1 + math.cos(math.pi * (s - warm) / max(1, total - warm))))
    scaler = torch.amp.GradScaler(enabled=device == 'cuda')
    crit = nn.CrossEntropyLoss(label_smoothing=0.1)
    start, best, history = 0, -1.0, []
    last_path, best_path = f'{ckpt_dir}/{prefix}_last.pt', f'{ckpt_dir}/{prefix}_best.pt'
    if os.path.exists(last_path):                             # resume after a disconnect
        ck = torch.load(last_path, map_location=device, weights_only=False)
        model.load_state_dict(ck['model']); opt.load_state_dict(ck['opt'])
        sched.load_state_dict(ck['sched']); scaler.load_state_dict(ck['scaler'])
        start, best, history = ck['epoch'] + 1, ck['best'], ck['history']
        print(f'resumed {prefix} from epoch {start}, best val top-1 {best:.3f}')
    for epoch in range(start, epochs):
        model.train(); tot = 0.0; t0 = time.time()
        for x, pad, y in train_loader:
            x, pad, y = x.to(device), pad.to(device), y.to(device)
            with torch.autocast(device_type=device, dtype=torch.float16, enabled=device == 'cuda'):
                loss = crit(model(x, pad), y)
            opt.zero_grad(set_to_none=True)
            scaler.scale(loss).backward()
            scaler.unscale_(opt); nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(opt); scaler.update(); sched.step()
            tot += loss.item()
        v1, v5 = evaluate(model, val_loader)
        history.append(dict(epoch=epoch, loss=tot / spe, val_top1=v1, val_top5=v5))
        if v1 > best:
            best = v1
            torch.save(dict(model=model.state_dict(), **meta), best_path)
        torch.save(dict(model=model.state_dict(), opt=opt.state_dict(), sched=sched.state_dict(),
                        scaler=scaler.state_dict(), epoch=epoch, best=best, history=history), last_path)
        print(f'{prefix} ep {epoch:3d} | loss {tot / spe:.3f} | val top1 {v1:.3f} top5 {v5:.3f} | '
              f'best {best:.3f} | {time.time() - t0:.0f}s', flush=True)
    return best_path, history





import multiprocessing as mproc, sys
# The worker function lives in a small module so the worker processes can import it.
open('/tmp/islr_convert.py', 'w').write("""
import numpy as np, pandas as pd
SEL = np.r_[489:512, 468:489, 522:543]
def convert(item):
    sid, path, max_frames = item
    try:
        a = pd.read_parquet(path, columns=['x', 'y', 'z']).to_numpy(np.float32).reshape(-1, 543, 3)[:, SEL]
        if len(a) > max_frames:
            a = a[np.linspace(0, len(a) - 1, max_frames).round().astype(int)]
        return str(sid), a.astype(np.float16)
    except Exception as e:
        print('FAILED', sid, e)
        return str(sid), None
""")
sys.path.insert(0, '/tmp'); import islr_convert

PRE_PATH = OLD_PRE[0] if OLD_PRE else f'{OUT}/pre_best.pt'
if not OLD_PRE:
    assert ISLR_ROOT, 'Attach the asl-signs competition data (Add Input → Competitions).'
    im = pd.read_csv(f'{ISLR_ROOT}/train.csv')
    sign_map = json.load(open(f'{ISLR_ROOT}/sign_to_prediction_index_map.json'))
    items = [(s, f'{ISLR_ROOT}/{p}', MAX_FRAMES) for s, p in zip(im.sequence_id, im.path)]
    ISLR, t0 = {}, time.time()
    with mproc.get_context('fork').Pool(os.cpu_count()) as pool:
        for k, (sid, a) in enumerate(pool.imap_unordered(islr_convert.convert, items, chunksize=256), 1):
            if a is not None and len(a):
                ISLR[sid] = a
            if k % 10000 == 0:
                print(f'{k}/{len(items)} converted | {time.time() - t0:.0f}s', flush=True)
    print(f'ISLR: {len(ISLR)} sequences in memory ✅ ({time.time() - t0:.0f}s)')





if not OLD_PRE:
    im['sid'] = im.sequence_id.astype(str)
    im = im[im.sid.isin(ISLR)].copy()
    im['label'] = im.sign.map(sign_map)
    held = sorted(im.participant_id.unique())[:2]
    itr, iva = im[~im.participant_id.isin(held)], im[im.participant_id.isin(held)]
    print(f'train {len(itr)} | val {len(iva)} (held-out signers {held})')
    pre_train = make_loader(SignDataset(ISLR, itr.sid, itr.label, True), 128, True)
    pre_val = make_loader(SignDataset(ISLR, iva.sid, iva.label, False), 256, False)
    torch.manual_seed(SEED)
    pre_model = SignNet(FEAT_DIM, len(sign_map)).to(device)
    PRE_PATH, pre_hist = fit(pre_model, [dict(params=pre_model.parameters(), lr=1e-3)], pre_train, pre_val,
                             PRE_EPOCHS, 3, OUT, 'pre',
                             dict(feat_dim=FEAT_DIM, n_classes=len(sign_map), signs=sign_map, arch='SignNet'))
    pre_best = max(h['val_top1'] for h in pre_hist)
    with open(f'{OUT}/results.txt', 'a') as f:
        f.write(f'ISLR pretrain: best val top-1 {pre_best:.3f} (2 unseen signers)\n')
    del pre_train, pre_val, ISLR
    os.remove(f'{OUT}/pre_last.pt')                   # only needed for resuming; keeps the Output tab tidy
print('pretrained model:', PRE_PATH)





if WLASL_SHARDS and WLASL_JSON:
    LM = {}
    for p in WLASL_SHARDS:
        z = np.load(p)
        for vid, arr in zip(z['ids'], np.split(z['data'], np.cumsum(z['lengths'])[:-1])):
            LM[str(vid)] = arr
    wlasl = json.load(open(WLASL_JSON[0]))
    rows = [dict(video_id=i['video_id'], label=c, split=i['split'], gloss=e['gloss'])
            for c, e in enumerate(wlasl[:NUM_CLASSES]) for i in e['instances'] if i['video_id'] in LM]
    df = pd.DataFrame(rows).sort_values('video_id').reset_index(drop=True)
    GLOSSES = [e['gloss'] for e in wlasl[:NUM_CLASSES]]
    splits = {s: df[df.split == s] for s in ('train', 'val', 'test')}
    print(f'WLASL{NUM_CLASSES}: ' + ', '.join(f'{s} {len(v)}' for s, v in splits.items()))
    mk = lambda s, bs, tr: make_loader(SignDataset(LM, splits[s].video_id, splits[s].label, tr), bs, tr)
    loaders = {'train': mk('train', 64, True), 'val': mk('val', 128, False), 'test': mk('test', 128, False)}

    torch.manual_seed(SEED)
    model = SignNet(FEAT_DIM, NUM_CLASSES).to(device)
    sd = torch.load(PRE_PATH, map_location=device, weights_only=False)['model']
    model.load_state_dict({k: v for k, v in sd.items() if not k.startswith('head.')}, strict=False)
    head = list(model.head.parameters()); hid = {id(p) for p in head}
    body = [p for p in model.parameters() if id(p) not in hid]
    meta = dict(num_classes=NUM_CLASSES, feat_dim=FEAT_DIM, max_frames=MAX_FRAMES, glosses=GLOSSES, arch='SignNet')
    ft_path, ft_hist = fit(model, [dict(params=body, lr=3e-4), dict(params=head, lr=1e-3)],
                           loaders['train'], loaders['val'], FT_EPOCHS, 3, OUT, 'ft', meta)
    model.load_state_dict(torch.load(ft_path, map_location=device, weights_only=False)['model'])
    t1, t5 = evaluate(model, loaders['test'])
    msg = f'WLASL{NUM_CLASSES} TEST top-1 {t1:.3f} | top-5 {t5:.3f} ({len(splits["test"])} clips)'
    print(msg)
    with open(f'{OUT}/results.txt', 'a') as f:
        f.write(msg + '\n')
    json.dump(GLOSSES, open(f'{OUT}/label_map.json', 'w'))
    os.remove(f'{OUT}/ft_last.pt')

    import matplotlib.pyplot as plt
    h = pd.DataFrame(ft_hist)
    fig, ax = plt.subplots(1, 2, figsize=(12, 4))
    ax[0].plot(h.epoch, h.loss); ax[0].set_title('train loss')
    ax[1].plot(h.epoch, h.val_top1, label='val top-1'); ax[1].plot(h.epoch, h.val_top5, label='val top-5')
    ax[1].legend(); ax[1].set_title('WLASL validation accuracy')
    plt.savefig(f'{OUT}/curves.png', dpi=100); plt.show()
else:
    print('No WLASL landmarks attached: only pretrained. Download pre_best.pt from the Output tab.')
print(open(f'{OUT}/results.txt').read() if os.path.exists(f'{OUT}/results.txt') else '')
