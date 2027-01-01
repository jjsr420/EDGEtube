import assert from 'node:assert/strict'
import {candidates,select,relay,renditions,audioList} from '../../source/EDGEtube/red4ext/plugins/REDnode/apps/edgetube/stream.mjs'

const host='https://media.googlevideo.com/'
const master=['#EXTM3U',
  '#EXT-X-MEDIA:URI="'+host+'other",TYPE=AUDIO,GROUP-ID="234",NAME="dubbed-auto",DEFAULT=YES',
  '#EXT-X-MEDIA:URI="'+host+'original",TYPE=AUDIO,GROUP-ID="234",NAME="English - original",DEFAULT=NO',
  '#EXT-X-MEDIA:URI="'+host+'picture",TYPE=VIDEO,GROUP-ID="234",DEFAULT=YES',
  '#EXT-X-MEDIA:URI="https://example.invalid/",TYPE=AUDIO,GROUP-ID="234",DEFAULT=YES']
assert.deepEqual(renditions(master.join('\n')).map(x=>x.url),[host+'original'])
const list=['#EXTM3U','#EXTINF:5.5,',host+'audio','#EXT-X-ENDLIST'].join('\n')
assert.equal(audioList(list)[0].duration,5.5)
for(const invalid of [list.replace(host,'http://localhost/'),list.replace('ENDLIST','KEY'),
    list.replace('#EXTINF','#EXT-X-KEY:METHOD=AES-128\n#EXTINF')]){
  assert.throws(()=>audioList(invalid))
}
console.log('PASS original audio selection, video exclusion, invalid and encrypted playlist rejection')
const fetchLocal=globalThis.fetch
const format=(itag,attrs={})=>({itag,has_audio:true,has_video:false,
  mime_type:'audio/webm',bitrate:itag,url:'https://media.googlevideo.com/'+itag,...attrs})
const formats=[format(140,{mime_type:'audio/mp4'}), format(250), format(251),
  format(300,{has_video:true}), format(301,{drm_families:['test']}),
  format(302,{url:'https://example.invalid/'}), format(303,{cipher:'test'}),
  format(304,{url:'http://media.googlevideo.com/'}),format(305,{mime_type:'video/mp4'})]
assert.deepEqual(candidates(formats).map(f=>f.itag),[251,140,250])
const controller=new AbortController()
const {signal}=controller
const data=Buffer.alloc(1200000,7)
data[1100000]=12
const calls=[]
function stub(replies) {
  calls.length=0
  globalThis.fetch=async (url,{headers})=>{
    const [code,mime]=replies.shift() ?? [206,'audio/mp4']
    calls.push(Number(url.split('/').pop()))
    const [first,last]=headers.Range.slice(6).split('-').map(Number)
    assert(last-first<1024*1024)
    return new Response(data.subarray(first,last+1),{status:code,headers:{
      'Content-Type':mime,'Content-Range':'bytes '+first+'-'+last+'/'+data.length
    }})
  }
}
try {
  for(const [code,mime,message,count] of [[403,'text/html',/403/,3],[429,'text/html',/429/,1],
    [401,'text/html',/sign-in/,1],[206,'video/mp4',/audio-only/,3]]) {
    stub(Array(3).fill([code,mime]))
    await assert.rejects(select(formats,signal),message)
    assert.equal(calls.length,count)
  }
  stub([[403,'text/html']])
  const track=await select(formats,signal)
  assert.equal(track.format_id,140)
  assert.equal(track.rejected,1)
  assert.deepEqual(calls,[251,140,140])
  stub([[206,'audio/webm'],[403,'text/html']])
  const afterCutoff=await select(formats,signal)
  assert.equal(afterCutoff.format_id,140)
  assert.deepEqual(calls,[251,251,140,140])
  console.log('PASS first block works but second is refused')
  console.log('PASS audio-only selection, 403 fallback, sign-in, rate limit, host and DRM filters')
  const {url}=await relay(track,signal)
  assert.equal((await fetchLocal(url+'bad')).status,404)
  assert.equal((await fetchLocal(url,{method:'HEAD'})).headers.get('content-length'),String(data.length))
  const request=Range=>fetchLocal(url,{headers:{Range}})
  assert.equal((await request('bytes=10-5')).status,416)
  assert.equal((await request('bytes=1200000-')).status,416)
  const r=await request('bytes=1100000-1100002')
  assert.equal(r.status,206)
  assert.equal(r.headers.get('content-range'),'bytes 1100000-1100002/1200000')
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],[12,7,7])
  assert.deepEqual(Buffer.from(await (await fetchLocal(url)).arrayBuffer()),data)
  controller.abort()
  await assert.rejects(fetchLocal(url))
  console.log('PASS private path, seek bounds, multi-chunk streaming, shutdown')
} finally {
  controller.abort()
  globalThis.fetch=fetchLocal
}
