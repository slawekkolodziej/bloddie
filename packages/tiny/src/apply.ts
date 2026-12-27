/** The one step of patching that is work: see patched.ts, which gives it to the worker of patch-worker.ts. */

/**
 * What a patch makes of its base, as `levels.apply` in blood/levels does it. Fails if the patch is for another base or is cut off.
 */
export function apply(old: Uint8Array, patch: Uint8Array): Uint8Array<ArrayBuffer> {
  const head = new DataView(patch.buffer, patch.byteOffset)
  let sum = 2166136261
  for (let i = 0; i < old.length; i++) sum = Math.imul(sum ^ old[i]!, 16777619)
  if (patch.length < 12 || head.getUint32(0, true) !== old.length || head.getUint32(4, true) !== sum >>> 0) throw new Error('for another base')
  const out = new Uint8Array(head.getUint32(8, true))
  let at = 12
  const number = () => {
    let [value, shift, byte] = [0, 0, 0]
    do {
      byte = patch[at++]!
      value |= (byte & 127) << shift
      shift += 7
    } while (byte & 128)
    return value
  }
  const end = number() + at
  let [fresh, to, last] = [end, 0, 0]
  while (at < end) {
    const added = number()
    out.set(patch.subarray(fresh, (fresh += added)), to)
    to += added
    const length = number()
    if (!length) break
    const far = number()
    last += far & 1 ? -(far >>> 1) : far >>> 1
    if (last < 0 || last + length > old.length) break
    out.set(old.subarray(last, (last += length)), to)
    to += length
  }
  if (to !== out.length || fresh > patch.length) throw new Error('cut off')
  return out
}
