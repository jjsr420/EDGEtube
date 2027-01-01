const {worker,call,ready}=require('./runtime.cjs')
const assert=require('node:assert/strict')
const delay=ms=>new Promise(r=>setTimeout(r,ms))
const read=async()=>{const {data,fault}=await call('read'); if(fault||data.message)throw Error(fault||data.message);return data}
const send=async(...args)=>assert.equal(await call('send',...args),true,args[0])
const first='g5aPoRtF2vw', second='d6sGMV60Xc4'
const wait=async(check,step,seconds=45)=>{
  let d
  for(let i=0;i<seconds*10;i++){
    d=await read()
    if(check(d))return d
    await delay(100)
  }
  throw Error(step+' timed out '+JSON.stringify([d.track,d.repeat,d.position,d.duration,d.playing,d.loading,d.searchStatus]))
}
const search=async(q,id)=>{
  await send('search',q)
  await wait(d=>d.results.some(x=>x.id===id),'find '+id)
}
const starts=id=>wait(d=>d.track===id && d.playing && d.position>.1,'start '+id)
async function nearEnd(id) {
  const d=await starts(id)
  await send('seek',d.duration-1.6)
  await wait(s=>s.position>s.duration-2.1,'seek near end',8)
}
async function loop(id) {
  const key=(await read()).artKey
  await nearEnd(id)
  await wait(s=>s.track===id && s.playing && s.position>0 && s.position<2,'repeat',15)
  assert.notEqual((await read()).artKey,key)
  assert.equal(await call('thumbnail',key),null)
}
async function run(){
  await ready
  await send('volume',0)
  assert.equal((await read()).repeat,'off')
  assert.equal(await call('send','repeat','bad'),false)
  await search('John Young lunar salute NASA Apollo 16',first)
  await send('song',first)
  await starts(first)
  await send('repeat','all')
  await loop(first)
  console.log('PASS single-entry Repeat All')
  await search('Inaugural Address of John F. Kennedy USG 17 MI',second)
  await send('add',second)
  await send('repeat','one')
  assert.equal((await read()).repeat,'one')
  await loop(first)
  console.log('PASS Repeat One with a second track waiting')
  await send('repeat','all')
  await nearEnd(first)
  await starts(second)
  console.log('PASS natural transition to second item')
  await nearEnd(second)
  await starts(first)
  console.log('PASS last track -> first with Repeat All')
  await send('prev')
  assert.equal((await read()).track,second)
  await send('next')
  await starts(first)
  await send('repeat','all')
  assert.equal((await read()).repeat,'off')
  await send('remove',second)
  await nearEnd(first)
  await wait(s=>!s.audio && !s.loading && !s.playing,'stop at end',12)
  assert.equal((await read()).artKey,0)
  console.log('PASS manual wrap + toggle off + final stop')
  await send('repeat','one')
  await send('play')
  await starts(first)
  await send('stop')
  await delay(1600)
  const state=await read()
  assert(!state.audio&&!state.playing&&!state.loading)
  console.log('PASS explicit stop cancels repeating playback')
}
module.exports={run}
