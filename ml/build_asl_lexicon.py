"""Build the ASL PoC sign lexicon: one landmark clip per WLASL gloss, shown as a skeleton in the app.

    python ml/build_asl_lexicon.py --first 100          # WLASL100: the first 100 glosses
    python ml/build_asl_lexicon.py --first 2000         # all; existing glosses are kept unless --rebuild

Reads wlasl-complete/ (WLASL_v0.3.json + videos/, git-ignored, never published) and writes
public/lexicon/asl-wlasl-v1/<file>.json + index.json (roadmap 3.4) and ml/lexicon_build_report.json.
Only landmarks leave this script: no video, no image, no signer id.

Per gloss: up to 3 *train* clips (lowest variation id first) are extracted with the same MediaPipe Tasks
setup as the recogniser (roadmap 3.1, lite pose + hands, confidence 0.3), restricted to the clip's frame
range. The clip with the most frames showing both hands wins; ties go to the longer clip (roadmap 5a).
Clean-up, methods adapted from sign.mt's MIT-licensed `spoken-to-signed-translation` and
`pose-anonymization` (our own code, our landmark layout):
  1. trim to the active signing span: a wrist above its elbow, plus 5 frames each side;
  2. hide a hand resting low near the hip, so no frozen hand floats in the air;
  3. remove the signer's body shape: each body point is moved from this signer's resting position
     to an average one (hands and wrists keep their real movement);
  4. light 3-frame smoothing of the movement.
Coordinates are centred on the shoulders and scaled by shoulder width, rounded to 3 decimals
(pose_world to 2: about 3 mm at a typical shoulder width). index.json also gets `aliases` (plural and
third-person -s forms, e.g. books -> book), see add_aliases().

    python ml/build_asl_lexicon.py --repack             # re-round existing files + rebuild aliases, no MediaPipe

Needs: numpy opencv-python mediapipe (the versions used for the model export).
"""
import argparse, json, multiprocessing as mp_, os, re, time
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'wlasl-complete')
VERSION = 'asl-wlasl-v1'
OUT = os.path.join(ROOT, 'public', 'lexicon', VERSION)
REPORT = os.path.join(ROOT, 'ml', 'lexicon_build_report.json')
MP_DIR = os.path.join(ROOT, 'public', 'mediapipe', '1.2.3')
HAND_TASK, POSE_TASK = os.path.join(MP_DIR, 'hand_landmarker.task'), os.path.join(MP_DIR, 'pose_landmarker_lite.task')
CANDIDATES = 3
L_SH, R_SH, L_EL, R_EL, L_WR, R_WR, L_HIP, R_HIP = 11, 12, 13, 14, 15, 16, 23, 24
HAND_LIKE = [15, 16, 17, 18, 19, 20, 21, 22]  # pose wrists and finger points: keep real movement
LOWER = list(range(23, 33))  # hips and legs: often outside WLASL's waist-up framing
MIN_VISIBILITY = 0.5
DECIMALS, WORLD_DECIMALS = 3, 2  # 0.001 shoulder width is far below a screen pixel; world only feeds the 3D avatar
IRREGULAR = {'man': 'men', 'woman': 'women', 'child': 'children', 'person': 'people', 'foot': 'feet',
             'tooth': 'teeth', 'mouse': 'mice', 'goose': 'geese', 'knife': 'knives', 'leaf': 'leaves',
             'wife': 'wives', 'life': 'lives', 'wolf': 'wolves', 'fish': 'fish', 'sheep': 'sheep', 'deer': 'deer'}
# Glosses WLASL lists only in the plural: their singular points to them. Hand-picked, because stripping
# a final -s blindly maps e.g. "hi" to HIS or "alway" to ALWAYS.
SINGULAR_OF = {'boot': 'boots', 'glove': 'gloves', 'grape': 'grapes', 'parent': 'parents', 'shoe': 'shoes',
               'sock': 'socks', 'stair': 'stairs', 'pant': 'pants', 'scissor': 'scissors'}


def slug(gloss):
    return re.sub(r'[^a-z0-9]+', '-', gloss.lower()).strip('-')


