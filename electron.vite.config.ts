import { defineConfig } from 'electron-vite'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node

export default defineConfig({
  // Measuring a video runs on a thread of its own, from a file of its own (src/main/study/study.ts), and hearing speech in a process (src/main/captions.ts).
  main: { build: { rollupOptions: { input: { index: 'src/main/index.ts', 'measure-worker': 'src/main/study/measure-worker.ts', hear: 'src/main/speech/hear.ts' } } } },
  // The API key is typed in a window of its own (src/main/key/window.ts).
  // The hidden windows that check the film (src/main/film/look-window.ts), draw it ahead (src/main/ahead-window.ts) make its still (src/main/home/still-window.ts) and cut out a speaker (src/main/cut-out-window.ts) have pages of their own and one bridge.
  preload: { build: { rollupOptions: { input: { index: 'src/preload/index.ts', look: 'src/preload/look.ts', key: 'src/preload/key.ts' } } } },
  // The page runs at kapecut://app, so point the HMR socket at the dev server itself.
  renderer: { build: { rollupOptions: { input: { index: 'src/renderer/index.html', look: 'src/renderer/look.html', ahead: 'src/renderer/ahead.html', still: 'src/renderer/still.html', 'cut-out': 'src/renderer/cut-out.html', key: 'src/renderer/key.html' } } }, server: { port: 5173, strictPort: true, fs: { allow: [process.cwd()] }, /* CHANGELOG.md is outside src/renderer */ hmr: { host: 'localhost', clientPort: 5173 } } },
})
