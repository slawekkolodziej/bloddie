// Test harness only, for the current Blood layout and trusted solid fills.
export function instance(bytes) {
  const x = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
  return {x, h: x.bl_engine_new?.()}
}
const size = 320, bytes = size * size * 4
function check(n) {
  if (n < 0) throw Error(`ABI error ${n}`)
  return n
}
export function player({x,h}, data) {
  const raw = !!h
  const send = (fn,...args) => check(fn(...args))
  const p = x.blood_alloc(data.length || 8,16)
  new Uint8Array(x.memory.buffer,p,data.length).set(data)
  const id = raw ? check(x.bl_load(h,p,data.length)) : x.tn_load(p,data.length)
  x.blood_free(p,data.length || 8)
  if (raw ? x.bl_needs(h,id) !== 0 : !id) throw Error('unsupported file')
  const keys = raw ? [h,id] : [id]
  const rect = x.blood_alloc(16,16), px = x.blood_alloc(bytes,16)
  send(raw ? x.bl_view : x.tn_view,...keys,size,size,0,.5,.5,1,0,0)
  return {
    pixels: () => new Uint8ClampedArray(x.memory.buffer,px,bytes),
    frame(i) {
      send(raw ? x.bl_command : x.tn_command,...keys,3,i,0)
      return send(raw ? x.bl_render : x.tn_render,...keys,+(i===0),px,bytes,rect,4)
    }
  }
}
export function bridge(engine, tiny, input) {
  const source = player(engine,input), sink = player(tiny,new Uint8Array(new Float32Array([0,0,0,0,0,size,size,60,0,120]).buffer))
  const x = tiny.x, header = x.blood_alloc(184,16)
  // Seven Vecs: verbs, points, ops, paints, stops, effects and numbers. Only the first four are exercised.
  const widths = [1,8,56,48,20,0,4], buffers = widths.map(()=>[0,0])
  function copy() {
    const a = new Uint32Array(engine.x.memory.buffer), list = a[254] >>> 2
    if (!list || a[list+42] !== size) throw Error('wrong List')
    let b = new Uint32Array(x.memory.buffer), total = 184
    b.set(a.subarray(list,list+46),header/4)
    for (let k=0;k<7;k++) {
      const pos = list+6*k, n = a[pos+2]
      if (!n) continue
      if (!widths[k] || k>3) throw Error('unexpected paint or effect')
      const len = n*widths[k], buf = buffers[k]
      if (buf[1]<len) {
        if(buf[0]) x.blood_free(...buf)
        buf[1] = 2*len
        buf[0] = x.blood_alloc(buf[1],16)
        b = new Uint32Array(x.memory.buffer)
      }
      new Uint8Array(b.buffer,buf[0],len).set(new Uint8Array(a.buffer,a[pos],len))
      b[header/4+6*k] = buf[0]
      total += len
    }
    return total
  }
  return {copy, pixels:sink.pixels, frame(i) {
    source.frame(i)
    copy()
    new Uint32Array(x.memory.buffer)[254] = header
    const result = sink.frame(i)
    new Uint32Array(x.memory.buffer)[254] = 0
    return result
  }}
}
