import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['icons/*'],
    manifest: {
      name: 'GapSens AI', short_name: 'GapSens', display: 'standalone', theme_color: '#082f49', background_color: '#020617',
      icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
    },
    workbox: { globPatterns: ['**/*.{js,css,html,ico,png,svg}'] },
  })],
})
