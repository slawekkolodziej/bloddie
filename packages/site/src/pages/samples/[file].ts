/** The samples for Try, as they were drawn. An import of them would tell the build that a script plays them. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { APIRoute } from 'astro'
import { samples } from '../../data/samples.ts'

export const getStaticPaths = () => Object.values(samples).map(({ file }) => ({ params: { file } }))

export const GET: APIRoute = ({ params }) => new Response(readFileSync(join('src/anim', params.file!)))
