import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';
import wasm from 'vite-plugin-wasm';
import traeSoloBadge from 'vite-plugin-trae-solo-badge';

export default defineConfig({
  plugins: [react(), tsconfigPaths(), wasm(), traeSoloBadge()],
  resolve: {
    alias: {
      '@shared': '/shared',
      '@': '/src',
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:3001',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  optimizeDeps: {
    exclude: ['@react-three/fiber', '@react-three/drei', 'three'],
  },
});
