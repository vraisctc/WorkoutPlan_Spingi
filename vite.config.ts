import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Keep Vite's pre-bundle cache out of OneDrive: syncing locks the files while Vite writes them.
  cacheDir: join(tmpdir(), 'vite-gym-coach'),
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png', 'brand/*.webp'],
      manifest: {
        name: 'SPINGI',
        short_name: 'SPINGI',
        description: 'Build workouts, share them with friends, and train with animated exercise guides.',
        theme_color: '#07080c',
        background_color: '#07080c',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Thumbnails (~1,900 files) are cached as you browse, not precached. So are profile theme
        // assets (fonts, textures): they load only for someone who uses or views that theme.
        globPatterns: ['**/*.{js,css,html,woff2}', 'icons/*.png', 'brand/*.webp', 'mascot/*.webp', 'data/*.json'],
        globIgnores: ['thumbs/**', 'themes/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/(data|thumbs|brand|icons|mascot|themes|api)\//],
        // Lock-screen timer alerts: shows the notifications pushed by api/push.ts.
        importScripts: ['push-sw.js'],
        runtimeCaching: [
          {
            // Home mascot clips: Safari plays video with range requests, so they are cached on first view
            // (not precached) and served in slices from the cache.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/mascot/') && url.pathname.endsWith('.mp4'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'mascot',
              rangeRequests: true,
              expiration: { maxEntries: 6 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Profile theme fonts and textures (public/themes/<id>/): cached the first time a theme is shown.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/themes/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'profile-themes',
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 180 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/thumbs/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'exercise-thumbs',
              expiration: { maxEntries: 2500, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Animated demos (~300 KB each): cache the ones you open, capped so the phone doesn't fill up.
            urlPattern: ({ url }) => url.hostname === 'cdn.jsdelivr.net' && url.pathname.endsWith('.gif'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'exercise-gifs',
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 365, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Exercise animation frames: cache on first view, then work offline.
            urlPattern: ({ url }) => url.hostname === 'cdn.jsdelivr.net',
            handler: 'CacheFirst',
            options: {
              cacheName: 'exercise-frames',
              expiration: { maxEntries: 2500, maxAgeSeconds: 60 * 60 * 24 * 365, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
})
