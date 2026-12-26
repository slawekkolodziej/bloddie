/** Downloads what strangers ask for, from hosts that somebody has allowed, and nothing else. */

/** An answer that is an error, with its status. */
export class Refusal extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** So many times a server may send us elsewhere. */
const MOST_HOPS = 3

/** Names that never leave a network, whatever a list says. */
const LOCAL = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|private|localdomain|arpa|test|invalid|onion)$/

/** Whether it is the name of a host on the internet, rather than an address or a name for this network. `URL` has written all kinds of addresses in the usual way. */
const isName = (host: string) => /^([a-z0-9_-]+\.)+[a-z][a-z0-9-]*$/.test(host) && !LOCAL.test(host)

/** Checks a list like `['example.com', '*.example.com']`. The second does not have the first in it. */
export function allowing(list: readonly string[]) {
  const all = list.map((each) => {
    const host = each.toLowerCase()
    if (!isName(host.replace(/^\*\./, ''))) throw new Error(`bloddie: "${each}" in "allow" is no host. Write "example.com", or "*.example.com" for all that end with that`)
    return host
  })
  return (host: string) => isName(host) && all.some((each) => (each[0] === '*' ? host.endsWith(each.slice(1)) : host === each))
}

/** The bytes of an answer, and no more than `most` of them, whatever it says about itself. */
export async function bytesOf(body: ReadableStream<Uint8Array> | null, most: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = []
  let size = 0
  const from = body?.getReader()
  for (;;) {
    const { value } = (await from?.read()) ?? {}
    if (!value) return Buffer.concat(parts)
    parts.push(value)
    size += value.length
    if (size > most) {
      from!.cancel().catch(() => {})
      throw new Refusal(413, `The file is larger than ${most >> 20} MB`)
    }
  }
}

export interface Way {
  allowed(host: string): boolean
  /** Fails for a host whose address is not on the internet, where that can be known. */
  check?: ((host: string) => Promise<void>) | undefined
}

/** Downloads a file. Nothing of the visitor goes along, and every place that a server sends us to has to be allowed like the first. */
export async function reach(from: string, { allowed, check }: Way, most: number, signal: AbortSignal): Promise<Uint8Array> {
  let at = from
  for (let hops = 0; hops <= MOST_HOPS; hops++) {
    if (!URL.canParse(at)) throw new Refusal(400, 'This is no URL')
    const url = new URL(at)
    if (url.protocol !== 'https:') throw new Refusal(400, 'Only https: URLs are allowed')
    if (url.username || url.password) throw new Refusal(400, 'A URL with a password is not allowed')
    if (url.port || !allowed(url.hostname)) throw new Refusal(403, `${url.host} is not allowed`)
    await check?.(url.hostname)
    let response: Response
    try {
      response = await fetch(url.href, { redirect: 'manual', credentials: 'omit', headers: { accept: 'application/json, application/zip, */*' }, signal })
    } catch {
      throw signal.aborted ? new Refusal(504, `${url.host} takes too long`) : new Refusal(502, `${url.host} cannot be reached`)
    }
    const next = response.status >= 300 && response.status < 400 && response.headers.get('location')
    if (response.ok || !next) {
      if (response.ok) return bytesOf(response.body, most).catch((error) => Promise.reject(error instanceof Refusal ? error : new Refusal(signal.aborted ? 504 : 502, `${url.host} has broken off`)))
      response.body?.cancel().catch(() => {})
      throw new Refusal(response.status === 404 || response.status === 410 ? 404 : 502, `${url.host} answered ${response.status}`)
    }
    response.body?.cancel().catch(() => {})
    at = URL.canParse(next, url.href) ? new URL(next, url.href).href : next
  }
  throw new Refusal(502, 'The server sends us around in circles')
}