def extract(job):
    """One clip -> dict of float arrays (NaN = missing), in image coordinates with x scaled by width/height."""
    import cv2, mediapipe as mp
    from mediapipe.tasks import python as mpp
    from mediapipe.tasks.python import vision
    video_id, start, end, fps = job
    cap = cv2.VideoCapture(os.path.join(DATA, 'videos', f'{video_id}.mp4'))
    frames, index = [], 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        index += 1  # WLASL frame numbers are 1-based; frame_end -1 means "to the end"
        if index >= start and (end < 0 or index <= end):
            frames.append(frame)
    cap.release()
    if len(frames) < 2:
        return video_id, None
    h, w = frames[0].shape[:2]
    T = len(frames)
    out = {k: np.full((T, n, 3), np.nan, np.float32) for k, n in (('pose', 33), ('world', 33), ('a', 21), ('b', 21))}
    out['vis'] = np.zeros((T, 33), np.float32)
    hand = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
        base_options=mpp.BaseOptions(model_asset_path=HAND_TASK), running_mode=vision.RunningMode.VIDEO, num_hands=2,
        min_hand_detection_confidence=0.3, min_hand_presence_confidence=0.3, min_tracking_confidence=0.3))
    pose = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
        base_options=mpp.BaseOptions(model_asset_path=POSE_TASK), running_mode=vision.RunningMode.VIDEO, num_poses=1))
    step = 1000.0 / (fps or 25)
    for t, bgr in enumerate(frames):
        ts = int(round((t + 1) * step))
        img = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)))
        pr = pose.detect_for_video(img, ts)
        if pr.pose_landmarks:
            out['pose'][t] = [[p.x, p.y, p.z] for p in pr.pose_landmarks[0]]
            out['world'][t] = [[p.x, p.y, p.z] for p in pr.pose_world_landmarks[0]]
            out['vis'][t] = [p.visibility or 0 for p in pr.pose_landmarks[0]]
        hr = hand.detect_for_video(img, ts)
        for k, lms in zip(('a', 'b'), hr.hand_landmarks[:2]):
            out[k][t] = [[p.x, p.y, p.z] for p in lms]
    hand.close(); pose.close()
    for k in ('pose', 'a', 'b'):
        out[k][..., 0] *= w / h
    return video_id, out


def assign_hands(clip):
    """Put each detected hand on the side of the nearest pose wrist (signer's own left/right)."""
    pose, a, b = clip['pose'], clip['a'], clip['b']
    T = len(pose)
    left, right = np.full((T, 21, 3), np.nan, np.float32), np.full((T, 21, 3), np.nan, np.float32)
    for t in range(T):
        lw, rw = pose[t, L_WR, :2], pose[t, R_WR, :2]
        for hnd in (a[t], b[t]):
            if np.isnan(hnd[0, 0]):
                continue
            dl, dr = np.linalg.norm(hnd[0, :2] - lw), np.linalg.norm(hnd[0, :2] - rw)
            side = left if (np.isnan(dr) or (not np.isnan(dl) and dl <= dr)) else right
            if not np.isnan(side[t, 0, 0]):  # both hands nearest the same wrist: use the other side
                side = right if side is left else left
            side[t] = hnd
    return left, right


def both_hands_frames(left, right):
    return int(np.sum(~np.isnan(left[:, 0, 0]) & ~np.isnan(right[:, 0, 0])))


def active_span(pose, left, right, fps, pad=5, min_seconds=0.5):
    """Frames where a wrist is above its elbow (smaller y), plus `pad` frames each side; whole clip if none."""
    T = len(pose)
    with np.errstate(invalid='ignore'):
        up = (pose[:, L_WR, 1] < pose[:, L_EL, 1]) | (pose[:, R_WR, 1] < pose[:, R_EL, 1])
    active = up
    if not active.any():
        return 0, T
    first, last = int(np.argmax(active)), T - int(np.argmax(active[::-1]))
    if last - first < min_seconds * fps:  # low signs (e.g. PANTS, WOOD) barely raise a wrist: keep the clip, hand_span trims it
        return 0, T
    return max(0, first - pad), min(T, last + pad)


