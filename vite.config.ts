import { defineConfig } from 'vite';

// base './' so the build works from any folder, inside Capacitor (Android/iOS) and on static hosts.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
  server: { host: true },
});
