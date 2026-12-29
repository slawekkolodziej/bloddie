/** The engine for pages with a compiled file that has a state machine. Such a page may change colors and show images, too. */
import { withActs } from './acting.ts'
import { Engine as Rich } from './raster-images-slots.ts'

export * from './engine.ts'

export class Engine extends withActs(Rich) {}
