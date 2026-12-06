import { execFileSync } from 'node:child_process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const base = '/HomesteadManagement/'
function buildCommit() {
  try { return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() }
  catch { return '' }
}

export default defineConfig(({ command }) => ({
  base,
  define: {
    'import.meta.env.VITE_BUILD_COMMIT': JSON.stringify(buildCommit()),
    'import.meta.env.VITE_BUILD_DATE': JSON.stringify(command === 'build' ? new Date().toISOString().slice(0, 10) : ''),
  },
  plugins: [react(), VitePWA({
    registerType: 'prompt',
    injectRegister: false,
    includeAssets: ['apple-touch-icon.png'],
    manifest: {
      id: base, start_url: base, scope: base, display: 'standalone',
      name: 'Homestead Management', short_name: 'Homestead',
      description: 'Property & farm management for equipment, livestock, transactions and care.',
      theme_color: '#f7f8f3', background_color: '#f7f8f3',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: { clientsClaim: true, navigateFallback: base + 'index.html', cleanupOutdatedCaches: true, globPatterns: ['**/*.{js,css,html,png,webmanifest}'] },
  })],
}))
