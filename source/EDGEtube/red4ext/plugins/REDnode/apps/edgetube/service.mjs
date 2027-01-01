import { service, pkg, game } from 'rednode'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { defaults, packed, problem, label } from './shortcuts.mjs'
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'

import { findVideos, openAudio, describe } from './stream.mjs'
const state = {
  query:'', results:[], queue:[], searchStatus:'', message:'', track:'', title:'', artist:'',
  repeat:'off', position:0, duration:0, playing:false, audio:false, volume:.40, loading:false, codec:'', artKey:0
}
let searchJob, streamJob, player, generation=0
function owner() {
  if(service.caller()?.id !== 'edgetube') throw Error('Private player controls')
}
// REDnode routes DOM keys only to a focused page. The native module exposes
// only the two configured actions, and only while Cyberpunk is the foreground game.
let hudKeyReady=false, hudSequence=0, pendingHud, confirmedHud=false
// Verify the UI applied a HUD action. Keep only the pending acknowledgement,
// never a history of keyboard input.
let lastPress=0
function requestRollup() {
  lastPress=performance.now()
  const sequence=++hudSequence
  clearTimeout(pendingHud)
  pendingHud=setTimeout(()=>{
    pendingHud=null
    console.log('HUD roll-up reached the service but the panel did not confirm it.')
  },2500)
  pendingHud.unref()
  service.emit('hud-fade',{sequence})
}
let shortcuts=defaults, sampleKeys
const settingsPath=pkg.dataDir && join(pkg.dataDir,'shortcuts.json')
if(settingsPath && existsSync(settingsPath)){
  try {
    const saved=JSON.parse(readFileSync(settingsPath,'utf8'))
    if(problem(saved))throw Error('Invalid shortcuts')
    shortcuts=saved
  } catch { console.log('Cannot read shortcuts.json. Using default HUD shortcuts.') }
}
export function saveShortcuts(pair) {
  owner()
  const error=problem(pair)
  if(error)return error
  const clean=({mods,key})=>({mods,key})
  const next={roll:clean(pair.roll),pause:clean(pair.pause)}
  try {
    writeFileSync(settingsPath+'.tmp',JSON.stringify(next,null,2)+'\n')
    renameSync(settingsPath+'.tmp',settingsPath)
  } catch { return 'Cannot save shortcuts. Check REDnode data folder access.' }
  shortcuts=next
  sampleKeys?.()
  return ''
}
// Only give up a cursor we requested ourselves. F10, Esc, a click away
// or a disconnect ends ownership. Never retry a toggle on a timeout.
let sendOverlayKey, cursorOwned=false, cursorPending
function observeMode({connected,overlay}) {
  if(!connected || overlay!=='interactive')cursorOwned=false
  if(!cursorPending)return
  if(connected && overlay===cursorPending.target){
    cursorOwned=overlay==='interactive'
    console.log(cursorOwned ? 'HUD cursor confirmed by REDnode.' : 'HUD cursor released to gameplay.')
  } else if(connected && overlay!=='hidden')return
  clearTimeout(cursorPending.timer)
  cursorPending=null
}
async function updateCursor({sequence,rolled,mode}) {
  if(typeof rolled!=='boolean' || !sendOverlayKey || cursorPending)return
  if(rolled ? !cursorOwned || mode!=='interactive' : mode!=='passive')return
  // Wait only if the key has NOT been sent. Recheck mode and the press
  // sequence every time so Esc, a new press or losing focus cancels it.
  const target=rolled ? 'passive' : 'interactive'
  for(;;){
    const state=await game.state()
    if(sequence!==hudSequence || !state.connected || state.pauseMenu ||
       state.overlay!==mode || (rolled && !cursorOwned) || cursorPending)return
    if(performance.now()-lastPress>1800){
      console.log('HUD cursor cancelled. Release the shortcut modifiers promptly.')
      return
    }
    const status=sendOverlayKey(rolled ? 2 : 1)
    if(status===1)break
    if(status!==2){
      console.log('HUD cursor request skipped. Check game focus.')
      return
    }
    await new Promise(resolve=>setTimeout(resolve,24))
  }
  const timer=setTimeout(()=>{
    cursorPending=null
    console.log('HUD cursor change unconfirmed. Use '+(rolled ? 'Esc' : 'F10')+'.')
  },900)
  timer.unref()
  cursorPending={target,timer}
}
function startHudKey() {
  try {
    const {hudKeys,overlayKey}=createRequire(import.meta.url)('./hud-key.node')
    sendOverlayKey=overlayKey
    game.onState(observeMode)
    let roll,pause,held
    sampleKeys=()=>{
      roll=packed(shortcuts.roll)
      pause=packed(shortcuts.pause)
      held=hudKeys(roll,pause)
    }
    sampleKeys()
    setInterval(()=>{
      const down=hudKeys(roll,pause)
      const pressed=down & ~held
      held=down
      if(!pressed || down===3)return
      if(pressed===1)requestRollup()
      if(pressed===2 && state.audio && player){
        player.paused=!player.paused
        service.emit('playback',{})
      }
    },8).unref()
    hudKeyReady=true
    console.log('HUD shortcuts ready: '+label(shortcuts.roll)+' (roll), '+label(shortcuts.pause)+' (pause)')
  } catch {
    console.log('HUD shortcut unavailable. Check hud-key.node in the EDGEtube folder.')
  }
}
let connected=false
export function read(sample) {
  owner()
  if(!connected){
    console.log('EDGEtube 1.0(a) | EDGE panel connected | REDnode Node.js '+process.versions.node+' | Chromium audio')
    connected=true
    startHudKey()
  }
  if(player && sample?.id===generation)observeAudio(sample)
  const output=player && {id:generation,url:player.url,seek:player.seek,position:state.position,
    paused:player.paused,volume:state.volume}
  return {hudKeyReady, hudSequence, shortcuts, data:state, output}
}
// Fetch only the active item's public JPEG. No file I/O, browser cache or URL from the page.
let artRequest, artSerial=0
function resetArt(active=false) {
  artRequest?.abort()
  artRequest=null
  state.artKey=active ? ++artSerial : 0
}
export async function thumbnail(key) {
  owner()
  if(!key || key!==state.artKey || !state.audio || !/^[a-zA-Z0-9_-]{11}$/.test(state.track))return null
  artRequest?.abort()
  const request=artRequest=new AbortController()
  const deadline=setTimeout(()=>request.abort(),5000)
  const id=state.track
  const limit=192*1024
  try {
    const response=await fetch('https://i.ytimg.com/vi/'+id+'/mqdefault.jpg',{
      signal:request.signal, cache:'no-store', redirect:'error', credentials:'omit'
    })
    if(!response.ok || response.headers.get('content-type')?.split(';')[0]!=='image/jpeg' ||
       Number(response.headers.get('content-length'))>limit){
      await response.body?.cancel()
      return null
    }
    const chunks=[]
    let bytes=0
    for await (const chunk of response.body) {
      bytes+=chunk.length
      if(bytes>limit)return null
      chunks.push(chunk)
    }
    if(artRequest!==request || !state.audio || state.artKey!==key || id!==state.track)return null
    const jpg=Buffer.concat(chunks,bytes)
    return jpg[0]===255 && jpg[1]===216 ? jpg.toString('base64') : null
  } catch { return null }
  finally {
    clearTimeout(deadline)
    if(artRequest===request)artRequest=null
  }
}
async function search(q) {
  searchJob?.abort()
  const job=searchJob=new AbortController()
  const timer=setTimeout(()=>job.abort(),25000)
  Object.assign(state,{query:q,results:[],searchStatus:'Searching YouTube...'})
  try {
    const rows=await findVideos(q,job.signal)
    if(job!==searchJob)return
    state.results=rows
    state.searchStatus=rows.length ? '' : 'No results. Try another search.'
  } catch {
    if(job===searchJob)state.searchStatus=job.signal.aborted ?
      'YouTube search timed out.' : 'YouTube search failed. Check the connection.'
  } finally {
    clearTimeout(timer)
    if(job===searchJob)searchJob=null
  }
}
function stop() {
  resetArt()
  generation++
  streamJob?.cancel()
  streamJob=null
  player=null
  Object.assign(state,{audio:false,playing:false,loading:false,position:0,codec:'',message:''})
}
function index() {return state.queue.findIndex(r=>r.id===state.track)}
function neighbor(step) {
  const i=index(), n=state.queue.length
  if(i<0) return step===1 ? state.queue[0] : undefined
  if(state.repeat==='all' && n>1) return state.queue[(i+step+n)%n]
  return state.queue[i+step]
}
function fail(message) {
  stop()
  state.message=message
  console.log('Player error:',message)
}
function play(item,resume=0,retries=0,paused=false) {
  if(!item) return false
  stop()
  const gen=generation
  if(!state.queue.some(r=>r.id===item.id)) state.queue.push({...item})
  for(const row of state.queue)row.current=row.id===item.id
  Object.assign(state,{track:item.id,title:item.title,artist:item.artist,duration:item.duration,position:resume,loading:true})
  const job=new AbortController()
  const timer=setTimeout(()=>{if(gen===generation)fail('YouTube audio lookup timed out.')},42000)
  streamJob={cancel(){clearTimeout(timer);job.abort()}}
  openAudio(item.id,job.signal).then(stream=>{
    clearTimeout(timer)
    if(gen!==generation)return
    player={url:stream.url,codec:stream.codec,paused,retries,seek:0}
    service.emit('playback',{})
  }).catch(error=>{
    if(gen===generation)fail(describe(error,'YouTube audio lookup failed. Check the connection.'))
  })
}

