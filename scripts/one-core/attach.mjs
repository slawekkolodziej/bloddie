export function root(bytes) {
  const mod=new WebAssembly.Module(bytes), x=new WebAssembly.Instance(mod).exports
  const key=new TextDecoder().decode(WebAssembly.Module.customSections(mod,'build')[0])
  return (data,raw)=>{
    new WebAssembly.Instance(new WebAssembly.Module(data),{[key]:x})
    return {x,h:raw?x.bl_engine_new():undefined}
  }
}
