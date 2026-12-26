/// <reference types="bloddie/element" />
/** `/// <reference types="bloddie/types" />` in a source file, or `types` in tsconfig.json. */
declare module '*?bloddie' {
  const animation: import('bloddie/markup').BuiltAnimation
  export default animation
}

/** For those that ask for more: `'./door.riv?state-machine=Door&bloddie'`. */
declare module '*&bloddie' {
  const animation: import('bloddie/markup').BuiltAnimation
  export default animation
}

declare module '*&sound' {
  const animation: import('bloddie/markup').BuiltAnimation
  export default animation
}

declare module '*&render=css' {
  const animation: import('bloddie/markup').BuiltAnimation
  export default animation
}

declare module '*&render=raster' {
  const animation: import('bloddie/markup').BuiltAnimation
  export default animation
}

declare module '*&render=canvas' {
  const animation: import('bloddie/markup').BuiltAnimation
  export default animation
}

/** For the component of Astro. */
declare module 'virtual:bloddie/where' {
  export const folder: string
  export const base: string
  export const building: boolean
}
