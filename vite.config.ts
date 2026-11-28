import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite 构建配置，输出目录 dist 供 Capacitor iOS 同步打包
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
});
