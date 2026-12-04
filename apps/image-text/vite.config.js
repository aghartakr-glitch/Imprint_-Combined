// vite.config.js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.PORT) || 5175,
    proxy: {
      '/api': `http://localhost:${process.env.API_PORT || 8788}`,
      '/outputs': `http://localhost:${process.env.API_PORT || 8788}`,
    },
  },
})
