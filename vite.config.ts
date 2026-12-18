import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Spiżarnia',
        short_name: 'Spiżarnia',
        description: 'Wspólna lodówka, przepisy i lista zakupów',
        lang: 'pl',
        start_url: '/',
        display: 'standalone',
        background_color: '#f2f4ef',
        theme_color: '#2b5a43',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
    }),
  ],
  test: { environment: 'node' },
});
