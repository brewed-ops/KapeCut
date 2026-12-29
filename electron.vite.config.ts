import { defineConfig } from 'electron-vite'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node

export default defineConfig({
  // Measuring a video runs on a thread of its own, from a file of its own (src/main/study/study.ts), and hearing speech in a process (src/main/captions.ts).
  main: { build: { rollupOptions: { input: { index: 'src/main/index.ts', 'measure-worker': 'src/main/study/measure-worker.ts', hear: 'src/main/speech/hear.ts' } } } },
  // The window that checks the film has a page and a bridge of its own (src/main/film/look-window.ts).
  preload: { build: { rollupOptions: { input: { index: 'src/preload/index.ts', look: 'src/preload/look.ts' } } } },
  // The page runs at kapecut://app, so point the HMR socket at the dev server itself.
  renderer: { build: { rollupOptions: { input: { index: 'src/renderer/index.html', look: 'src/renderer/look.html' } } }, server: { port: 5173, strictPort: true, hmr: { host: 'localhost', clientPort: 5173 } } },
})
