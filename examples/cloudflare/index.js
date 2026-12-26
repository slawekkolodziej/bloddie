import { createOptimizer } from 'bloddie/optimize'

// Your animations can be on these hosts. Requests for other hosts are refused.
export default { fetch: createOptimizer({ allow: ['cdn.example.com'] }) }

// Or load them from an R2 bucket. Add the bucket to wrangler.jsonc as "ANIMATIONS".
//
// import { env } from 'cloudflare:workers'
// const load = async (key) => (await env.ANIMATIONS.get(key))?.arrayBuffer()
// export default { fetch: createOptimizer({ load }) }
