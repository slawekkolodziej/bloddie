/** The engine for pages that change colors. */
import { Engine as Base, type Exports } from './engine.ts'
import { withSlots } from './slots.ts'

export * from './engine.ts'

export const recolored = <T extends new (...all: any[]) => Base>(Raster: T) =>
  class extends withSlots(Raster) {
    override again = ({ h, data }: { h: bigint; data: Uint8Array }) => {
      const x = this.x as Exports & { tn_again(h: bigint, ptr: number, len: number): number }
      this.lend(data, (ptr) => x.tn_again(h, ptr, data.length))
    }
  }
export class Engine extends recolored(Base) {}
