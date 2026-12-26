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
    if (!isName(host.replace(/^\*\./, ''))) throw new Error(`bloddie: "${each}" in "allow" is not a host name. Use "example.com", or "*.example.com" for all its subdomains`)
    return host
  })
  return (host: string) => isName(host) && all.some((each) => (each[0] === '*' ? host.endsWith(each.slice(1)) : host === each))
}

/** How many bytes one request may still get, from all files together. */
export class Budget {
  private left: number
  private readonly most: number
  constructor(most: number) {
    this.left = this.most = most
  }
  take(bytes: number) {
    this.left -= bytes
    if (this.left < 0) throw new Refusal(413, `The file is larger than ${this.most >> 20} MB`)
  }
}

/** The bytes of an answer, whatever it says about their number itself. */
async function bytesOf(body: ReadableStream<Uint8Array> | null, budget: Budget): Promise<Uint8Array> {
  const parts: Uint8Array[] = []
  const from = body?.getReader()
  try {
    for (;;) {
      const { value } = (await from?.read()) ?? {}
      if (!value) return Buffer.concat(parts)
      budget.take(value.length)
      parts.push(value)
    }
  } catch (error) {
    from!.cancel().catch(() => {})
    throw error
  }
}

export type Fetch = (url: string, init: { redirect: 'manual'; headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>

export interface Way {
  allowed(host: string): boolean
  fetch: Fetch
}

/** Downloads a file. Nothing of the visitor goes along, and every place that a server sends us to has to be allowed like the first. */
export async function reach(from: string, { allowed, fetch }: Way, budget: Budget, signal: AbortSignal): Promise<Uint8Array> {
  let at = from
  for (let hops = 0; hops <= MOST_HOPS; hops++) {
    if (!URL.canParse(at)) throw new Refusal(400, '"file" must be a full URL')
    const url = new URL(at)
    if (url.protocol !== 'https:') throw new Refusal(400, 'Only https URLs are allowed')
    if (url.username || url.password) throw new Refusal(400, 'URLs with a user name or password are not allowed')
    if (url.port || !allowed(url.hostname)) throw new Refusal(403, `${url.host} is not in the list of allowed hosts`)
    let response: Response
    try {
      response = await fetch(url.href, { redirect: 'manual', headers: { accept: 'application/json, application/zip, */*' }, signal })
    } catch {
      throw signal.aborted ? new Refusal(504, `${url.host} took too long to answer`) : new Refusal(502, `Could not connect to ${url.host}`)
    }
    const next = response.status >= 300 && response.status < 400 && response.headers.get('location')
    if (response.ok || !next) {
      if (response.ok) return bytesOf(response.body, budget).catch((error) => Promise.reject(error instanceof Refusal ? error : new Refusal(signal.aborted ? 504 : 502, `The download from ${url.host} stopped early`)))
      response.body?.cancel().catch(() => {})
      throw new Refusal(response.status === 404 || response.status === 410 ? 404 : 502, `${url.host} answered ${response.status}`)
    }
    response.body?.cancel().catch(() => {})
    at = URL.canParse(next, url.href) ? new URL(next, url.href).href : next
  }
  throw new Refusal(502, 'Too many redirects')
}
