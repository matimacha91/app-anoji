import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // En desarrollo ("npm run dev"), las llamadas a /api van al servidor ("npm run dev:api").
  server: {
    proxy: { '/api': 'http://localhost:3000' },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // Los datos siempre se piden al servidor, nunca se guardan en caché.
        navigateFallbackDenylist: [/^\/api\//],
      },
      manifest: {
        name: 'Anoji',
        short_name: 'Anoji',
        description: 'Registro de alumnos y asistencias',
        lang: 'es',
        theme_color: '#4f46e5',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
