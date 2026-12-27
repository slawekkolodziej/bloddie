/** The guides as Markdown, for /llms.txt. */
import type { APIRoute } from 'astro'
import { guides, home, linked } from '../../data/guides.ts'

export const getStaticPaths = () => Object.values(guides).flat().map((guide) => ({ params: { name: guide.name }, props: { guide } }))

export const GET: APIRoute = ({ site, props }) => new Response(linked(props.guide, home(site)))
