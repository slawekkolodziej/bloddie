/** `fetch` of a data URI is subject to connect-src, so they are decoded by hand. */
export function dataUri(uri: string): Blob {
  const comma = uri.indexOf(',')
  const head = uri.slice(5, comma)
  const body = uri.slice(comma + 1)
  const text = /;base64/i.test(head) ? atob(body) : decodeURIComponent(body)
  // `Uint8Array.from` takes 20 times as long.
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i)
  return new Blob([bytes], { type: head.split(';')[0]! })
}
