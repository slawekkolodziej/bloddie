/** The engine of raster.ts for pages that change colors. */
import type { Exports } from './engine.ts'
import { Engine as Raster } from './raster.ts'
import { withSlots } from './slots.ts'

export * from './engine.ts'

export class Engine extends withSlots(Raster) {
  override again = ({ h, data }: { h: bigint; data: Uint8Array }) => {
    const x = this.x as Exports & { tn_again(h: bigint, ptr: number, len: number): number }
    this.lend(data, (ptr) => x.tn_again(h, ptr, data.length))
  }
}
