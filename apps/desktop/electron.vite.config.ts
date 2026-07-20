import { createRequire } from 'node:module'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

const require = createRequire(import.meta.url)

// electron-vite 5 reads Electron's path.txt without trimming its line ending on Windows.
process.env.ELECTRON_EXEC_PATH = require('electron') as string
process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS, '--disable-warning=ExperimentalWarning'].filter(Boolean).join(' ')

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin({ exclude: ['@workshop/shared'] })] },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: { rollupOptions: { external: ['electron'], output: { format: 'cjs', entryFileNames: '[name].cjs' } } }
  },
  renderer: { plugins: [react()] }
})