// Only accept telemetry from the current stream and seek. The worker owns
// queue order, recovery and pause intent, Chromium owns the playback clock.
function observeAudio(sample) {
  const current=state.queue[index()]
  if(sample.error==='blocked')return fail('Playback blocked. Click Play to retry.')
  if(sample.error==='source')return fail('Invalid local audio source.')
  if(!sample.error && sample.seek!==player.seek)return
  if(!Number.isFinite(sample.position) || sample.position<0)return
  const premature=sample.ended && sample.position+2.5<state.duration
  if(sample.error || premature){
    if(!current || player.retries>=2)return fail('Audio interrupted. Press Play to retry.')
    console.log('Retrying embedded audio at', Math.floor(state.position),'seconds')
    play(current,state.position,player.retries+1,player.paused)
    return
  }
  if(sample.ended){
    const loop=state.repeat==='one' || (state.repeat==='all' && state.queue.length===1)
    if(loop){
      player.seek++
      state.position=0
      resetArt(true)
      return
    }
    const next=neighbor(1)
    if(next)play(next)
    else stop()
    return
  }
  if(!sample.ready || (!player.paused && !sample.playing))return
  if(!state.audio){
    console.log('Chromium opened audio-only stream')
    resetArt(true)
  }
  if(Number.isFinite(sample.duration) && sample.duration>0)state.duration=sample.duration
  Object.assign(state,{audio:true,loading:false,playing:!!sample.playing,position:sample.position,codec:player.codec})
}
export function send(action,value) {
  owner()
  if(action==='hud-result'){
    if(!pendingHud || value?.sequence!==hudSequence)return false
    clearTimeout(pendingHud)
    pendingHud=null
    if(value.result==='hidden')console.log('HUD roll-up skipped: REDnode overlay is hidden.')
    else if(value.result!=='ok')console.log('HUD panel could not change roll-up state.')
    else if(!confirmedHud){
      confirmedHud=true
      console.log('HUD roll-up confirmed by the panel.')
    }
    if(value.result==='ok')updateCursor(value).catch(()=>console.log('HUD cursor state unavailable.'))
    return true
  }
  const result=state.results.find(row=>row.id===value)
  const queued=state.queue.find(row=>row.id===value)
  switch(action) {
    case 'repeat':
      if(!['all','one','off'].includes(value))return false
      state.repeat=value===state.repeat ? 'off' : value
      break
    case 'search':
      if(typeof value!=='string'||!value.trim()||value.length>120||value.includes('\0'))return false
      search(value.trim());break
    case 'song': if(!result)return false;play(result);break
    case 'add': if(!result||queued)return false;state.queue.push({...result});break
    case 'remove':
      if(!queued || queued.current)return false
      state.queue.splice(state.queue.indexOf(queued),1);break
    case 'jump': if(!queued)return false;play(queued);break
    case 'prev': case 'next': {
      const target=neighbor(action==='prev'?-1:1)
      if(!target)return false
      play(target);break
    }
    case 'stop': stop();break
    case 'play':
      if(state.audio && player)player.paused=false
      else if(state.queue.length)play(state.queue[Math.max(0,index())])
      else return false
      break
    case 'pause': if(!player)return false;player.paused=true;break
    case 'volume':
      if(!Number.isFinite(value)||value<0||value>1)return false
      state.volume=value
      break
    case 'seek':
      if(!state.audio||!Number.isFinite(value)||value<0||value>state.duration)return false
      player.seek++
      state.position=value
      break
    default:return false
  }
  return true
}