def hide_resting_hands(pose, left, right, fps, threshold=0.15, min_seconds=0.2):
    """Hide a hand whose wrist hangs near the hip (not signing). Frames without a visible hip keep their hands."""
    torso = np.nanmedian(np.concatenate([pose[:, L_HIP, 1] - pose[:, L_SH, 1], pose[:, R_HIP, 1] - pose[:, R_SH, 1]]))
    if not np.isfinite(torso) or torso <= 0:
        return
    min_frames = max(1, round(min_seconds * fps))
    before = left.copy(), right.copy()
    for hnd, wrist, hip in ((left, L_WR, L_HIP), (right, R_WR, R_HIP)):
        with np.errstate(invalid='ignore'):
            resting = (pose[:, hip, 1] - pose[:, wrist, 1]) / torso < threshold
        shown = ~resting  # a frame whose hip is unknown (NaN) keeps its hand: only hide what we can see resting
        shown &= ~np.isnan(hnd[:, 0, 0])
        edges = np.flatnonzero(np.diff(np.concatenate(([0], shown.astype(int), [0]))))
        for s, e in edges.reshape(-1, 2):
            if e - s < min_frames:
                shown[s:e] = False
        hnd[~shown] = np.nan
    if np.all(np.isnan(left[:, 0, 0])) and np.all(np.isnan(right[:, 0, 0])):
        left[:], right[:] = before  # the sign is made at the hips (e.g. PANTS): nothing here is resting


def hand_span(left, right, pad=3):
    """Drop leading and trailing frames with no visible hand, keeping `pad` of them each side."""
    has = ~np.isnan(left[:, 0, 0]) | ~np.isnan(right[:, 0, 0])
    if not has.any():
        return 0, len(left)
    first, last = int(np.argmax(has)), len(has) - int(np.argmax(has[::-1]))
    return max(0, first - pad), min(len(has), last + pad)


def normalize(points, center, width):
    return (points - center) / width


def smooth(x):
    """Centred 3-frame mean along time, ignoring missing values (NaN stays NaN)."""
    out = x.copy()
    for t in range(len(x)):
        window = x[max(0, t - 1):t + 2]
        with np.errstate(invalid='ignore'), np.testing.suppress_warnings() as sup:
            sup.filter(RuntimeWarning)
            m = np.nanmean(window, axis=0)
        keep = ~np.isnan(x[t])
        out[t][keep] = m[keep]
    return out


def resting_body(pose):
    """This signer's resting body: mean of the first 3 frames with a pose."""
    valid = [t for t in range(len(pose)) if not np.isnan(pose[t, L_SH, 0])][:3]
    return np.nanmean(pose[valid], axis=0) if valid else None


def to_list(a, decimals=DECIMALS):
    return [[[None if v is None or np.isnan(v) else round(float(v), decimals) for v in p] for p in f] for f in a]


def plural(word):
    if word in IRREGULAR:
        return IRREGULAR[word]
    if re.search(r'[^aeiou]y$', word):
        return word[:-1] + 'ies'
    if re.search(r'(s|x|z|ch|sh)$', word):
        return word + 'es'
    return word + 's'


def add_aliases(glosses):
    """{alias: gloss}. Plural / third-person -s of each one-word gloss (books -> book, eats -> eat) plus
    SINGULAR_OF. An alias never shadows a real gloss (CARD and CARDS are both glosses)."""
    known, aliases = set(glosses), {}
    for g in glosses:
        if re.fullmatch(r'[a-z]{2,}', g):
            p = plural(g)
            if p != g and p not in known and p not in aliases:
                aliases[p] = g
    for single, g in SINGULAR_OF.items():
        if g in known and single not in known:
            aliases[single] = g
    return dict(sorted(aliases.items()))


