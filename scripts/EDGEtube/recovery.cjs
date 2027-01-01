// Simulate one early end report from the test renderer, then require the
// real Chromium audio clock to resume with a fresh relay and artwork.
const assert=require('node:assert/strict')
const {worker,call,ready}=require('./runtime.cjs')
async function wait(test) {
  for(let i=0;i<350;i++){
    const {data:d,fault}=await call('read')
    if(fault || d.message)throw Error(fault||d.message)
    if(test(d))return d
    await new Promise(r=>setTimeout(r,100))
  }
  throw Error('Playback state timed out')
}
async function run(){
  await ready
  await call('send','volume',0)
  await call('send','search','John Young lunar salute NASA Apollo 16')
  const id='g5aPoRtF2vw'
  await wait(d=>d.results.some(row=>row.id===id))
  await call('send','song',id)
  const first=await wait(d=>d.playing && d.position>0.3)
  const next='d6sGMV60Xc4'
  await call('send','search','Inaugural Address of John F. Kennedy USG 17 MI')
  await wait(d=>d.results.some(row=>row.id===next))
  assert(await call('send','add',next))
  await wait(d=>d.position>3)
  const {output}=await call('read')
  await call('read',{id:output.id,seek:output.seek,position:output.position,ended:true})
  const recovered=await wait(d=>d.audio && d.artKey!==first.artKey)
  assert.equal(recovered.track,id)
  assert.equal(recovered.queue[1].id,next)
  assert(recovered.position>2,'Restarted at the beginning')
  await wait(d=>d.track===id && d.position>6)
  await call('send','stop')
  console.log('PASS simulated early end resumed the same track at',recovered.position,'seconds with the next item still queued')
}

module.exports={run}
