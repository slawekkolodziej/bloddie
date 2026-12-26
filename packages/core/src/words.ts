/** Names and licenses are what strangers write: no control characters, nothing that turns text around, and not too much. */
export function clean(text: string, most = 200) {
  const all = [...text.replace(/[\p{C}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()]
  return all.length > most ? `${all.slice(0, most - 1).join('').trimEnd()}…` : all.join('')
}
