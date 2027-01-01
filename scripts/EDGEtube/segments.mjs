// Verify every segment of the 1961 US inaugural address, in order, without writing any audio.
import assert from 'node:assert/strict'
import {openAudio} from '../../source/EDGEtube/red4ext/plugins/REDnode/apps/edgetube/stream.mjs'
const job=new AbortController()
try {
  const {url}=await openAudio('d6sGMV60Xc4',job.signal)
  const r=await fetch(url)
  assert.equal(r.headers.get('content-type'),'application/vnd.apple.mpegurl')
  const text=await r.text()
  assert(!text.includes('https:') && !text.includes('STREAM-INF'))
  const segments=text.split('\n').filter(x=>x && !x.startsWith('#'))
  assert(segments.length>100)
  let bytes=0
  for(const name of segments) {
    assert.match(name,/^\d+\.aac$/)
    const res=await fetch(new URL(name,url))
    assert.equal(res.status,200,'segment '+name)
    assert.equal(res.headers.get('content-type'),'audio/aac')
    const size=(await res.arrayBuffer()).byteLength
    assert(size>0)
    bytes+=size
  }
  console.log('PASS',segments.length,'complete audio segments,',bytes,'bytes')
} finally {
  job.abort()
}
