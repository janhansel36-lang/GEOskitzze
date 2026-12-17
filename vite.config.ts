import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // relative paths so the build works under GitHub Pages' /GEOskitzze/ subpath
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'GEOskizzen',
        short_name: 'GEOskizzen',
        description: 'Vermessungsskizzen mit NAS-Hintergrundkarte',
        theme_color: '#1a2332',
        background_color: '#1a2332',
        display: 'standalone',
        orientation: 'any',
        lang: 'de',
        icons: [
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
  server: {
    host: '127.0.0.1',
    port: 3847,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 3847,
    strictPort: true,
  },
})
