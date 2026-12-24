/** `fetch` of a data URI is subject to connect-src, so they are decoded by hand. */
export function dataUri(uri: string): Blob {
  const comma = uri.indexOf(',')
  const head = uri.slice(5, comma)
  const body = uri.slice(comma + 1)
  const text = /;base64/i.test(head) ? atob(body) : decodeURIComponent(body)
  return new Blob([Uint8Array.from(text, (c) => c.charCodeAt(0))], { type: head.split(';')[0]! })
}
