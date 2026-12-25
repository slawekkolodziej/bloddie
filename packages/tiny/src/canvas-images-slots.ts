/** The engine of canvas.ts for pages that change colors, and files with images. No file has both, but a page can. */
import { Engine as Images } from './canvas-images.ts'
import { recolored } from './canvas-slots.ts'

export * from './engine.ts'

export class Engine extends recolored(Images) {}
