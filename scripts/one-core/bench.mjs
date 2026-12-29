// From the repo root: flock /tmp/opencode/bench.lock node scripts/one-core/bench.mjs
import {readFileSync as read} from 'node:fs'
import {createServer} from 'node:http'
import {brotliCompressSync,gzipSync,inflateRawSync} from 'node:zlib'
import {strict as assert} from 'node:assert'
import {buildSync} from '../../packages/tiny/node_modules/esbuild/lib/main.js'
import {chromium} from '../../packages/visual/node_modules/playwright/index.mjs'
import {compile,pack} from '../../packages/tiny/compile.ts'
import {apply} from '../../packages/tiny/src/apply.ts'
import {instance,player,bridge} from './play.mjs'
// [compiled player, original player or patch]. Single-format pages have one common control each.
const modes = {
  film: ["shapes"], original: ["", "engine"], today: ["", "engine"],
  linked: ["film", "original"], solo:["", "original"], side:["shapes", "engine"], copy:["sink", "eval"],
  patch:["base","patch"], matched:["base","matched"], finished:["shapes","finished"],
}
const assets = {engine:read('packages/player/dist/engine.wasm'),shapes:read('packages/core/dist/compiled/shapes.wasm'),base:read('packages/core/dist/levels/base.wasm')}
for(const key of ['eval.wasm','sink.wasm','joint.wasm','combined.wasm','combined.patch.wasm','match.wasm','matched','patch','finished']) assets[key.replace(/\.wasm$/,'')] = read('.one/'+key)
for(const [base,patch,target] of [['base','patch','engine'],['shapes','finished','engine'],['base','matched','match'],['joint','combined.patch','combined']]) assert.deepEqual(Buffer.from(apply(assets[base],assets[patch])),assets[target])
import {root} from "./attach.mjs"
for(const key of ["core","original","film"])assets[key]=read("packages/player/dist/linked/"+key+".wasm")
const note = '0.json'
assets[note] = read('corpus/real/illustration-app/omarek386-MyNoteApp-note.json')
const files = read('scripts/one-core/files.txt','utf8').trim().split('\n')
const excluded = new Set(read("scripts/corpus.tsv", "utf8").split("\n").filter(line => line.includes("holdout")).map(line => line.split("\t")[0]))
assert.equal(new Set(files).size, 20)
for(const [i,path] of files.entries()) {
  assert(!excluded.has(path))
  assets[`${i+1}.json`] = read('corpus/'+path)
  assets[`${i+1}.bin`] = pack((await compile('corpus/'+path)).data)
}
const gzip = b=>gzipSync(b,{level:9}), kb = n=>+(n/1024).toFixed(2)
const compressed = new Map()
function sizes(b) {
  if(!compressed.has(b)) compressed.set(b,[gzip(b),brotliCompressSync(b)])
  return compressed.get(b)
}
const median = a=>a.sort((x,y)=>x-y)[a.length>>1]
const pages = []
for (const n of [1,5,20,0]) for(const [mode,[small,raw]] of Object.entries(modes)) {
  if(!process.env.PROTOTYPES && ["side","copy","patch","matched","finished"].includes(mode))continue
  if ((!n)!==(mode==='original'||mode==="solo") || (mode==='film' && n!==1)) continue
  const inputs = [...(raw?[note]:[]),...Array.from({length:n},(_,i)=>`${i+1}.${small?'bin':'json'}`)]
  const keys = [raw==="original"?"core":null,small,raw,...inputs].filter(Boolean)
  const copy = mode==='copy', patch = mode==='matched'||mode==='patch'||mode==='finished'
  const define = Object.fromEntries(Object.entries({LINKED:raw==="original",FILES:keys,INPUTS:inputs,SMALL:small,RAW:raw||'',COPY:copy,PATCH:patch}).map(([k,v])=>[k,JSON.stringify(v)]))
  const worker = buildSync({entryPoints:['scripts/one-core/start.mjs'],bundle:true,minify:true,write:false,define}).outputFiles[0].contents
  const html = Buffer.from(`<script>let left=${inputs.length},w=new Worker('/worker');w.onmessage=({data:i})=>{if(typeof i==='string')throw Error(i);if(!i)window.first??=performance.now();else if(!--left)window.done=performance.now()};for(let k of ${JSON.stringify(keys)})fetch('/'+k).then(r=>r.arrayBuffer()).then(b=>w.postMessage([k,b],[b]))</script>`)
  const entries = {'':html,worker,...Object.fromEntries(keys.map(k=>[k,assets[k]]))}
  const totals = [0,1].map(i=>kb(Object.entries(entries).reduce((sum,[k,b])=>sum+(k.endsWith('.bin')?b:sizes(b)[i]).length,0)))
  pages.push({mode,n,entries,totals,inputs,copy,patch,small,raw})
}
async function network() {
  let entries
  const server = createServer((req,res)=>{
    const k=req.url.slice(1), b=entries[k]
    if(!b){res.writeHead(404);res.end();return}
    res.writeHead(200,{'content-type':!k?'text/html':k==='worker'?'text/javascript':'application/octet-stream','cache-control':'no-store','content-encoding':k.endsWith('.bin')?'identity':'gzip'})
    res.end(k.endsWith('.bin')?b:sizes(b)[0])
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const browser = await chromium.launch({channel:'chromium'})
  try {
    for (const [speed,latency] of [[1.6,150],[9,170]]) {
      for(let round=0;round<+(process.env.RUNS||3);round++) for(const row of round%2?[...pages].reverse():pages) {
        entries=row.entries
        const p=await browser.newPage(), c=await p.context().newCDPSession(p)
        p.on('pageerror',console.error)
        p.on("requestfailed",r=>console.error(r.url(),r.failure()))
        await c.send('Network.enable')
        await c.send('Network.emulateNetworkConditions',{offline:false,latency,downloadThroughput:speed*125000,uploadThroughput:speed*125000})
        await p.goto('http://127.0.0.1:'+server.address().port)
        await p.waitForFunction(()=>window.done,undefined,{timeout:20000})
        const t=await p.evaluate(()=>[window.first,window.done].map(Math.round))
        ;(row[speed]??=[]).push(t)
        console.log('trial',speed,row.mode,row.n,...t)
        await p.close()
      }
    }
  } finally {await browser.close();server.close()}
  for(const row of pages)console.log(row.mode,row.n,...row.totals,...[1.6,9].flatMap(s=>[0,1].map(i=>median(row[s].map(t=>t[i])))))
}
function cpu() {
  for (const [name,b] of Object.entries(assets)) if(!name.includes('json')&&!name.endsWith('.bin'))console.log(name,...sizes(b).map(x=>kb(x.length)))
  const ref = player(instance(assets.engine),assets[note]), test = bridge(instance(assets.eval),instance(assets.sink),assets[note])
  const times = [], lengths=[]
  for(let i=0;i<120;i++) {
    ref.frame(i);test.frame(i);assert.deepEqual(test.pixels(),ref.pixels())
    lengths.push(test.copy())
    // Repeated hot copies of this frame isolate the bridge from evaluation and drawing.
    const start=performance.now()
    for(let j=0;j<500;j++)test.copy()
    times.push((performance.now()-start)*2)
  }
  console.log('copy bytes/us',median(lengths),median(times))
  for(const row of pages) {
    const {small,raw,copy,patch,inputs}=row
    const link=raw==="original" && root(assets.core)
    const tiny=link && small?link(assets.film,false):small&&instance(assets[small]), engine=link?link(assets.original,true):raw&&instance(patch?apply(assets[small],assets[raw]):assets[raw])
    const players=inputs.map(k=>k.endsWith('.bin')?player(tiny,inflateRawSync(assets[k])):copy?bridge(engine,tiny,assets[k]):player(engine,assets[k]))
    // CPU per page frame. Include the copy and seeks, exclude presentation and downloads.
    const samples=[]
    for(let r=0;r<9;r++) {
      const a=process.threadCpuUsage()
      for(let j=0;j<180;j++)for(const p of players)p.frame(j%30)
      const b=process.threadCpuUsage(a)
      if(r>1)samples.push((b.user+b.system)/180000)
    }
    console.log(row.mode,row.n,...row.totals,median(samples).toFixed(3),([link?null:tiny,engine].filter(Boolean).reduce((n,v)=>n+v.x.memory.buffer.byteLength,0)/1048576).toFixed(2))
  }
}
if(process.argv[2]==='cpu')cpu();else await network()
