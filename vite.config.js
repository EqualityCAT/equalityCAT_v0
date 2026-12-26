import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/',
  // Pre-bundle the lazily loaded ML runtimes so `npm run dev` does not reload mid-recognition.
  optimizeDeps: { include: ['onnxruntime-web/wasm', '@mediapipe/tasks-vision'] },
  // Module workers in dev and build alike: the landmark workers load MediaPipe's ES-module WASM loader.
  worker: { format: 'es' },
  server: { host: '0.0.0.0' },
  preview: { host: '0.0.0.0' },
});
