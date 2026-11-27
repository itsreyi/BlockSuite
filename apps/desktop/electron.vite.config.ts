import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Workspace packages must be BUNDLED into the main/preload output: the packaged
// app.asar ships only `out/**` (no node_modules), so leaving them external would
// make `require('@blocksuite2/…')` fail with MODULE_NOT_FOUND at launch. All
// other dependencies stay external (Electron resolves them / they are native).
// electron-updater is bundled too: electron-builder's pnpm node_modules pruning
// drops some of its transitive deps (builder-util-runtime, semver) from the
// asar, so a runtime `import('electron-updater')` would fail. Bundling it into
// the main chunk removes that runtime node_modules dependency entirely.
const BUNDLE = ['@blocksuite2/contracts', '@blocksuite2/protocol', 'electron-updater']

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: BUNDLE })],
    build: { rollupOptions: { input: resolve(__dirname, 'src/main/index.ts') } }
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: BUNDLE })],
    build: { rollupOptions: { input: resolve(__dirname, 'src/preload/index.ts') } }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    build: { rollupOptions: { input: resolve(__dirname, 'src/renderer/index.html') } },
    plugins: [react(), tailwindcss()]
  }
})
