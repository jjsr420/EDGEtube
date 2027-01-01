import { createOutput } from './audio.mjs'
import { service, input } from 'rednode'
import { defaults, modifiers, rows as keyRows, label, problem } from './shortcuts.mjs'

const $ = id => document.getElementById(id)
// Only the panel changes opacity. No playback command or REDnode binding is involved.
const frame = document.querySelector('rn-window')
const fade = $('fade')
const fadeKey = 'edgetube.autoFade'
let autoFade = false, focused = document.hasFocus(), padHeld = false
let focusKnown = false, overlayMode, hudSequence, unsubscribeHud
try { autoFade = localStorage.getItem(fadeKey) === 'on' } catch { /* session only */ }
function paintFade() {
  frame.classList.toggle('fade-idle', autoFade && (frame.hasAttribute('rolled') || !focused))
  fade.setAttribute('aria-pressed', String(autoFade))
}
function setFade(enabled) {
  autoFade = enabled
  paintFade()
  try { localStorage.setItem(fadeKey, autoFade ? 'on' : 'off') } catch { /* session only */ }
}
function toggleFade() { setFade(!autoFade) }

// The title-bar arrow and double-click can change this independently. Read
// REDnode's actual roll state on every press rather than tracking a second flag.
function toggleCompact() {
  frame.toggleRollup()
  setFade(frame.hasAttribute('rolled'))
}
frame.addEventListener('rollup', paintFade)
// The service pushes presses immediately. The ordinary read also carries the
// sequence so a missed delivery catches up without applying a press twice.
function acceptHudPress(sequence) {
  if (!Number.isSafeInteger(sequence) || sequence <= 0 || sequence <= hudSequence) return
  const previous = hudSequence ?? 0
  hudSequence = sequence
  let result = 'ok'
  if (overlayMode === 'hidden') result = 'hidden'
  else if ((sequence-previous)%2) {
    const before = frame.hasAttribute('rolled')
    try {
      toggleCompact()
      if (before === frame.hasAttribute('rolled')) result = 'unchanged'
    } catch { result = 'failed' }
  }
  remote?.send('hud-result',{sequence,result,rolled:frame.hasAttribute('rolled'),mode:(sequence-previous)%2 ? overlayMode : undefined}).catch(() => {})
}
function focusPanel(active) {
  focusKnown = true
  focused = active
  paintFade()
}
paintFade()
fade.addEventListener('click', toggleFade)
window.rednode.on(m => {
  if (m.event === 'focus') {
    if (m.focused) overlayMode = 'interactive'
    focusPanel(m.focused)
  }
  if (m.event === 'overlay') overlayMode = m.mode
  if (m.event === 'overlay' && m.mode !== 'interactive') focusPanel(false)
})
// A pinned window may have opened in HUD mode before the first focus event.
window.rednode.state().then(s => {
  overlayMode ??= s?.mode
  if (!focusKnown && s?.mode && s.mode !== 'interactive' && !s.windowed) focusPanel(false)
}).catch(() => {})
window.addEventListener('blur', () => focusPanel(false))
window.addEventListener('focus', () => { if (!overlayMode || overlayMode === 'interactive') focusPanel(true) })
window.addEventListener('pointerdown', () => focusPanel(true), true)
// The worker checks the configured physical modifiers, even when the panel has
// focus. Do not toggle a second time from REDnode's generic Ctrl/Shift events.
// REDnode relays controller changes even while a pinned window is unfocused.
input.onGamepad(pad => {
  const up = pad.connected && pad.buttons.includes('up')
  if (up && !padHeld && pad.pressed.includes('up') && pad.buttons.includes('lb') && pad.buttons.includes('rb')) toggleFade()
  padHeld = up
})

const show = (id, value) => {
  if ($(id).textContent !== value) $(id).textContent = value
}
const clock = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
let remote, data, rowKey, lastTrack, previousVolume = .55, warning = '', warningUntil = 0
const held = new Set()
for (let i = 0; i < 54; i++) {
  const bar = document.createElement('i')
  bar.style.setProperty('--level', 15 + (i * 71 + i*i*3) % 86 + '%')
  bar.style.setProperty('--speed', 320 + i * 139 % 620 + 'ms')
  $('meter').append(bar)
}

