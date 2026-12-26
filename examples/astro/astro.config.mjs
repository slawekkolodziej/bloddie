import node from '@astrojs/node'
import bloddie from 'bloddie/astro'

export default { adapter: node({ mode: 'standalone' }), integrations: [bloddie()] }
