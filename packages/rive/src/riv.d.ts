/**
 * Plays .riv files as they are: `import 'bloddie/riv'`, and `<bloddie-player src="x.riv">` plays them, next to those for Lottie if `bloddie/element` is
 * imported before. `Player` is the one for a canvas of your own.
 */
export { configure, Player, stats } from './index.js'
export type { AnimationInfo, Config, Fit, LiveOptions, Marker, PlayerEvents, PlayerOptions, Stats } from './index.js'
