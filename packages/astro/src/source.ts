/** Where an import came from. A symbol, so that Astro does not send it to browsers with the properties of an island. */
export const SOURCE = Symbol.for('bloddie.source')

export interface Source {
  /** Its path in the project. */
  file: string
  /** What the import asks for. */
  query: string
}

/** The attribute that tells the end of a build about the file. */
export const FILE = 'data-bloddie-file'

/** Rather a path in the project than a URL. */
export const isFile = (src: string) => !/^(\/|[a-z][a-z\d+.-]*:)/i.test(src)
