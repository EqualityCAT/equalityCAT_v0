import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/',
  // Pre-bundle the lazily loaded ML runtimes so `npm run dev` does not reload mid-recognition.
  optimizeDeps: { include: ['onnxruntime-web/wasm', '@mediapipe/tasks-vision'] },
  server: { host: '0.0.0.0' },
  preview: { host: '0.0.0.0' },
});
