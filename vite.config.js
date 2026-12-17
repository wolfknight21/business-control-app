import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' para que funcione en GitHub Pages dentro de /business-control-app/
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  resolve: {
    // En pruebas automáticas se reemplaza Supabase por datos simulados
    alias: mode === 'mock' ? { '@supabase/supabase-js': new URL('./tests/mock-supabase.js', import.meta.url).pathname } : {}
  },
  build: { outDir: 'dist', chunkSizeWarningLimit: 900 }
}));