function report(message) {
  warning = message
  warningUntil = Date.now() + 2200
  show('message', message)
  $('message').hidden = false
}
async function send(action, value) {
  try {
    if (!await remote.send(action, value)) report('Control busy. Try again.')
    else refresh()
  } catch { report('Connection interrupted.') }
}
// Pin only this window, once on open. Keep it interactive in the overlay and
// let the user unpin it for this session. Auto Fade never changes the pin.
async function pinPlayer() {
  try {
    const info = await window.rednode.windowInfo()
    if (info.canPin && !info.onHud) await window.rednode.windowAction('pin-hud', true)
  } catch {
    report('Use the title-bar pin to keep EDGEtube on the HUD.')
  }
}
pinPlayer()

let browse = true, terms = '', filterText = '', pending = '', started = 0
function toggleTab(search) {
  if (browse) terms = $('filter').value
  else filterText = $('filter').value
  browse = search
  $('searchTab').setAttribute('aria-pressed', String(browse))
  $('queueTab').setAttribute('aria-pressed', String(!browse))
  $('filter').placeholder = browse ? 'Search YouTube' : 'Filter queue'
  $('filter').setAttribute('aria-label',browse ? 'Search YouTube' : 'Filter queue')
  $('filter').value = browse ? terms : filterText
  $('go').hidden = !browse
  $('rows').scrollTop = 0
  if (data) rows()
}
$('searchTab').onclick = () => toggleTab(true)
$('queueTab').onclick = () => toggleTab(false)
$('searchForm').onsubmit = e => {
  e.preventDefault()
  const q = $('filter').value.trim()
  if (!browse || !q) return
  pending = q
  started = Date.now()
  $('rows').scrollTop = 0
  send('search', q)
  rows()
}
function rows() {
  const filter = browse ? '' : $('filter').value.trim().toLowerCase()
  if (data.query === pending || Date.now() - started > 5000) pending = ''
  const listData = browse ? (pending ? [] : data.results) : data.queue
  const key = JSON.stringify([data.track, data.audio, data.queue.map(r=>r.id), browse, data.searchStatus, pending, listData, filter])
  if (rowKey === key) return
  rowKey = key
  const box = $('rows')
  const oldScroll = box.scrollTop
  const list = document.createDocumentFragment()
  let selected, count = 0
  listData.forEach((item, index) => {
    if (!((item.title + ' ' + item.artist).toLowerCase().includes(filter))) return
    count++
    const button = document.createElement('button')
    button.title = item.title + ' / ' + item.artist
    const current = item.id === data.track
    if (current) { button.className = 'current'; selected = button }
    for (const [name, value] of Object.entries({
      index: current ? '▶' : String(index + 1).padStart(2, '0'),
      track: item.title, by: item.artist.split(' • ')[0], length: item.length
    })) {
      const span = document.createElement('span')
      span.className = name
      span.textContent = value
      button.append(span)
    }
    button.onclick = () => send(current ? (data.playing ? 'pause' : 'play') : browse ? 'song' : 'jump', item.id)
    const row = document.createElement('div')
    row.className = 'entry'
    const extra = document.createElement('button')
    extra.className = 'extra'
    const inQueue = data.queue.some(r=>r.id===item.id)
    extra.disabled = browse ? inQueue : current
    extra.title = browse ? (inQueue ? 'Queued' : 'Add to queue') : 'Remove from queue'
    extra.setAttribute('aria-label',extra.title+' '+item.title)
    extra.textContent = browse ? (inQueue ? '✓' : '+') : current ? '' : '×'
    extra.onclick = () => send(browse ? 'add' : 'remove',item.id)
    row.append(button, extra)
    list.append(row)
  })
  box.replaceChildren(list)
  if (!count) box.textContent = browse ? (pending ? 'Searching YouTube…' : data.searchStatus || 'Search YouTube by song or artist, then select a track.') : filter ? 'No matching tracks.' : 'Use + beside a search result to add it to the queue.'
  show('count', String(count).padStart(2, '0'))
  box.scrollTop = lastTrack === data.track ? oldScroll : 0
  if (!browse && selected && lastTrack !== data.track) selected.scrollIntoView({ block: 'start' })
  lastTrack = data.track
}

