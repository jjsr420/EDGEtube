import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'
import { Innertube, Log } from './youtube.mjs'

Log.setLevel(Log.Level.NONE)
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id)
const errors = {
  signin:'YouTube requires sign-in for this item.',
  denied:'YouTube refused the available audio streams (403).',
  rate:'YouTube rate limit (429). Try again later.',
  unavailable:'YouTube marked this item unavailable.',
  noaudio:'No playable audio-only stream.',
  network:'Could not reach the audio server.'
}
class PlaybackError extends Error {}
export function describe(error, fallback) {
  return error instanceof PlaybackError ? error.message : fallback
}

// One private session per operation. No disk cache, user cookies or remote player code.
function session(signal) {
  return Innertube.create({
    retrieve_player:false, enable_session_cache:false,
    fetch:(input,options)=>fetch(input,{...options,signal,cache:'no-store',credentials:'omit'})
  })
}
export async function findVideos(query, signal) {
  const yt=await session(signal)
  const search=await yt.search(query,{type:'video'})
  const rows=[]
  for(const entry of search.results) {
    if(!validId(entry.id) || entry.is_live || entry.is_upcoming || !entry.title)continue
    const duration=Number(entry.duration?.seconds)
    if(!Number.isFinite(duration) || duration<=0 || rows.some(row=>row.id===entry.id))continue
    rows.push({id:entry.id, title:String(entry.title).slice(0,200),
      artist:String(entry.author?.name || 'YouTube').slice(0,200),
      length:Math.floor(duration/60)+':'+String(duration%60).padStart(2,'0'), duration})
    if(rows.length===20)break
  }
  return rows
}
function mediaURL(value) {
  if(!URL.canParse(value))return false
  const u=new URL(value)
  return u.protocol==='https:' && u.hostname.endsWith('.googlevideo.com') &&
    !u.username && !u.password && !u.port
}
export function candidates(formats) {
  const first=[], rest=[], seen=new Set()
  const audio=formats.filter(f=>f.has_audio && !f.has_video && !f.drm_families?.length &&
    !f.drm_track_type && !f.cipher && !f.signature_cipher && mediaURL(f.url) &&
    /^audio\/(mp4|webm)(;|$)/i.test(f.mime_type) && !f.is_descriptive && !f.is_secondary)
  audio.sort((a,b)=>Number(!!b.is_original)-Number(!!a.is_original) || b.bitrate-a.bitrate)
  for(const f of audio) {
    const container=f.mime_type.split(';')[0]
    ;(seen.has(container)?rest:first).push(f)
    seen.add(container)
  }
  return first.concat(rest).slice(0,5)
}
async function range(url,start,end,signal) {
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(18000)])
  for(let redirects=0; redirects<=3 && mediaURL(url); redirects++) {
    const r=await fetch(url,{signal:timeout,cache:'no-store',redirect:'manual',credentials:'omit',
      headers:{Range:'bytes='+start+'-'+end,'Accept-Encoding':'identity'}})
    if(![301,302,303,307,308].includes(r.status))return r
    await r.body?.cancel()
    url=r.headers.get('location')
  }
  throw new PlaybackError(errors.network)
}
function inspect(r,start,end,total) {
  const mime=r.headers.get('content-type')?.split(';')[0].toLowerCase()
  const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('content-range'))
  if(!/^audio\/(mp4|webm)$/.test(mime) || r.status!==206 || !match)return
  const size=Number(match[3])
  if(!Number.isSafeInteger(size) || size<=start || (total && size!==total) ||
     Number(match[1])!==start || Number(match[2])!==Math.min(end,size-1))return
  return {mime,size}
}
const blockSize=1024*1024
// A successful opening request alone does not prove the file can play through.
// Check the next block before committing to a direct stream.
async function probe(f,signal) {
  let info
  for(const start of [0,blockSize]){
    if(info && info.size<=start)break
    const end=start+1023
    const response=await range(f.url,start,end,signal)
    try {
      if(response.status===429 || response.status===401 || response.status===403)
        return {status:response.status}
      const check=inspect(response,start,end,info?.size)
      if(!check || check.mime!==f.mime_type.split(';')[0])return {}
      const data=await response.arrayBuffer()
      if(data.byteLength!==Math.min(1024,check.size-start))return {}
      info=check
    } finally {
      if(!response.bodyUsed)await response.body?.cancel().catch(()=>{})
    }
  }
  return info
}
export async function select(formats,signal) {
  let rejected=0, reason='noaudio'
  for(const f of candidates(formats)) {
    signal.throwIfAborted()
    try {
      const info=await probe(f,signal)
      if(info.status===429){reason='rate';break}
      if(info.status===401){reason='signin';break}
      if(info.status===403)reason='denied'
      if(info.size)return {...info,url:f.url,format_id:f.itag,rejected}
    } catch {
      signal.throwIfAborted()
      if(reason==='noaudio')reason='network'
    }
    rejected++
  }
  throw new PlaybackError(errors[reason])
}

