import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

/** The app as a page in Claude: the same code, with its data in the page's own database. See page/. */
export default defineConfig({
  root: fileURLToPath(new URL('page', import.meta.url)),
  base: './',
  publicDir: false,
  plugins: [
    vue(),
    // The page runs in a sandboxed frame, where a stylesheet that asks for CORS may be refused.
    { name: 'no-crossorigin', transformIndexHtml: { order: 'post', handler: (html) => html.replaceAll(' crossorigin', '') } },
  ],
  build: {
    outDir: fileURLToPath(new URL('dist-page', import.meta.url)),
    emptyOutDir: true,
    minify: false,
    modulePreload: false,
    // Fixed names, so that a new version replaces the files of the last one.
    rollupOptions: { output: { entryFileNames: 'app.js', chunkFileNames: '[name].js', assetFileNames: 'app[extname]' } },
  },
})
