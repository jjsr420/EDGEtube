// Isolated REDnode Electron host. Use its packaged SDK, preload, renderer,
// worker and Chromium media pipeline. No connection to the running game.
const {app,protocol,BrowserWindow,ipcMain}=require('electron')
const fs=require('node:fs')
const {join}=require('node:path')
const assert=require('node:assert/strict')
process.env.EDGETUBE_HUD_TEST='1'
const {worker,call,ready,host,dir}=require('./runtime.cjs')
const test=process.env.EDGETUBE_CASE||'smoke'
protocol.registerSchemesAsPrivileged([{scheme:'rednode',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}])
let w
const game={connected:true,overlay:'passive'}
worker.on('message',m=>{
  if(m.t==='state')worker.postMessage({t:'reply',rid:m.rid,result:{game}})
  if(m.t==='service' && m.msg?.op==='emit'){
    worker.postMessage({t:'reply',rid:m.rid,result:true})
    w?.webContents.send('rednode:event',{event:'service',provider:'edgetube',name:m.msg.name,data:m.msg.data})
  }
})
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const evaluate=s=>w.webContents.executeJavaScript(s)
async function run(){
  await app.whenReady()
  await ready
  console.log('REDnode runtime',process.versions.electron,process.versions.chrome,test)
  protocol.handle('rednode',async request=>{
    const u=new URL(request.url)
    if(!['ui','sdk'].includes(u.host)||!/^\/[a-z0-9_.-]+$/i.test(u.pathname))return new Response('',{status:404})
    const file=join(host,u.host==='ui'?'app/ui':'sdk',u.pathname)
    return new Response(await fs.promises.readFile(file),{headers:{'Content-Type':'text/javascript'}})
  })
  const info={spaces:{names:['Default']},canPin:true,onHud:true,version:'test'}
  for(const name of ['info','action'])ipcMain.handle('rednode:app:'+name,()=>info)
  ipcMain.handle('rednode:state',()=>({connected:true,mode:game.overlay,game}))
  ipcMain.handle('rednode:call',()=>null)
  ipcMain.handle('rednode:service',(_,msg)=>msg.op==='connect'?{id:'edgetube'}:call(msg.fn,...msg.args))
  await call('send','volume',0)
  w=new BrowserWindow({show:false,width:510,height:566,transparent:true,webPreferences:{
    offscreen:true,contextIsolation:true,sandbox:true,preload:join(host,'app/preload.js')}})
  w.webContents.setAudioMuted(true)
  w.webContents.on('console-message',(_,details)=>{if(details.level==='error')console.log('Renderer error:',details.message.split('http:')[0].slice(0,170))})
  await w.loadFile(join(dir,'index.html'))
  for(let i=0;i<60 && !(await evaluate("document.getElementById('link').textContent==='READY'"));i++)await sleep(100)
  assert.equal(await evaluate("document.getElementById('link').textContent"),'READY')
  assert.equal(await evaluate("document.querySelectorAll('video,iframe').length"),0)
  console.log('PASS offscreen EDGEtube connected')
  if(test==='longplay'){
    await evaluate("const frame=document.querySelector('rn-window');if(!frame.hasAttribute('rolled'))frame.toggleRollup()")
    assert(await evaluate("document.querySelector('rn-window').hasAttribute('rolled')"))
    console.log('Panel rolled up for continuous playback')
  }
  if(test==='smoke')return
  if(test==='output'){
    const events=[]
    w.webContents.on('audio-state-changed',event=>events.push(event.audible))
    assert(w.webContents.isAudioMuted())
    await evaluate("document.querySelector('#filter').value='John Young lunar salute NASA Apollo 16';document.querySelector('#searchForm').requestSubmit()")
    for(let i=0;i<120;i++){
      const {data}=await call('read')
      const index=data.results.findIndex(row=>row.id==='g5aPoRtF2vw')
      if(index>=0){
        await call('send','volume',0.4)
        await call('send','song',data.results[index].id)
        break
      }
      await sleep(200)
    }
    const shortcut=async held=>{
      worker.postMessage({t:'test-hud-chord',held})
      await sleep(130)
      worker.postMessage({t:'test-hud-chord',held:0})
      await sleep(750)
    }
    for(let i=0;i<120;i++){
      const {data}=await call('read')
      if(data.playing && data.position>1)break
      if(data.message)throw Error(data.message)
      await sleep(200)
    }
    assert((await call('read')).data.playing)
    await shortcut(1)
    assert(await evaluate("document.querySelector('rn-window').hasAttribute('rolled')"))
    await shortcut(2)
    const paused=(await call('read')).data
    assert(paused.audio && !paused.playing)
    await shortcut(2)
    const resumed=(await call('read')).data
    assert(resumed.playing && resumed.position>paused.position)
    await shortcut(1)
    assert(await evaluate("!document.querySelector('rn-window').hasAttribute('rolled')"))
    assert(await evaluate("!document.querySelector('#art').hidden"))
    await call('send','stop')
    await sleep(600)
    assert(events.includes(true) && events.at(-1)===false)
    console.log('PASS rolled pause/resume and thumbnail. Host output muted. Audio events',events)
    return
  }
  if(!['longplay','repeat','recovery','runtime'].includes(test))throw Error('Unknown test')
  await require('./'+test+'.cjs').run()
}
setTimeout(()=>app.exit(2),test==='longplay'?265000:110000).unref()
run().then(()=>app.exit(0)).catch(e=>{console.log(e.stack);app.exit(1)})
