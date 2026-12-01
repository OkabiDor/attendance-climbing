import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Relative paths so the app works from any hosting sub-folder (e.g. GitHub Pages).
  base: './',
  plugins: [react()],
})
