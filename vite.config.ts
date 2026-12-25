import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// The pretend Google sign-in is served from the app's own address, like the real one.
// Safari doesn't let a different address hand the result back.
const signInPages = ['/emulator', '/identitytoolkit.googleapis.com', '/securetoken.googleapis.com']
const proxy = Object.fromEntries(signInPages.map((path) => [path, 'http://localhost:9099']))

export default defineConfig({
  server: { port: 5173, strictPort: true, proxy },
  preview: { port: 4173, strictPort: true },
  // Most of the app's size is Firebase. It's downloaded once, then kept on the device.
  build: { chunkSizeWarningLimit: 1000 },
  plugins: [
    react(),
    // Makes the app installable and keeps a copy on the device so it opens offline.
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'On Task',
        short_name: 'On Task',
        description: 'A personal calendar for tasks.',
        display: 'standalone',
        background_color: '#191919',
        theme_color: '#191919',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg}'],
        // The sign-in pages, real and pretend, must always come from the network.
        navigateFallbackDenylist: [/^\/__\//, /^\/emulator\//],
      },
    }),
  ],
})
