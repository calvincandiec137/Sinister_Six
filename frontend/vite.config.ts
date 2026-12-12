/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the API is proxied to the FastAPI backend, so no CORS setup is needed.
// Override the target with BRIEFREADY_API_URL; in production set VITE_API_BASE at build time
// or serve the frontend and API from the same origin.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: process.env.BACKEND_URL ?? process.env.BRIEFREADY_API_URL ?? 'http://127.0.0.1:8000', changeOrigin: true },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
