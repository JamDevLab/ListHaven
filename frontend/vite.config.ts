import { svelte } from '@sveltejs/vite-plugin-svelte'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

const SHORTCUTS = [
  { en: 'New task', de: 'Neue Aufgabe', url: '/#/add', icon: 'shortcut-add.png' },
  { en: 'Today', de: 'Heute', url: '/#/today', icon: 'shortcut-today.png' },
  { en: 'Search', de: 'Suche', url: '/#/search', icon: 'shortcut-search.png' },
]

// https://vite.dev/config/
export default defineConfig({
  // Shown under Options → About, so a device tells which build it runs.
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    svelte(),
    // The service worker caches the built app (HTML, JS, CSS, fonts, icons) so it starts without a network.
    // Data never goes through it: tasks live in IndexedDB.
    VitePWA({
      // A new version waits for a quiet moment (src/app/update.svelte.ts), so nothing reloads mid-edit.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg'],
      // push-sw.js adds the Web Push handlers to the generated worker.
      // /api must reach the server, not the cached app shell.
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'], importScripts: ['push-sw.js'], navigateFallbackDenylist: [/^\/api\//] },
      manifest: {
        name: 'ListHaven',
        short_name: 'ListHaven',
        description: 'Todo and shopping lists, local-first',
        theme_color: '#4a63c8',
        background_color: '#f4f5f8',
        display: 'standalone',
        id: '/',
        scope: '/',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // The menu of the app icon: a long press on Android, a right click on a computer.
        shortcuts: SHORTCUTS.map(({ en, de, url, icon }) => ({
          name: en,
          name_localized: { de }, // Chrome and Edge from 148; others show the English names
          url,
          icons: [{ src: icon, sizes: '96x96', type: 'image/png' }],
        })),
        // The share menu of the phone or computer; read in src/native/shared.ts.
        share_target: { action: '/', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
        // Chrome shows these in its richer install dialog.
        screenshots: [
          { src: 'screenshot-narrow.png', sizes: '824x1672', type: 'image/png', form_factor: 'narrow', label: 'Shopping list' },
          { src: 'screenshot-wide.png', sizes: '1280x800', type: 'image/png', form_factor: 'wide', label: 'Lists and tasks side by side' },
        ],
      },
    }),
  ],
  // Licence texts of the bundled packages, shipped with the app (THIRD-PARTY-NOTICES.md).
  build: { license: { fileName: 'licenses.md' } },
  // Dev only: the app talks to its own origin, the backend runs on port 8000.
  // The backend in development; the end-to-end tests point it at their own server. `vite preview` uses the same proxy.
  server: { proxy: { '/api': process.env.LISTHAVEN_API ?? 'http://127.0.0.1:8000' } },
  test: { include: ['src/**/*.test.ts'] },
})
