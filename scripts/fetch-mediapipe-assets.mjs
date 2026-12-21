// Puts the pinned MediaPipe runtime and models in public/mediapipe/<version>/ so the app never uses a CDN.
// Runs before `npm run dev` and `npm run build`; does nothing when the files are already correct.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = path.join(root, 'node_modules', '@mediapipe', 'tasks-vision');
const { version } = JSON.parse(await readFile(path.join(pkgDir, 'package.json'), 'utf8'));
const { MEDIAPIPE_VERSION } = await import('../src/config/features.js');
if (version !== MEDIAPIPE_VERSION) {
  throw new Error(`@mediapipe/tasks-vision is ${version} but src/config/features.js expects ${MEDIAPIPE_VERSION}`);
}

const outDir = path.join(root, 'public', 'mediapipe', version);
await mkdir(path.join(outDir, 'wasm'), { recursive: true });

const size = (file) => stat(file).then((info) => info.size, () => -1);
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

const WASM = [
  'vision_wasm_internal.js', 'vision_wasm_internal.wasm',
  'vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm',
];
const HOST = 'https://storage.googleapis.com/mediapipe-models';
const MODELS = [
  ['hand_landmarker.task', `${HOST}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
    'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'],
  ['pose_landmarker_lite.task', `${HOST}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`,
    '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'],
];

await Promise.all([
  ...WASM.map(async (name) => {
    const from = path.join(pkgDir, 'wasm', name);
    const to = path.join(outDir, 'wasm', name);
    if (await size(from) !== await size(to)) await copyFile(from, to);
  }),
  ...MODELS.map(async ([name, url, expected]) => {
    const to = path.join(outDir, name);
    const existing = await readFile(to).catch(() => null);
    if (existing && sha256(existing) === expected) return;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    if (sha256(data) !== expected) throw new Error(`${name}: checksum mismatch, file not saved`);
    await writeFile(to, data);
  }),
]);
console.log(`MediaPipe ${version} assets ready in public/mediapipe/${version}`);
