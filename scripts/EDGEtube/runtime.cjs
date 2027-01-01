const {Worker}=require('node:worker_threads')
const {once}=require('node:events')
const {join,resolve}=require('node:path')
const assert=require('node:assert/strict')
if (!process.env.REDNODE_HOME) throw Error('Set REDNODE_HOME to the installed red4ext/plugins/REDnode folder.')
const host=join(process.env.REDNODE_HOME,'host/resources')
const dir=process.env.EDGETUBE_DIR||resolve(__dirname,'../../source/EDGEtube/red4ext/plugins/REDnode/apps/edgetube')
const main=process.env.EDGETUBE_HUD_TEST==='1'
  ? require('node:path').relative(dir,join(__dirname,'hud-fixture.mjs')) : undefined
const dataDir=require('node:fs').mkdtempSync(join(require('node:os').tmpdir(),'edgetube-check-'))
const launch=()=>new Worker(join(host,'runtime/worker.js'),{workerData:{dir,dataDir,main,id:'edgetube',service:'service.mjs',sdk:join(host,'sdk/index.js')}})
const worker=launch()
worker.once('exit',()=>require('node:fs').rmSync(dataDir,{recursive:true,force:true}))
const ready=once(worker,'message')
let sid=0
function call(fn,...args){
  return new Promise((ok,no)=>{
    const id=++sid
    const done=m=>{
      if(m.sid!==id)return
      worker.off('message',done)
      if(m.error)no(Error(m.error))
      else ok(m.result)
    }
    worker.on('message',done)
    worker.postMessage({t:'service-call',sid:id,caller:{id:'edgetube'},fn,args})
  })
}
module.exports={worker,call,ready,host,dir,launch,dataDir}
module.exports.run=async()=>{
  await ready
  console.log('Runtime',process.execPath,process.versions.node)
  async function wait(check){
    for(let i=0;i<180;i++){
      const {data:d,fault}=await call('read')
      if(fault||d.message)throw Error(fault||d.message)
      if(d.searchStatus && !d.searchStatus.startsWith('Searching'))throw Error(d.searchStatus)
      if(check(d))return d
      await new Promise(r=>setTimeout(r,300))
    }
    throw Error('Timeout')
  }
  const send=(...a)=>call('send',...a)
  await send('volume',0)
  await send('search',"John Young's lunar salute on Apollo 16 NASA Video")
  const s=await wait(d=>d.results.length)
  assert(s.results.some(r=>r.id==='g5aPoRtF2vw'))
  console.log('Search PASS',s.results.length)
  assert.equal(await send('song','not-a-result'),false)
  await send('song','g5aPoRtF2vw')
  const d=await wait(d=>d.playing && d.position>.3)
  console.log('Audio PASS',d.codec,d.position,d.duration,d.volume)
  await send('pause')
  await wait(d=>d.audio && !d.playing)
  await send('seek',6)
  await wait(d=>d.position>5)
  await send('play')
  await wait(d=>d.playing && d.position>6.2)
  console.log('Pause / seek / resume PASS')
  await send('stop')
}
