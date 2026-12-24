import bloddie from '../dist/index.js'

export default { base: './', build: { outDir: '/tmp/opencode/compile-exp/example' , emptyOutDir: true }, plugins: [bloddie()] }
