// Run after scripts/build-wasm.sh --linked. Pass the previous whole build as the first argument.
// Each file starts cold: a previous file must not hide a missing dependency.
import {existsSync, readFileSync as read} from 'node:fs'
import assert from 'node:assert/strict'
const dir = 'packages/player/dist/linked/'
const code = name => new WebAssembly.Module(read(dir + name + '.wasm'))
const core = code('core')
const build = new TextDecoder().decode(WebAssembly.Module.customSections(core,'build')[0])
const old = new WebAssembly.Module(read(process.argv[2]))
const names = read('scripts/modules.txt','utf8').match(/^(?!core )[a-z]+(?= )/gm)
const bits = names.map((name,i)=>[name,1<<i])
bits.push(['gradients',1<<20],['outlines',1<<21])
const modules = new Map([...names,'original','gradients','outlines'].map(name=>[name,code(name)]))
const side = 96, bytes = side*side*4
function open(data, linked) {
  const x = new WebAssembly.Instance(linked ? core : old).exports
  const attach = name => new WebAssembly.Instance(modules.get(name),{[build]:x})
  if (linked) attach('original')
  const h = x.bl_engine_new()
  if (!linked) x.bl_have(h,8)
  const p = x.blood_alloc(data.length,16)
  new Uint8Array(x.memory.buffer,p,data.length).set(data)
  let id = x.bl_load(h,p,data.length)
  if (linked && id===-6) {
    attach('zip')
    x.bl_have(h,8)
    id = x.bl_load(h,p,data.length)
  }
  if(id<0) return {id}
  x.blood_free(p,data.length)
  const mask=x.bl_needs(h,id)
  if(linked) {
    for(const [name,bit] of bits) if(mask&bit) attach(name)
  }
  x.bl_have(h,mask)
  const out=x.blood_alloc(64,16), px=x.blood_alloc(bytes,16)
  assert.equal(x.bl_info(h,id,out,15),0)
  const info=Array.from(new Float32Array(x.memory.buffer,out,15))
  assert.equal(x.bl_view(h,id,side,side,0,.5,.5,1),0)
  return {id,mask,info,frame(t,fresh) {
    assert.equal(x.bl_command(h,id,3,t,0),0)
    let status=x.bl_render(h,id,+fresh,px,bytes,out,4)
    // Exercise image paints with the same small image on each side, without accessing external URLs.
    for(let i=0;status&2 && i<=info[5];i++) {
      assert.equal(x.bl_image_want(h,1e9,out,6),1)
      const index=new Float32Array(x.memory.buffer,out,1)[0]
      new Uint8Array(x.memory.buffer,out,4).set([248,113,32,200])
      assert.equal(x.bl_image(h,id,index,1,1,out,4),0)
      status=x.bl_render(h,id,+fresh,px,bytes,out,4)
    }
    assert(status>=0 && !(status&2))
    return [status,Buffer.from(x.memory.buffer,px,bytes)]
  }}
}
let seen=0, missing=0, rejected=0, frames=0, errors=0
for(const row of read('scripts/corpus.tsv','utf8').trimEnd().split('\n').slice(1)) {
  const [path,,,,kind,,,,,,holdout] = row.split('\t')
  if (holdout || kind==='image') continue
  if(!existsSync('corpus/'+path)){ missing++;continue }
  try {
    const data=read('corpus/'+path)
    const a=open(data,false), b=open(data,true)
    assert.equal(a.id,b.id)
    if(a.id<0){rejected++; continue}
    assert.deepEqual(a.info,b.info)
    assert.equal(a.mask,b.mask & 1023)
    const [,,,start,end]=a.info
    for(const f of [0,.37,.79]) {
      const t=start+(end-start)*f
      const [sa,pa]=a.frame(t,!f), [sb,pb]=b.frame(t,!f)
      assert.equal(sa,sb)
      assert(pa.equals(pb), `pixels at ${t}, mask ${b.mask}`)
      frames++
    }
    seen++
  } catch(e) { if(++errors<=10)console.error(path,e.stack) }
  if (process.env.LIMIT && seen>=Number(process.env.LIMIT))break
}
console.log({seen,missing,rejected,frames,errors})
if(errors||!seen)process.exitCode=1
