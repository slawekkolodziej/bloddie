import {apply} from '../../packages/tiny/src/apply.ts'
import {instance,player,bridge} from './play.mjs'

// Files arrive independently. The first file can play before the last download.
const ready = Object.fromEntries(FILES.map(name=>[name,Promise.withResolvers()]))
onmessage = ({data:[name,bytes]}) => ready[name].resolve(new Uint8Array(bytes))
const file = name => ready[name].promise
async function unpack(name) {
  const data = await file(name)
  if (!name.endsWith('.bin')) return data
  const stream = new Response(data).body.pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
import {root} from "./attach.mjs"
const core=LINKED && file("core").then(root)
const attach=(k,raw)=>Promise.all([core,file(k)]).then(([load,b])=>load(b,raw))
const tiny = SMALL && (LINKED ? attach(SMALL,false) : file(SMALL).then(instance))
const raw = RAW && (LINKED ? attach(RAW,true) : PATCH ? Promise.all([file(SMALL),file(RAW)]).then(([b,p])=>instance(apply(b,p))) : file(RAW).then(instance))
for(const name of INPUTS) void (async () => {
  const film = name.endsWith('.bin')
  const [code,data] = await Promise.all([film ? tiny : raw,unpack(name)])
  const p = COPY && !film ? bridge(code,await tiny,data) : player(code,data)
  const ctx = new OffscreenCanvas(320,320).getContext('2d')
  function show(i) {
    p.frame(i)
    ctx.putImageData(new ImageData(p.pixels(),320),0,0)
    postMessage(i)
  }
  show(0)
  setTimeout(()=>show(1),1000/60)
})().catch(e=>postMessage(String(e)))
