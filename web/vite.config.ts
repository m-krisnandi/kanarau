import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Kanarau',
        short_name: 'Kanarau',
        description: 'Learn Japanese, Indonesian, Burmese and English every day',
        theme_color: '#F4EFE6',
        background_color: '#F4EFE6',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/favicon.svg',
            sizes: '192x192 512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        globIgnores: ['**/KanjiDetailView-*.js'],
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        // Point at another backend (e.g. staging) with VITE_PROXY_TARGET=https://... npm run dev
        target: process.env.VITE_PROXY_TARGET || 'http://localhost:8085',
        changeOrigin: true,
        // Same-origin from the browser's point of view, so drop Origin to avoid backend CORS rejections
        configure: (proxy) => proxy.on('proxyReq', (req) => req.removeHeader('origin')),
      },
    },
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
});
