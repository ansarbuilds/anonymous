import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { obsSignalingPlugin } from './server/signaling';

export default defineConfig({
  plugins: [react(), obsSignalingPlugin()],
  server: {
    port: 5173,
    strictPort: true,
    host: 'localhost',
  },
  preview: {
    port: 5173,
    strictPort: true,
    host: 'localhost',
  },
  build: {
    target: 'es2022',
  },
});
