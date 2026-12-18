import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the client runs on Vite and forwards /api to the Express
// server, so both share one origin and the server needs no CORS.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4005' },
  },
});
