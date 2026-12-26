/** The engine for pages that change colors, and files with images. */
import { Engine as Images } from './raster-images.ts'
import { recolored } from './raster-slots.ts'

export * from './engine.ts'

export class Engine extends recolored(Images) {}
