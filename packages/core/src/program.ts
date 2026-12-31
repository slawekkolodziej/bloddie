/** Player selection shared by builds and servers. */
import { partsOf } from '../../tiny/parts.ts'
import { CORE, SHAPES } from '../../rive/parts.ts'
import type { Riv } from './convert.ts'

/** Module shape label for a set of compiled Rive programs. */
export function rivPlayer(all: Riv[]) {
  const facts = all.map(({ program }) => program!.facts)
  const parts = facts.flatMap(partsOf)
  const shape = Object.keys(SHAPES).find((name) => parts.every((part) => SHAPES[name]!.includes(part)))
  const core = shape && CORE[shape] && facts.every((it) => it.core === 1)
  const marked = facts.some((it) => it.watermark)
  return { build: `${marked || all.some((it) => it.acts) ? 'acts' : 'reel'}-${shape}${marked ? '-mark' : core ? '-core' : ''}` }
}
