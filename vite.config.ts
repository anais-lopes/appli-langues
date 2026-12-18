/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Pour GitHub Pages, le site est servi sous /<nom-du-repo>/.
// Le workflow de déploiement passe VITE_BASE=/<nom-du-repo>/ automatiquement.
const base = process.env.VITE_BASE ?? '/';

export default defineConfig({
  base,
  // numéro de version affiché dans les Réglages (date de construction + commit)
  define: {
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
    __COMMIT__: JSON.stringify((process.env.GITHUB_SHA ?? 'local').slice(0, 7)),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png'],
      workbox: {
        // Tout le site + les contenus JSON sont mis en cache : usage 100 % hors ligne.
        globPatterns: ['**/*.{js,css,html,json,png,svg,mp3,m4a,ogg}'],
        navigateFallback: 'index.html',
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
      },
      manifest: {
        name: 'Appli langues',
        short_name: 'Langues',
        description: 'Espagnol, kabyle et arabe du Golfe',
        lang: 'fr',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#14161a',
        theme_color: '#14161a',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
