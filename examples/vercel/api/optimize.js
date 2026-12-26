import { createOptimizer } from 'bloddie/optimize'

// Your animations can be on these hosts. Requests for other hosts are refused.
export default { fetch: createOptimizer({ allow: ['cdn.example.com'], seconds: 50 }) }
