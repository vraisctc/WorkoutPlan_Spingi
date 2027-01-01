import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises'
import { enableCompileCache } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Local builds were slow for two reasons: the project sits in OneDrive, which syncs every file a build
// writes, and Vite deletes and re-copies all of public/ (~1,900 exercise thumbnails) on every build,
// each file scanned on the way. So a local build goes to the temp folder and copies only the public
// files that changed. Vercel (and any CI) still builds to dist/ the usual way.
const localBuild = !process.env.VERCEL && !process.env.CI
// node_modules sits in OneDrive too, so loading big packages (the service worker step pulls in
// workbox, Babel and Rollup) is slow. Node's compile cache (in the temp folder) makes repeat loads cheaper.
if (localBuild) enableCompileCache?.()
const localOutDir = join(tmpdir(), 'spingi-dist')

/** Mirrors public/ into the output folder, copying only new or changed files. Inside public's folders,
 *  files that are gone from public/ are removed too; the top level also holds Vite's own output.
 *  Files are checked in parallel: each file check is slow here (antivirus), not the disk. */
async function syncDir(from: string, to: string, prune = false): Promise<void> {
  await mkdir(to, { recursive: true })
  const [entries, existing] = await Promise.all([readdir(from, { withFileTypes: true }), readdir(to)])
  const had = new Set(existing)
  await Promise.all(entries.map(async (e) => {
    const src = join(from, e.name)
    const dest = join(to, e.name)
    if (e.isDirectory()) return syncDir(src, dest, true)
    const [a, b] = await Promise.all([stat(src), had.has(e.name) ? stat(dest) : null])
    if (!b || b.size !== a.size || b.mtimeMs < a.mtimeMs) await copyFile(src, dest)
  }))
  if (prune) {
    const wanted = new Set(entries.map((e) => e.name))
    await Promise.all(existing.filter((n) => !wanted.has(n)).map((n) => rm(join(to, n), { recursive: true, force: true })))
  }
}

function localOutput(): Plugin {
  let outDir = ''
  let publicDir = ''
  return {
    name: 'spingi:local-output',
    apply: 'build',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir)
      publicDir = c.publicDir
    },
    async buildStart() {
      // Clear what the last build wrote (hashed assets, index.html, service worker) and keep the
      // copies of public/ folders, which writeBundle brings up to date.
      if (!existsSync(outDir)) return
      const keep = new Set((await readdir(publicDir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name))
      const old = (await readdir(outDir)).filter((n) => !keep.has(n))
      await Promise.all(old.map((n) => rm(join(outDir, n), { recursive: true, force: true })))
    },
    async writeBundle() {
      await syncDir(publicDir, outDir)
    },
  }
}

export default defineConfig({
  // Keep Vite's pre-bundle cache out of OneDrive: syncing locks the files while Vite writes them.
  cacheDir: join(tmpdir(), 'vite-gym-coach'),
  build: localBuild ? { outDir: localOutDir, emptyOutDir: false, copyPublicDir: false } : undefined,
  plugins: [
    localBuild && localOutput(),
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
