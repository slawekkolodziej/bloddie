/** What Bloddie is and where its guides are, for language models: https://llmstxt.org */
import type { APIRoute } from 'astro'
import { front, guides, home, linked } from '../data/guides.ts'

export const GET: APIRoute = ({ site }) => {
  const at = home(site)
  // The first paragraph is the summary. The rest of the README explains the package, up to how to build it from its source.
  const [, summary, rest] = /^<p>.*<\/p>\n\n(.+)\n\n([^]*?)\n## Building it\n/.exec(linked(front, at)) ?? []
  if (!summary || !rest) throw new Error('src/pages/llms.txt.ts: the README has another order now')
  const lists = Object.entries(guides).map(([title, all]) => `## ${title}\n\n${all.map((it) => `- [${/^# (.*)/.exec(it.text)![1]}](${at}docs/${it.name}.md): ${it.about}`).join('\n')}\n`)
  return new Response(`# Bloddie\n\n> ${summary}\n\n${rest}\n${lists.join('\n')}`)
}
