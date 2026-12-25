/// <reference types="bloddie/element" />
/** `/// <reference types="@bloddie/astro/types" />` in a source file, or `types` in tsconfig.json. */
declare module '*?bloddie' {
  const animation: import('@bloddie/astro/markup').BuiltAnimation
  export default animation
}

declare module '*&sound' {
  const animation: import('@bloddie/astro/markup').BuiltAnimation
  export default animation
}

declare module '*&render=css' {
  const animation: import('@bloddie/astro/markup').BuiltAnimation
  export default animation
}

declare module '*&render=raster' {
  const animation: import('@bloddie/astro/markup').BuiltAnimation
  export default animation
}

declare module '*&render=canvas' {
  const animation: import('@bloddie/astro/markup').BuiltAnimation
  export default animation
}

declare module 'virtual:bloddie/where' {
  export const folder: string
  export const base: string
  export const building: boolean
}
