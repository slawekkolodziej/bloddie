/** `/// <reference types="@bloddie/vite/types" />` in a source file, or `types` in tsconfig.json. */
declare module '*?bloddie' {
  const animation: import('@bloddie/vite/markup').BuiltAnimation
  export default animation
}

declare module '*?bloddie&render=css' {
  const animation: import('@bloddie/vite/markup').BuiltAnimation
  export default animation
}