// Bind only to loopback. Keep the upstream URL inside the worker and stop reads
// immediately on a seek, track change or disconnect. Respect Chromium backpressure.
async function serve(req,res,track,path,authority,signal) {
  if(req.url!==path || req.headers.host!==authority || !['HEAD','GET'].includes(req.method))
    return res.writeHead(404).end()
  const requested=req.headers.range
  const match=/^bytes=(\d+)-(\d*)$/.exec(requested ?? 'bytes=0-')
  const start=Number(match?.[1]), end=Math.min(Number(match?.[2] || track.size-1),track.size-1)
  if(!match || !Number.isSafeInteger(start) || start>end)
    return res.writeHead(416,{'Content-Range':'bytes */'+track.size}).end()
  const headers={'Content-Type':track.mime,'Accept-Ranges':'bytes','Cache-Control':'no-store',
    'Content-Length':end-start+1}
  if(requested)headers['Content-Range']='bytes '+start+'-'+end+'/'+track.size
  res.writeHead(requested?206:200,headers)
  if(req.method==='HEAD')return res.end()
  const request=new AbortController()
  res.once('close',()=>request.abort())
  const active=AbortSignal.any([request.signal,signal])
  let pos=start
  while(pos<=end) {
    const last=Math.min(pos+blockSize-1,end)
    const r=await range(track.url,pos,last,active)
    if(inspect(r,pos,last,track.size)?.mime!==track.mime) {
      await r.body?.cancel()
      throw new PlaybackError(errors.network)
    }
    for await(const chunk of r.body) {
      if(pos+chunk.length>last+1)throw new PlaybackError(errors.network)
      if(!res.write(chunk))await once(res,'drain',{signal:active})
      pos+=chunk.length
    }
    if(pos!==last+1)throw new PlaybackError(errors.network)
  }
  res.end()
}
// Use the original audio rendition only. Never forward a master playlist,
// a remote URL, an encryption key or a video rendition to the local player.
export function renditions(text) {
  const rows=[]
  for(const line of text.split(/\r?\n/)) {
    if(!line.startsWith('#EXT-X-MEDIA:') || !/(?:[:,])TYPE=AUDIO(?:,|$)/.test(line))continue
    const url=line.match(/[,:]URI="([^"]+)"/)?.[1]
    const group=line.match(/[,:]GROUP-ID="(23[34])"/)?.[1]
    if(!mediaURL(url) || !group || /dubbed|descriptive/i.test(line))continue
    const original=/original/i.test(line)
    if(!original && !line.includes('DEFAULT=YES'))continue
    rows.push({url,group,original})
  }
  return rows.sort((a,b)=>Number(b.original)-Number(a.original) || b.group-a.group)
}
export function audioList(text) {
  if(!text.startsWith('#EXTM3U') || !text.includes('#EXT-X-ENDLIST') ||
    /#EXT-X-(?:KEY|SESSION-KEY|MAP|BYTERANGE|STREAM-INF|DISCONTINUITY)/.test(text))
    throw new PlaybackError(errors.noaudio)
  const parts=[]
  let duration
  for(const line of text.split(/\r?\n/)) {
    if(line.startsWith('#EXTINF:'))duration=Number(line.slice(8).split(',')[0])
    if(!line || line.startsWith('#'))continue
    if(!mediaURL(line) || !(duration>0 && duration<=60))throw new PlaybackError(errors.noaudio)
    parts.push({url:line,duration})
    duration=undefined
  }
  if(!parts.length)throw new PlaybackError(errors.noaudio)
  return parts
}
function packedAudio(bytes) {
  let p=0
  if(bytes.toString('ascii',0,3)==='ID3'){
    if(bytes.length<10)return false
    p=10+bytes.subarray(6,10).reduce((n,b)=>n*128+(b&127),0)
  }
  // Packed AAC segments must contain complete ADTS frames.
  let count=0
  while(p+7<=bytes.length && bytes[p]===255 && (bytes[p+1]&246)===240){
    const length=((bytes[p+3]&3)<<11)+(bytes[p+4]<<3)+(bytes[p+5]>>5)
    if(length<7)return false
    p+=length
    count++
  }
  return count>0 && p===bytes.length
}
async function resource(url,signal,segment=false) {
  const max=segment ? 1024*1024 : 8*1024*1024
  for(let attempt=0;attempt<3;attempt++){
    signal.throwIfAborted()
    try{
      let link=url
      for(let hop=0;hop<=3 && mediaURL(link);hop++){
        const r=await fetch(link,{cache:'no-store',redirect:'manual',credentials:'omit',
          signal:AbortSignal.any([signal,AbortSignal.timeout(6500)])})
        if([301,302,303,307,308].includes(r.status)){
          await r.body?.cancel()
          link=r.headers.get('location')
          continue
        }
        if(!r.ok || Number(r.headers.get('content-length'))>max){
          await r.body?.cancel()
          if(r.status>=500 || r.status===408)throw Error()
          throw new PlaybackError(errors[({401:'signin',403:'denied',429:'rate'})[r.status] || 'noaudio'])
        }
        const buffers=[]
        let size=0
        for await(const chunk of r.body){
          size+=chunk.length
          if(size>max)throw new PlaybackError(errors.noaudio)
          buffers.push(chunk)
        }
        const data=Buffer.concat(buffers,size)
        if(segment && !packedAudio(data))throw Error()
        return data
      }
      throw new PlaybackError(errors.noaudio)
    }catch(error){
      signal.throwIfAborted()
      if(error instanceof PlaybackError)throw error
      if(attempt===2)throw new PlaybackError(errors.network)
      await delay(200*(attempt+1),undefined,{signal})
    }
  }
}
async function segmentedAudio(link,signal) {
  const tracks=renditions((await resource(link,signal)).toString('utf8'))
  for(const track of tracks.slice(0,2)){
    try{
      const parts=audioList((await resource(track.url,signal)).toString('utf8'))
      const first=await resource(parts[0].url,signal,true)
      const lines=['#EXTM3U','#EXT-X-VERSION:3','#EXT-X-PLAYLIST-TYPE:VOD',
        '#EXT-X-TARGETDURATION:'+parts.reduce((n,p)=>Math.max(n,Math.ceil(p.duration)),1)]
      parts.forEach((p,i)=>lines.push('#EXTINF:'+p.duration+',',i+'.aac'))
      lines.push('#EXT-X-ENDLIST','')
      const manifest=Buffer.from(lines.join('\n'))
      console.log('Audio playlist ready',parts.length,'segments')
      return {format_id:track.group,manifest,parts,first}
    }catch(e){
      signal.throwIfAborted()
      if(e.message===errors.rate || e.message===errors.signin)throw e
      if(track===tracks[1] || tracks.length===1)throw e
    }
  }
}
async function servePlaylist(req,res,track,path,authority,signal) {
  if(!req.url.startsWith(path+'/') || req.headers.host!==authority || !['HEAD','GET'].includes(req.method))
    return res.writeHead(404).end()
  const name=req.url.slice(path.length+1)
  const index=Number(/^(\d+)\.aac$/.exec(name)?.[1])
  const list=name==='index.m3u8'
  if(!list && !track.parts[index])return res.writeHead(404).end()
  const request=new AbortController()
  res.once('close',()=>request.abort())
  const active=AbortSignal.any([request.signal,signal])
  const bytes=list?track.manifest:index===0?track.first:await resource(track.parts[index].url,active,true)
  res.writeHead(200,{'Content-Type':list?'application/vnd.apple.mpegurl':'audio/aac',
    'Content-Length':bytes.length,'Cache-Control':'no-store'})
  res.end(req.method==='HEAD'?undefined:bytes)
}


export async function relay(track,signal) {
  signal.throwIfAborted()
  const path='/'+randomBytes(24).toString('hex')
  let authority
  const server=createServer((req,res)=>{
    res.on('error',()=>res.destroy())
    const handler=track.parts?servePlaylist:serve
    handler(req,res,track,path,authority,signal).catch(error=>{
      if(!res.destroyed && !signal.aborted) {
        console.log('Audio read interrupted',describe(error,'Connection interrupted.'))
        if(!res.headersSent)return res.writeHead(502).end()
      }
      res.destroy()
    })
  })
  server.listen({host:'127.0.0.1',port:0,signal})
  signal.addEventListener('abort',()=>server.closeAllConnections(),{once:true})
  await once(server,'listening',{signal})
  authority='127.0.0.1:'+server.address().port
  return {url:'http://'+authority+path+(track.parts?'/index.m3u8':''),format_id:track.format_id,
    codec:track.mime==='audio/webm'?'opus':'aac'}
}
export async function openAudio(id,signal) {
  if(!validId(id))throw new PlaybackError(errors.unavailable)
  const yt=await session(signal)
  const info=await yt.getBasicInfo(id,{client:'VISIONOS'})
  const status=info.playability_status?.status
  if(status==='LOGIN_REQUIRED')throw new PlaybackError(errors.signin)
  if(status!=='OK')throw new PlaybackError(errors.unavailable)
  if(info.streaming_data?.hls_manifest_url) {
    const audio=await segmentedAudio(info.streaming_data.hls_manifest_url,signal)
    if(audio)return relay(audio,signal)
  }
  const track=await select(info.streaming_data?.adaptive_formats ?? [],signal)
  console.log('Audio probe succeeded. Unusable candidates:',track.rejected)
  return relay(track,signal)
}
