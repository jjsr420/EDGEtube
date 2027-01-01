// Test worker only. Feed a held/released chord to the unchanged service.
// Never send keyboard input to Cyberpunk or any other application.
import { createRequire } from 'node:module'
import { parentPort } from 'node:worker_threads'
import { join } from 'node:path'
import { pkg } from 'rednode'
import assert from 'node:assert/strict'

const key = createRequire(import.meta.url)(join(pkg.dir, 'hud-key.node'))
assert.equal(typeof key.hudKeys(0x3db,0x353), 'number')
assert.equal(key.overlayKey(0),0)
let modifiersHeld=false
key.overlayKey = action => {
  if(modifiersHeld)return 2
  parentPort.postMessage({cursor:action})
  return 1
}
let held = 0
let current
key.hudKeys = (roll,pause) => {
  current=[roll,pause]
  return held
}
parentPort.on('message', m => {
  if (m.t === 'test-modifiers') modifiersHeld=m.down
  if (m.t === 'test-bindings') parentPort.postMessage({bindings:current})
  if (m.t === 'test-hud-chord') held = Number(m.held)
})