function paint(slider) {
  slider.style.setProperty('--p', slider.valueAsNumber * 100 / Number(slider.max) + '%')
  if (slider.id === 'seek') show('elapsed', clock(slider.valueAsNumber))
  else show('percent', slider.value + '%')
}
// The canvas is the only retained copy. Resetting its width discards all pixels.
let artKey=0, artRevision=0
async function updateArt(key) {
  if(key===artKey)return
  const revision=++artRevision
  artKey=key
  const canvas=$('art')
  canvas.hidden=true
  canvas.width=320
  if(!key)return
  let bitmap
  try {
    const jpg=await remote.thumbnail(key)
    if(!jpg || revision!==artRevision)return
    const bytes=Uint8Array.from(atob(jpg),c=>c.charCodeAt(0))
    bitmap=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}))
    if(revision!==artRevision || bitmap.width<1 || bitmap.height<1)return
    const scale=Math.min(canvas.width/bitmap.width,canvas.height/bitmap.height)
    const w=bitmap.width*scale, h=bitmap.height*scale
    canvas.getContext('2d').drawImage(bitmap,(canvas.width-w)/2,(canvas.height-h)/2,w,h)
    canvas.hidden=false
  } catch { /* Leave the record visible on artwork errors. */ }
  finally { bitmap?.close() }
}
window.addEventListener('pagehide',()=>updateArt(0))
function render(state) {
  data = state.data
  updateArt(data?.artKey || 0)
  const linked = !!data
  document.body.classList.toggle('linked', linked)
  document.body.classList.toggle('playing', !!data?.playing)
  show('link', !linked ? 'OFFLINE' : data.loading ? 'LOADING' : data.codec ? data.codec.toUpperCase() : 'READY')
  show('mode', !linked ? 'OFFLINE' : data.loading ? 'CONNECTING' : data.playing ? 'NOW PLAYING' : data.audio ? 'PAUSED' : data.track ? 'STOPPED' : 'AUDIO ONLY')
  show('title', data?.title || 'EDGEtube')
  show('artist', data?.artist || 'Search by song, artist or channel')
  $('title').classList.toggle('long', $('title').textContent.length > 24)
  $('title').title = $('title').textContent
  $('artist').title = $('artist').textContent
  const msg = state.fault || data?.message || (Date.now()<warningUntil ? warning : '')
  $('message').hidden = !msg
  show('message',msg)
  $('go').disabled = !linked
  for (const mode of ['all','one']) {
    const button = $(mode === 'one' ? 'repeatOne' : 'repeatAll')
    button.disabled = !linked
    button.setAttribute('aria-pressed', String(data?.repeat === mode))
  }
  if (!linked) {
    for (const id of ['toggle','prev','next','stop','mute','seek','volume']) $(id).disabled = true
    $('rows').replaceChildren()
    rowKey = null
    return
  }
  const idx = data.queue.findIndex(r=>r.id===data.track)
  $('toggle').disabled = data.loading || !data.queue.length
  const wrap = data.repeat === 'all' && idx >= 0 && data.queue.length > 1
  $('prev').disabled = !wrap && idx < 1
  $('next').disabled = !wrap && idx + 1 >= data.queue.length
  $('stop').disabled = !data.loading && !data.audio
  $('seek').disabled = !data.audio || !data.duration
  $('mute').disabled = $('volume').disabled = false
  $('toggle').setAttribute('aria-label', data.playing ? 'Pause' : 'Play')
  $('playIcon').setAttribute('d', data.playing ? 'M5 3h5v18H5zm9 0h5v18h-5z' : 'M6 3v18l15-9z')
  $('mute').setAttribute('aria-label', data.volume > 0 ? 'Mute' : 'Unmute')
  $('waves').setAttribute('d', data.volume > 0 ? 'M15 8q4 4 0 8m3-11q7 7 0 14' : 'M15 9l6 6m0-6-6 6')
  show('length', clock(data.duration))
  if (!held.has('seek')) {
    $('seek').max = data.duration || 1
    $('seek').value = data.position
    paint($('seek'))
  }
  if (!held.has('volume')) {
    $('volume').value = Math.round(data.volume * 100)
    paint($('volume'))
  }
  rows()
}
for (const id of ['seek','volume']) {
  const s = $(id)
  s.onpointerdown = () => held.add(id)
  s.onlostpointercapture = s.onpointercancel = s.onblur = () => held.delete(id)
  s.oninput = () => paint(s)
  s.onchange = () => {
    held.delete(id)
    send(id, s.valueAsNumber / (id === 'volume' ? 100 : 1))
  }
}
$('filter').oninput = () => { if (!browse) { $('rows').scrollTop = 0; rows() } }
$('mute').onclick = () => {
  const current = $('volume').valueAsNumber / 100
  if (current > 0) previousVolume = current
  const next = current > 0 ? 0 : previousVolume
  $('volume').value = Math.round(next * 100)
  paint($('volume'))
  send('volume', next)
}
$('toggle').onclick = () => send(data.playing ? 'pause' : 'play')
$('prev').onclick = () => send('prev')
$('next').onclick = () => send('next')
$('repeatAll').onclick = () => send('repeat','all')
$('repeatOne').onclick = () => send('repeat','one')
$('stop').onclick = () => send('stop')
// Pick keys on screen, including left/right modifiers that REDnode's
// browser events cannot reliably distinguish. Only Apply changes the worker.
let savedKeys, draft, editing, saving=false
const editor=$('editor')
const shortcutButton=$('shortcuts')
const actions={roll:$('editRoll'),pause:$('editPause')}
function syncKeys(pair){
  savedKeys=pair
  shortcutButton.disabled=false
  fade.title='Auto Fade: LB + RB + D-pad Up | Roll up or expand: '+label(pair.roll)
  $('toggle').title='Pause or resume: '+label(pair.pause)
}
function drawKeys(){
  const selected=draft[editing]
  for(const [name,button] of Object.entries(actions)){
    button.setAttribute('aria-pressed',String(name===editing))
    const caption=label(draft[name])
    button.querySelector('span').textContent=caption.length>24 ? caption.replaceAll(' + ','+') : caption
  }
  for(const [i,button] of [...$('mods').children].entries())
    button.setAttribute('aria-pressed',String(!!(selected.mods & (1<<i))))
  for(const button of $('keys').querySelectorAll('button'))
    button.setAttribute('aria-pressed',String(button.textContent===selected.key))
  const error=problem(draft)
  $('saveKeys').disabled=!!error || saving
  $('keyHint').classList.toggle('invalid',!!error)
  show('keyHint',error || 'Select an action, then choose modifiers and a key.')
}
function closeKeys(){
  editor.hidden=true
  shortcutButton.setAttribute('aria-expanded','false')
}
shortcutButton.onclick=()=>{
  if(!editor.hidden)return closeKeys()
  editing='roll'
  draft=structuredClone(savedKeys)
  editor.hidden=false
  shortcutButton.setAttribute('aria-expanded','true')
  drawKeys()
}
for(const [name,button] of Object.entries(actions)){
  button.onclick=()=>{editing=name;drawKeys()}
}
function keyButton(parent,text,choose){
  const button=document.createElement('button')
  button.textContent=text
  button.disabled=text==='F10'
  button.onclick=()=>{choose(draft[editing]);drawKeys()}
  parent.append(button)
}
modifiers.forEach((name,i)=>keyButton($('mods'),name,item=>{
  item.mods &= ~(1<<((i+3)%6))
  item.mods ^= 1<<i
}))
for(const keys of keyRows){
  const row=document.createElement('div')
  for(const key of keys)keyButton(row,key,item=>{item.key=key})
  $('keys').append(row)
}
$('resetKeys').onclick=()=>{draft=structuredClone(defaults);drawKeys()}
$('cancelKeys').onclick=closeKeys
$('saveKeys').onclick=async()=>{
  if(saving || problem(draft))return
  saving=true
  editor.inert=true
  shortcutButton.disabled=true
  try {
    const error=await remote.saveShortcuts(draft)
    if(error)throw Error(error)
    syncKeys(draft)
    closeKeys()
  } catch(err){
    $('keyHint').classList.add('invalid')
    show('keyHint',remote ? err.message : 'Waiting for REDnode. Try Apply again.')
  } finally {
    saving=false
    editor.inert=false
    shortcutButton.disabled=false
  }
}
const output = createOutput(refresh)
let timer, polling=false, again=false, unsubscribePlayback
function refresh() {
  if (polling) { again=true; return }
  clearTimeout(timer)
  timer=setTimeout(poll,0)
}
async function poll() {
  polling=true
  try {
    const initial=!remote
    if (initial) remote=await service.connect('edgetube')
    const current=await remote.read(output.sample() ?? null)
    if (initial) {
      hudSequence = current.hudSequence
      syncKeys(current.shortcuts)
      unsubscribeHud = remote.$on('hud-fade', event => acceptHudPress(event.sequence))
      unsubscribePlayback = remote.$on('playback',refresh)
      if (current.hudKeyReady === false) report('HUD shortcut unavailable. Check hud-key.node.')
    } else acceptHudPress(current.hudSequence)
    output.sync(current.output)
    render(current)
  } catch (err) {
    output.close()
    unsubscribeHud?.()
    unsubscribePlayback?.()
    unsubscribeHud = unsubscribePlayback = null
    remote = null
    render({ fault: 'Local service unavailable. Retrying\u2026' })
    console.warn('EDGEtube', err.message)
  }
  polling=false
  timer=setTimeout(poll, remote ? (again ? 0 : 350) : 2200)
  again=false
}
poll()
