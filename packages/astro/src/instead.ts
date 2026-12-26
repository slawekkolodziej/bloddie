/** What to write instead of a path that nothing would find: a message and a hint, as Astro shows them. */
export function instead(what: string, path: string, why = 'Browsers would not find this file, because Astro doesn\'t change such a path.', query = ''): [message: string, hint: string] {
  const name = (/([a-z]\w*)\.\w+$/i.exec(path)?.[1] ?? 'animation').replace(/^./, (first) => first.toLowerCase())
  if (query) why = 'Write this into the import.'
  return [
    `${what}: ${why} Write instead:\n\n  import ${name} from '${path}?bloddie${query}'\n  <Bloddie src={${name}} autoplay loop />\n`,
    "You also need `import Bloddie from 'bloddie/astro/Bloddie.astro'`. For a file in `public/` or on another server, use its URL instead: \"/hero.json\".",
  ]
}
