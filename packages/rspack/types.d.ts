/** `/// <reference types="@bloddie/rspack/types" />` in a source file, or `types` in tsconfig.json. */
declare module '*?bloddie' {
  const animation: import('@bloddie/rspack/markup').BuiltAnimation
  export default animation
}

declare module '*?bloddie&render=css' {
  const animation: import('@bloddie/rspack/markup').BuiltAnimation
  export default animation
}
