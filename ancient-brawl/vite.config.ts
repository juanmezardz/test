import { defineConfig } from 'vite';

export default defineConfig({
  // Rutas relativas: el build funciona servido desde cualquier carpeta.
  base: './',
  server: {
    host: true,
    port: 5173,
  },
  build: {
    // Phaser pesa ~1.2 MB minificado; evitamos el aviso de tamaño.
    chunkSizeWarningLimit: 2000,
  },
});
