/** The engine of raster-images.ts for pages that change colors. */
import { Engine as Images } from './raster-images.ts'
import { recolored } from './raster-slots.ts'

export * from './engine.ts'

export class Engine extends recolored(Images) {}
