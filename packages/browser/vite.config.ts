import { defineConfig } from 'vite'

export default defineConfig({
  root: 'client',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2023',
    assetsInlineLimit: 0,
    modulePreload: false,
    // The frame of lottie-web has no origin, so its script has to be a plain one with a name that stays.
    rolldownOptions: { input: { index: 'client/index.html', frame: 'client/frame.ts' }, output: { entryFileNames: ({ name }) => (name === 'frame' ? 'frame.js' : 'assets/[name]-[hash].js') } },
  },
})
