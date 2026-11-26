import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiProxy = { '/api': 'http://127.0.0.1:4000' };

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: apiProxy,
    port: 5174,
    host: '127.0.0.1',
  },
  preview: {
    proxy: apiProxy,
    port: 4174,
    host: '127.0.0.1',
  },
});
