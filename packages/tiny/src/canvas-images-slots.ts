/** For development: files with images, and others whose colors change. */
import { Engine as Images } from './canvas-images.ts'
import { recolored } from './canvas-slots.ts'

export * from './engine.ts'

export class Engine extends recolored(Images) {}
