import { Stage } from '../src/worker/stage.ts'
import { fakeEngine } from './fake-engine.ts'

// Answers "ping" as well, so that tests can tell how many engines were needed.
let engines = 0
new BroadcastChannel('fake').onmessage = () => new BroadcastChannel('fake-answer').postMessage(engines)
new Stage(async () => {
  engines++
  return { exports: fakeEngine(), has: 0, extend: async () => {} }
})
