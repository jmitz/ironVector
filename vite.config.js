import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// WebXR requires a secure context. basicSsl serves a self-signed cert so the
// Quest browser can reach the dev server over the LAN via https://<your-ip>:5173
export default defineConfig({
  // Relative asset paths so the build works under GitHub Pages' /ironVector/ subpath.
  base: './',
  plugins: [basicSsl()],
  server: {
    host: true,
    port: 5173,
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
  },
});
