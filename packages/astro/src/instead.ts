/** What to write instead of a path that nothing would find: a message and a hint, as Astro shows them. */
export function instead(what: string, path: string, why = 'Astro leaves such a path as it is, and browsers would find nothing there.', query = ''): [message: string, hint: string] {
  const name = (/([a-z]\w*)\.\w+$/i.exec(path)?.[1] ?? 'animation').replace(/^./, (first) => first.toLowerCase())
  if (query) why = 'The import has to ask for that, as the file is converted there.'
  return [
    `${what}: ${why} Write instead:\n\n  import ${name} from '${path}?bloddie${query}'\n  <Bloddie src={${name}} autoplay loop />\n`,
    "With `import Bloddie from '@bloddie/astro/Bloddie.astro'`. A file in `public/` or on another host needs no import, but its whole URL: \"/hero.json\".",
  ]
}
