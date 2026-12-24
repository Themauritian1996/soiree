import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Version affichée dans les réglages : 1.N sur GitHub Actions, « dev » ailleurs
declare const process: { env: Record<string, string | undefined> };
const run = process.env.GITHUB_RUN_NUMBER;

// "preview" mode = un seul fichier HTML autonome (démo sans Firebase)
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(run ? `1.${run}` : 'dev') },
  plugins: [react(), ...(mode === 'preview' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'preview' ? 'dist-preview' : 'dist', chunkSizeWarningLimit: 2000 },
}));
