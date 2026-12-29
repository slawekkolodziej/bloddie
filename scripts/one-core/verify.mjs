// Exercise the real split boundary, including the build ID that modules import.
import {readFileSync as read} from 'node:fs'
import {strict as assert} from 'node:assert'
import {compile} from '../../packages/tiny/compile.ts'
import {apply} from '../../packages/tiny/src/apply.ts'
import {instance,player} from './play.mjs'
const base=read('packages/core/dist/levels/base.wasm')
const engine=instance(apply(base,read('.one/patch')))
const dir='packages/player/dist/'
for(const name of ['shapes','fx','text','zip','warp','expr','images','sound','machine','rare']) {
  const mod=new WebAssembly.Module(read(dir+name+'.wasm'))
  const id=WebAssembly.Module.imports(mod)[0].module
  new WebAssembly.Instance(mod,{[id]:engine.x})
}
const note=read('corpus/real/illustration-app/omarek386-MyNoteApp-note.json')
const refs=[engine,instance(read('.one/combined.wasm')),instance(apply(base,read('.one/matched')))].map(e=>player(e,note))
function compare(players,n) {
  for(let i=0;i<n;i++) {
    for(const p of players)p.frame(i)
    for(const p of players.slice(1))assert.ok(Buffer.from(p.pixels()).equals(Buffer.from(players[0].pixels())),`frame ${i}`)
  }
}
compare(refs,120)
const builds=[read('packages/core/dist/compiled/shapes.wasm'),base,read('.one/sink.wasm'),read('.one/joint.wasm')].map(instance)
for(const f of read('scripts/one-core/files.txt','utf8').trim().split('\n')) {
  const {data}=await compile('corpus/'+f)
  compare(builds.map(x=>player(x,data)),30)
}
console.log('10 modules linked; 120 original and 600 compiled frames match')

// Draw before and after extending the same instance, in both orders.
import {root} from './attach.mjs'
const part = name => read(dir+'linked/'+name+'.wasm')
const {data} = await compile('corpus/'+read('scripts/one-core/files.txt','utf8').split('\n')[0])
for(const first of [true,false]) {
  const attach = root(part('core'))
  const players = []
  for(const raw of [first,!first]) {
    const input = raw ? note : data
    const ref = instance(read(raw ? dir+'engine.wasm' : 'packages/core/dist/compiled/shapes.wasm'))
    const linked = attach(part(raw ? 'original' : 'film'),raw)
    players.push([player(ref,input),player(linked,input)])
    for(const pair of players) compare(pair,60)
  }
}
console.log('Both readers keep drawing in either loading order')