def repack():
    """Re-round every clip file and rebuild aliases without re-running MediaPipe."""
    index_path = os.path.join(OUT, 'index.json')
    index = json.load(open(index_path, encoding='utf-8'))
    before = after = 0
    for gloss, entry in index['glosses'].items():
        path = os.path.join(OUT, entry['file'])
        before += os.path.getsize(path)
        clip = json.load(open(path, encoding='utf-8'))
        for key in ('pose', 'left', 'right'):
            clip[key] = to_list(clip[key])
        clip['pose_world'] = to_list(clip['pose_world'], WORLD_DECIMALS)
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(clip, f, separators=(',', ':'))
        after += os.path.getsize(path)
    index['aliases'] = add_aliases(list(index['glosses']))
    with open(index_path, 'w', encoding='utf-8') as f:
        json.dump(index, f, indent=1)
    print(f'clips: {before / 1048576:.1f} MB -> {after / 1048576:.1f} MB; {len(index["aliases"])} aliases')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--first', type=int, default=100, help='build the first N glosses (WLASL order)')
    ap.add_argument('--rebuild', action='store_true', help='rebuild glosses already in index.json')
    ap.add_argument('--only', default='', help='comma-separated glosses to rebuild (within --first)')
    ap.add_argument('--workers', type=int, default=min(4, os.cpu_count() or 1))
    ap.add_argument('--repack', action='store_true', help='only re-round existing files and rebuild aliases')
    a = ap.parse_args()
    if a.repack:
        return repack()

    entries = json.load(open(os.path.join(DATA, 'WLASL_v0.3.json'), encoding='utf-8'))[:a.first]
    labels = json.load(open(os.path.join(ROOT, 'public', 'models', 'asl-wlasl2000-v2', 'labels.json'), encoding='utf-8'))
    assert [e['gloss'] for e in entries] == labels[:len(entries)], 'WLASL index order differs from the model labels'
    files = {slug(g) for g in labels}
    assert len(files) == len(labels), 'two glosses share a file name'

    os.makedirs(OUT, exist_ok=True)
    index_path = os.path.join(OUT, 'index.json')
    index = json.load(open(index_path, encoding='utf-8')) if os.path.exists(index_path) else \
        {'version': VERSION, 'source': 'WLASL v0.3, train split', 'glosses': {}, 'aliases': {}}
    only = {g.strip() for g in a.only.split(',') if g.strip()}
    todo = [e for e in entries if e['gloss'] in only] if only else \
        [e for e in entries if a.rebuild or e['gloss'] not in index['glosses']]

    jobs, plan = [], {}
    for e in todo:
        train = [i for i in e['instances'] if i['split'] == 'train'
                 and os.path.exists(os.path.join(DATA, 'videos', i['video_id'] + '.mp4'))]
        train.sort(key=lambda i: (i.get('variation_id', 0), i['video_id']))
        plan[e['gloss']] = train[:CANDIDATES]
        jobs += [(i['video_id'], i['frame_start'], i['frame_end'], i.get('fps') or 25) for i in train[:CANDIDATES]]
    print(f'{len(todo)} glosses to build, {len(jobs)} candidate clips, {a.workers} workers')

    t0 = time.time()
    with mp_.Pool(a.workers) as pool:
        extracted = dict(pool.imap_unordered(extract, jobs, chunksize=1))
    seconds = time.time() - t0
    print(f'extraction: {seconds:.0f} s ({seconds / max(1, len(jobs)):.2f} s per clip)')

    # Pick the best candidate per gloss.
    chosen, report = {}, {}
    for gloss, cands in plan.items():
        best, best_key = None, None
        for inst in cands:
            clip = extracted.get(inst['video_id'])
            if clip is None:
                continue
            left, right = assign_hands(clip)
            key = (both_hands_frames(left, right), len(left))
            if best_key is None or key > best_key:
                best, best_key = (inst, clip, left, right), key
        if best is None or best_key[0] == 0 and np.all(np.isnan(best[2][:, 0, 0])) and np.all(np.isnan(best[3][:, 0, 0])):
            report[gloss] = {'status': 'skipped', 'reason': 'no clip with a detected hand' if best else 'no readable train clip',
                             'candidates': len(cands)}
            continue
        chosen[gloss] = best

    # Average resting body (kept in index.json so later batches use the same one).
    if 'mean_body' not in index:
        bodies = []
        for inst, clip, left, right in chosen.values():
            rest = resting_body(clip['pose'])
            if rest is None:
                continue
            c, wdt = (rest[L_SH] + rest[R_SH]) / 2, np.linalg.norm(rest[L_SH, :2] - rest[R_SH, :2])
            if wdt > 1e-3:
                bodies.append(normalize(rest, c, wdt))
        index['mean_body'] = np.round(np.nanmedian(np.stack(bodies), axis=0), 4).tolist()
    mean_body = np.array(index['mean_body'], np.float32)

    for gloss, (inst, clip, left, right) in chosen.items():
        pose, world = clip['pose'].copy(), clip['world'].copy()
        hidden = clip['vis'] < MIN_VISIBILITY
        hidden[:, :LOWER[0]] = False  # only drop guessed hips/legs; arms are needed even when uncertain
        pose[hidden], world[hidden] = np.nan, np.nan
        fps = inst.get('fps') or 25
        s, e = active_span(pose, left, right, fps)
        pose, world, left, right = pose[s:e], world[s:e], left[s:e].copy(), right[s:e].copy()
        hide_resting_hands(pose, left, right, fps)
        s, e = hand_span(left, right)
        pose, world, left, right = pose[s:e], world[s:e], left[s:e], right[s:e]
        rest = resting_body(pose)
        with np.errstate(invalid='ignore'), np.testing.suppress_warnings() as sup:
            sup.filter(RuntimeWarning)
            center = np.nanmean((pose[:, L_SH] + pose[:, R_SH]) / 2, axis=0)
            width = np.nanmean(np.linalg.norm(pose[:, L_SH, :2] - pose[:, R_SH, :2], axis=-1))
            wcenter = np.nanmean((world[:, L_SH] + world[:, R_SH]) / 2, axis=0)
            wwidth = np.nanmean(np.linalg.norm(world[:, L_SH] - world[:, R_SH], axis=-1))
        if rest is None or not np.isfinite(width) or width < 1e-3:
            report[gloss] = {'status': 'skipped', 'reason': 'shoulders not found', 'video_id': inst['video_id']}
            continue
        pose, left, right = (normalize(x, center, width) for x in (pose, left, right))
        world = normalize(world, wcenter, wwidth) if np.isfinite(wwidth) and wwidth > 1e-6 else world * np.nan
        # Remove this signer's body shape: move body points from their resting place to the average one.
        offset = mean_body - normalize(rest, center, width)
        offset[HAND_LIKE] = 0
        pose = pose + offset[None]
        pose, world, left, right = (smooth(x) for x in (pose, world, left, right))
        T = len(pose)
        name = slug(gloss) + '.json'
        with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
            json.dump({'gloss': gloss, 'fps': fps, 'frames': T, 'pose': to_list(pose), 'pose_world': to_list(world, WORLD_DECIMALS),
                       'left': to_list(left), 'right': to_list(right)}, f, separators=(',', ':'))
        index['glosses'][gloss] = {'file': name, 'frames': T, 'fps': fps, 'source_video_id': inst['video_id']}
        report[gloss] = {'status': 'built', 'video_id': inst['video_id'], 'frames': T,
                         'both_hands_frames': both_hands_frames(left, right), 'candidates': len(plan[gloss]),
                         'bytes': os.path.getsize(os.path.join(OUT, name))}

    index['glosses'] = {g: index['glosses'][g] for g in labels if g in index['glosses']}  # model label order
    index['aliases'] = add_aliases(list(index['glosses']))
    with open(index_path, 'w', encoding='utf-8') as f:
        json.dump(index, f, indent=1)
    old = json.load(open(REPORT, encoding='utf-8')) if os.path.exists(REPORT) else {}
    old.update(report)
    with open(REPORT, 'w', encoding='utf-8') as f:
        json.dump({g: old[g] for g in labels if g in old}, f, indent=1)
    built = [r for r in report.values() if r['status'] == 'built']
    sizes = [r['bytes'] for r in built]
    print(f'built {len(built)} / {len(report)}; skipped: ' +
          (', '.join(f'{g} ({r["reason"]})' for g, r in report.items() if r['status'] != 'built') or 'none'))
    if sizes:
        print(f'file size: median {np.median(sizes) / 1024:.0f} KB, max {max(sizes) / 1024:.0f} KB, total {sum(sizes) / 1048576:.1f} MB')
    print(f'lexicon now has {len(index["glosses"])} glosses')


if __name__ == '__main__':
    main()
