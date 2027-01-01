const {chromium}=require('playwright-core')
const {worker,call,ready,dir,host,launch,dataDir}=require('./runtime.cjs')
const {join,resolve}=require('node:path')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const review=resolve(__dirname,'../../review/EDGEtube')
fs.mkdirSync(review,{recursive:true})
const manifest=JSON.parse(fs.readFileSync(join(dir,'rednode-app.json')))
let context
async function main() {
  await ready
  if(!process.env.EDGETUBE_READY_ONLY)await call('send','volume',0)
  context = await chromium.launchPersistentContext('',{
    executablePath:process.env.TEST_CHROME || join(process.env.LOCALAPPDATA,'ms-playwright/chromium-1260/chrome-win64/chrome.exe'),
    headless:true, args:['--allow-file-access-from-files','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-gpu','--disable-background-networking','--autoplay-policy=no-user-gesture-required','--mute-audio'],
    userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.0.0 Safari/537.36', locale:'en-US',
    viewport:{width:manifest.width,height:manifest.height}, deviceScaleFactor:1.5
  })
  context.setDefaultTimeout(6500)
  const errors = []
  const {pathToFileURL}=require('node:url')
  const page=join(dataDir,'panel.html')
  const html=fs.readFileSync(join(dir,'index.html'),'utf8')
    .replace('<head>', '<head><base href="'+pathToFileURL(dir+'/').href+'">')
    .replaceAll('rednode://sdk/',pathToFileURL(join(host,'sdk')+'/').href)
    .replaceAll('rednode://ui/',pathToFileURL(join(host,'app/ui')+'/').href)
  fs.writeFileSync(page,html)
  await context.route('**/*', async r=>{
    const url = new URL(r.request().url())
    if(url.hostname==='fonts.googleapis.com') return r.fulfill({contentType:'text/css',body:''})
    if(url.hostname==='127.0.0.1' && /^\/[a-f0-9]{48}(?:\/(?:index\.m3u8|\d+\.aac))?$/.test(url.pathname))return r.continue()
    if(url.protocol==='file:')return r.continue()
    return r.abort()
  })
  const panel = await context.newPage()
  panel.on('pageerror', e=>{errors.push(e.message);console.log(e.message)})
  panel.on('console', m=>{if(m.type()==='warning'||m.type()==='error') console.log(m.text().replace(/http:\/\/127\.0\.0\.1:\d+\/[a-f0-9]{48}/g,'[local stream]'))})
  let hold, delayed
  const hudReplies=[],cursorKeys=[]
  let gameMode='passive',acceptCursor=true
  const setMode=async mode=>{
    gameMode=mode
    worker.postMessage({t:'event',message:{event:'state',state:{connected:true,overlay:mode}}})
    await panel.evaluate(mode=>window.emitOverlay({event:'overlay',mode}),mode)
  }
  worker.on('message',m=>{
    if(m.t==='service' && m.msg?.op==='emit' && m.msg.name==='playback'){
      worker.postMessage({t:'reply',rid:m.rid,result:true})
      void overlay({event:'service',provider:'edgetube',name:'playback',data:{}})
    }
    if(m.t==='state')worker.postMessage({t:'reply',rid:m.rid,result:{game:{connected:true,overlay:gameMode}}})
    if(m.cursor){
      cursorKeys.push(m.cursor)
      if(acceptCursor)void setMode(m.cursor===1?'interactive':'passive')
    }
  })
  await panel.exposeFunction('bridge',async msg=>{
    if(msg.op==='connect')return {id:'edgetube'}
    const result=await call(msg.fn,...msg.args)
    if (msg.fn==='send' && msg.args[0]==='hud-result')hudReplies.push([msg.args[1].result,result])
    if (msg.fn==='thumbnail' && hold) {
      delayed=true
      await hold
    }
    return result
  })
  await panel.addInitScript(version=>{
    const listeners=new Set()
    window.emitOverlay=m=>listeners.forEach(fn=>fn(m))
    const info=()=>({spaces:{names:['Default']},canPin:true,canKey:true,version,
      onHud:localStorage.getItem('test.onHud')==='yes'})
    window.rednode={on(fn){listeners.add(fn);return ()=>listeners.delete(fn)},call(){},
    state:async()=>({mode:'passive'}),service:m=>window.bridge(m),
    windowInfo:async()=>info(),
    windowAction:async(action,value)=>{
      const actions=JSON.parse(localStorage.getItem('test.actions')||'[]')
      actions.push([action,value])
      localStorage.setItem('test.actions',JSON.stringify(actions))
      if(action==='pin-hud')localStorage.setItem('test.onHud',value?'yes':'no')
      window.emitOverlay({event:'window-info',info:info()})
      return info()
    }}
  },manifest.version)
  await panel.goto(pathToFileURL(page).href)
  const shot = name=>panel.screenshot({path:join(review,name+'.png')})
  const wait = (id,value)=>panel.waitForFunction(([id,v])=>document.getElementById(id).textContent===v,[id,value])

  await wait('link','READY')
  assert.equal(await panel.locator('#art').isVisible(),false)
  assert.equal(await panel.locator('.brand').getAttribute('aria-label'),'NewTube')
  const overlay=message=>panel.evaluate(m=>window.emitOverlay(m),message)
  const focus=focused=>overlay({event:'focus',focused})
  const gamepad=(buttons,pressed=[],connected=true)=>overlay({event:'game',name:'gamepad',buttons,pressed,connected})
  const opacity=async value=>panel.waitForFunction(v=>Number(getComputedStyle(document.querySelector('rn-window')).opacity)===v,value)
  const pressed=async active=>assert.equal(await panel.getAttribute('#fade','aria-pressed'),String(active))
  const fadeShot=name=>panel.screenshot({path:join(review,name+'.png'),omitBackground:true})
  const verifyPin=async()=>{
    assert.equal(await panel.evaluate(async()=> (await window.rednode.windowInfo()).onHud),true)
    assert.deepEqual(await panel.evaluate(()=>JSON.parse(localStorage.getItem('test.actions'))),[['pin-hud',true]])
    assert(await panel.locator('rn-window').isVisible())
  }
  const chord=['lb','rb','up']
  await verifyPin()
  await pressed(false)
  await opacity(1)
  await focus(true)
  const defaults={roll:{mods:3,key:'['},pause:{mods:3,key:'S'}}
  const custom={roll:{mods:24,key:'F2'},pause:{mods:4,key:'K'}}
  const keyLabel=(id,key)=>panel.locator(id).getByRole('button',{name:key,exact:true})
  async function checkBindings(expected){
    if(process.env.EDGETUBE_HUD_TEST!=='1')return
    const response=new Promise(resolve=>{
      const receive=m=>{if(m.bindings){worker.off('message',receive);resolve(m.bindings)}}
      worker.on('message',receive)
    })
    worker.postMessage({t:'test-bindings'})
    assert.deepEqual(await response,expected)
  }
  async function restartRead(){
    const fresh=launch()
    const {once}=require('node:events')
    try {
      await once(fresh,'message')
      fresh.postMessage({t:'service-call',sid:1,caller:{id:'edgetube'},fn:'read',args:[]})
      for(;;){
        const [msg]=await once(fresh,'message')
        if(msg.sid===1)return msg.result.shortcuts
      }
    } finally {await fresh.terminate()}
  }
  const apply=async()=>{
    await panel.click('#saveKeys')
    await panel.locator('#editor').waitFor({state:'hidden'})
  }
  assert.deepEqual((await call('read')).shortcuts,defaults)
  await checkBindings([0x3db,0x353])
  await panel.click('#shortcuts')
  await panel.mouse.move(4,8)
  await shot('shortcuts')
  assert.equal(await panel.locator('#saveKeys').isVisible(),true)
  assert.equal(await panel.locator('#screen').isVisible(),false)
  await keyLabel('#keys','S').click()
  assert(await panel.isDisabled('#saveKeys'))
  await keyLabel('#keys','V').click()
  assert(await panel.isDisabled('#saveKeys'))
  for(const m of ['R Ctrl','R Shift'])await keyLabel('#mods',m).click()
  await keyLabel('#keys','F2').click()
  await panel.click('#editPause')
  for(const m of ['L Ctrl','L Shift'])await keyLabel('#mods',m).click()
  assert(await panel.isDisabled('#saveKeys'))
  await keyLabel('#mods','L Alt').click()
  await keyLabel('#keys','K').click()
  await apply()
  assert.deepEqual((await call('read')).shortcuts,custom)
  await checkBindings([0x1871,0x44b])
  assert.deepEqual(await restartRead(),custom)
  assert(await call('saveShortcuts',{...custom,roll:custom.pause}))
  assert(await call('saveShortcuts',{...custom,roll:{mods:0,key:'A'}}))
  await panel.click('#shortcuts')
  await panel.click('#resetKeys')
  await panel.click('#cancelKeys')
  assert.deepEqual((await call('read')).shortcuts,custom)
  fs.writeFileSync(join(dataDir,'shortcuts.json'),'bad config')
  assert.deepEqual(await restartRead(),defaults)
  await panel.click('#shortcuts')
  await panel.click('#resetKeys')
  await apply()
  await checkBindings([0x3db,0x353])
  assert.deepEqual(await restartRead(),defaults)
  console.log('PASS edit both bindings, native arguments, conflicts, cancel, service restart, corrupt settings and defaults')
  await panel.fill('#filter','Untouched')
  await panel.keyboard.press('u')
  await pressed(false)
  await panel.keyboard.down('ControlRight')
  await panel.keyboard.down('ShiftRight')
  await panel.keyboard.down('F2')
  await panel.keyboard.down('F2')
  await panel.keyboard.up('F2')
  await panel.keyboard.up('ShiftRight')
  await panel.keyboard.up('ControlRight')
  await pressed(false)
  await panel.keyboard.press('ControlLeft+ShiftRight+F2')
  await panel.keyboard.press('ControlRight+ShiftLeft+F2')
  await pressed(false)
  const setKeys=held=>worker.postMessage({t:'test-hud-chord',held})
  const releaseKeys=async()=>{setKeys(0);await panel.waitForTimeout(85)}
  async function checkIdleShortcut(){
    if(process.env.EDGETUBE_HUD_TEST!=='1')return
    const before=(await call('read')).data
    setKeys(2)
    await panel.waitForTimeout(130)
    await releaseKeys()
    const after=(await call('read')).data
    assert(!after.playing && !after.loading && !after.audio)
    assert.equal(after.track,before.track)
    assert.deepEqual(after.queue,before.queue)
    console.log('PASS S leaves idle player alone, queue size',after.queue.length)
  }
  await checkIdleShortcut()
  const tapShortcut=async()=>{
    if(process.env.EDGETUBE_HUD_TEST!=='1')return panel.click('#fade')
    const seq=(await call('read')).hudSequence
    worker.postMessage({t:'test-hud-chord',held:true})
    await panel.waitForTimeout(100)
    worker.postMessage({t:'test-hud-chord',held:false})
    await panel.waitForTimeout(380)
    assert.equal((await call('read')).hudSequence,seq+1)
  }
  const checkSize=async rolled=>{
    await panel.waitForFunction(want=>document.querySelector('rn-window').hasAttribute('rolled')===want,rolled)
    const height=(await panel.locator('rn-window').boundingBox()).height
    assert(rolled?height<80:height>500)
    assert.equal(await panel.locator('#screen').isVisible(),!rolled)
    await opacity(rolled ? .35 : 1)
  }
  if(process.env.EDGETUBE_HUD_TEST==='1'){
    await tapShortcut()
    await checkSize(true)
    await tapShortcut()
    await checkSize(false)
    await pressed(false)
    assert.deepEqual(cursorKeys,[])
    console.log('PASS focused shortcut rolls and fades, then expands opaque')
  }
  await panel.click('#fade')
  await pressed(true)
  assert.equal(await panel.inputValue('#filter'),'Untouchedu')
  await panel.fill('#filter','')
  await opacity(1)
  await fadeShot('fade-focused')
  await focus(false)
  await opacity(.35)
  await fadeShot('fade-background')
  await gamepad(['lb','up'],['up'])
  await gamepad(chord,['rb'])
  await pressed(true)
  await gamepad(['lb','rb'])
  await gamepad(chord,['up'])
  await gamepad(chord,['up'])
  await pressed(false)
  await opacity(1)
  await gamepad([],[],false)
  await gamepad(chord,['up'])
  await pressed(true)
  await opacity(.35)
  await focus(true)
  await opacity(1)
  await overlay({event:'overlay',mode:'passive'})
  await verifyPin()
  await opacity(.35)
  if(process.env.EDGETUBE_HUD_TEST==='1'){
    const events=[]
    let deliver=true
    worker.on('message',m=>{
      if(m.t!=='service' || m.msg?.op!=='emit' || m.msg.name!=='hud-fade')return
      events.push(m.msg.data.sequence)
      worker.postMessage({t:'reply',rid:m.rid,result:true})
      if(deliver)void overlay({event:'service',provider:'edgetube',name:'hud-fade',data:m.msg.data})
    })
    const key=held=>worker.postMessage({t:'test-hud-chord',held})
    assert.equal((await call('read')).hudKeyReady,true)
    key(true)
    await checkSize(true)
    await panel.waitForTimeout(550)
    await pressed(true)
    await fadeShot('rolled')
    assert.deepEqual(events,[3])
    key(false)
    await panel.waitForTimeout(100)
    deliver=false
    key(true)
    await checkSize(false)
    await pressed(false)
    assert.deepEqual(events,[3,4])
    key(false)
    await verifyPin()
    await panel.waitForTimeout(80)
    await panel.evaluate(()=>document.querySelector('rn-window').toggleRollup())
    await tapShortcut()
    await checkSize(false)
    await focus(true)
    await panel.click('#fade')
    await focus(false)
    assert.deepEqual(hudReplies,Array.from({length:5},()=>['ok',true]))
    const modifiers=down=>worker.postMessage({t:'test-modifiers',down})
    for(const rolled of [true,false]){
      modifiers(true)
      const before=cursorKeys.length
      await tapShortcut()
      await checkSize(rolled)
      assert.equal(cursorKeys.length,before)
      modifiers(false)
      await panel.waitForTimeout(130)
      assert.equal(cursorKeys.length,before+1)
    }
    assert.deepEqual(cursorKeys,[1,2,1])
    console.log('PASS F10 and Esc deferred until modifier release')
    await setMode('passive') // player used Esc
    await setMode('interactive') // player used F10
    await tapShortcut()
    await checkSize(true)
    await tapShortcut()
    await checkSize(false)
    assert.deepEqual(cursorKeys,[1,2,1])
    await setMode('hidden')
    await tapShortcut()
    await checkSize(false)
    assert.deepEqual(cursorKeys,[1,2,1])
    await setMode('passive')
    await tapShortcut()
    await checkSize(true)
    acceptCursor=false
    await tapShortcut()
    await checkSize(false)
    await panel.waitForTimeout(1050)
    assert.deepEqual(cursorKeys,[1,2,1,1])
    acceptCursor=true
    await focus(true)
    await panel.click('#fade')
    await focus(false)
    console.log('PASS simulated cursor open, release, manual override, hidden overlay and no retry on timeout')
    console.log('PASS passive HUD shortcut, one press while held, release/repress and missed event fallback')
  }
  await panel.reload()
  await wait('link','READY')
  await pressed(true)
  await opacity(.35)
  await focus(true)
  await opacity(1)
  await panel.click('#fade')
  await pressed(false)
  await focus(false)
  await opacity(1)
  await focus(true)
  await panel.mouse.move(5,10)
  await verifyPin()
  console.log('PASS auto-pin once, no hide or unpin on fade, already pinned on reload')
  assert.deepEqual(errors,[])
  console.log('PASS keyboard chord, controller chord, held and incomplete inputs, HUD, refocus, preference reload and toggle')
  if(process.env.EDGETUBE_READY_ONLY){await shot('ready');return}
  await panel.fill('#filter','Apollo 16 lunar salute NASA')
  await panel.press('#filter','Enter')
  const result=panel.locator('#rows .entry').filter({hasText:"John Young's Lunar Salute on Apollo 16"}).filter({hasText:"NASA Video"}).first()
  await result.waitFor({timeout:25000})
  assert.equal(await panel.locator('audio,video,iframe').count(),0)
  const item=(await call('read')).data.results.find(r=>r.id==='g5aPoRtF2vw')
  assert.equal(await result.locator('button:first-child').getAttribute('title'),item.title+' / '+item.artist)
  await result.locator('button:first-child').click()
  await panel.waitForFunction(()=>document.querySelector('#mode').textContent==='NOW PLAYING',null,{timeout:40000})
  await panel.waitForFunction(()=>document.querySelector('#seek').valueAsNumber>1)
  assert.equal((await call('read')).data.volume,0)
  await panel.mouse.move(5,10)
  const repeat = async (button, active) => {
    await panel.click('#'+button)
    await panel.waitForFunction(want=>[...document.querySelectorAll('.repeat[aria-pressed=true]')].map(b=>b.id).join(',')===want,active)
  }
  assert.equal(await panel.locator('.repeat[aria-pressed=true]').count(),0)
  await repeat('repeatAll','repeatAll')
  await panel.mouse.move(5,10)
  await panel.waitForFunction(()=>!document.querySelector('#art').hidden)
  const pixels=()=>panel.evaluate(()=>document.querySelector('#art').getContext('2d').getImageData(0,0,320,180).data.some(n=>n!==0))
  assert(await pixels())
  assert.equal(await panel.locator('#disc').isVisible(),false)
  const beforeSave=(await call('read')).data
  await panel.click('#shortcuts')
  await keyLabel('#keys','J').click()
  await panel.click('#editPause')
  await keyLabel('#keys','K').click()
  await apply()
  await checkBindings([0x34a,0x34b])
  await panel.waitForTimeout(380)
  const updated=(await call('read')).data
  assert(updated.playing && updated.position>beforeSave.position)
  assert.equal(beforeSave.track,updated.track)
  assert.equal(beforeSave.artKey,updated.artKey)
  assert.deepEqual(beforeSave.queue,updated.queue)
  await panel.click('#shortcuts')
  await panel.click('#resetKeys')
  await apply()
  await checkBindings([0x3db,0x353])
  console.log('PASS both shortcuts updated and restored while playback continued')
  const beforeFade=(await call('read')).data
  await tapShortcut()
  await pressed(true)
  await focus(false)
  await opacity(.35)
  if(process.env.EDGETUBE_HUD_TEST==='1'){
    await checkSize(true)
    const seq=(await call('read')).hudSequence
    setKeys(2)
    await wait('mode','PAUSED')
    const paused=(await call('read')).data
    assert(!paused.playing && paused.audio)
    await panel.waitForTimeout(720)
    const held=(await call('read')).data
    assert(!held.playing && Math.abs(held.position-paused.position)<.1)
    await releaseKeys()
    setKeys(2)
    await wait('mode','NOW PLAYING')
    await releaseKeys()
    await panel.waitForTimeout(550)
    const resumed=await call('read')
    assert.equal(resumed.hudSequence,seq)
    assert.equal(resumed.data.track,paused.track)
    assert(resumed.data.playing && resumed.data.position>paused.position && resumed.data.position<paused.position+3)
    await checkSize(true)
    console.log('PASS rolled S pause at',paused.position,'held steady and resumed at',resumed.data.position)
    await tapShortcut()
    await checkSize(false)
  } else {
    await gamepad(chord,['up'])
  }
  await pressed(false)
  await opacity(1)
  const afterFade=(await call('read')).data
  assert(afterFade.playing && afterFade.position>beforeFade.position)
  assert.equal(afterFade.track,beforeFade.track)
  assert.equal(afterFade.artKey,beforeFade.artKey)
  assert.deepEqual(afterFade.queue,beforeFade.queue)
  assert.equal(afterFade.repeat,beforeFade.repeat)
  await focus(true)
  console.log('PASS fade toggles during playback preserve playback, artwork, queue and repeat')
  const key=(await call('read')).data.artKey
  assert(key>0)
  if(process.env.EDGETUBE_PREVIEW) console.log('PREVIEW '+(await panel.screenshot({type:'jpeg',quality:82})).toString('base64'))
  await repeat('repeatOne','repeatOne')
  await repeat('repeatOne','')
  await repeat('repeatAll','repeatAll')
  await repeat('repeatAll','')
  console.log('PASS two exclusive repeat buttons, active and off')

  await panel.click('#toggle')
  await wait('mode','PAUSED')
  await panel.locator('#seek').press('Home')
  await wait('elapsed','0:00')
  await panel.locator('#volume').press('ArrowRight')
  await wait('percent','1%')
  await panel.click('#mute')
  await wait('percent','0%')
  assert.equal((await call('read')).data.volume,0)
  await panel.locator('#rows button.extra:enabled').first().click()
  await panel.click('#queueTab')
  await wait('count','02')
  await panel.locator('#rows button.extra:enabled').first().click()
  await wait('count','01')
  await panel.click('#toggle')
  await wait('mode','NOW PLAYING')
  await panel.click('#stop')
  await wait('mode','STOPPED')
  await checkIdleShortcut()
  assert.equal(await panel.locator('#art').isVisible(),false)
  assert.equal(await pixels(),false)
  assert.equal(await call('thumbnail',key),null)
  assert.equal(await panel.locator('#disc').isVisible(),true)
  console.log('PASS active thumbnail displayed, pixels cleared on Stop, expired key rejected')
  let release
  hold=new Promise(r=>{release=r})
  await panel.click('#toggle')
  await panel.waitForFunction(()=>document.querySelector('#mode').textContent==='NOW PLAYING',null,{timeout:40000})
  for(let i=0;i<60 && !delayed;i++)await panel.waitForTimeout(100)
  assert(delayed)
  assert.notEqual((await call('read')).data.artKey,key)
  await panel.click('#stop')
  await wait('mode','STOPPED')
  release()
  await panel.waitForTimeout(450)
  assert.equal(await pixels(),false)
  assert.equal(await panel.locator('#art').isVisible(),false)
  console.log('PASS new play acquires a fresh key and ignores a late thumbnail after Stop')
  assert.deepEqual(errors,[])
  console.log('PASS REDnode EDGE panel + live YouTube search, audio-only playback via Chromium, pause, seek, volume, mute, queue add/remove, resume, stop')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await context?.close();await worker.terminate()})
