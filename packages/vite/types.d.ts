/// <reference types="bloddie/element" />
/** `/// <reference types="@bloddie/vite/types" />` in a source file, or `types` in tsconfig.json. */
declare module '*?bloddie' {
  const animation: import('@bloddie/vite/markup').BuiltAnimation
  export default animation
}

declare module '*&sound' {
  const animation: import('@bloddie/vite/markup').BuiltAnimation
  export default animation
}

declare module '*&render=css' {
  const animation: import('@bloddie/vite/markup').BuiltAnimation
  export default animation
}

declare module '*&render=raster' {
  const animation: import('@bloddie/vite/markup').BuiltAnimation
  export default animation
}

declare module '*&render=canvas' {
  const animation: import('@bloddie/vite/markup').BuiltAnimation
  export default animation
}
