const {worker,call,ready}=require('./runtime.cjs')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function run(){
 await ready
 await call('send','volume',0)
 await call('send','search','Inaugural Address of John F. Kennedy USG 17 MI')
 for(let i=0;i<100;i++){
 const {data:d}=await call('read')
 if(d.results.some(r=>r.id==='d6sGMV60Xc4'))break
 if(i===99)throw Error('search '+d.searchStatus)
 await wait(250)
 }
 if(!await call('send','song','d6sGMV60Xc4'))throw Error('song')
 let pos=0, last=0
 for(let i=0;i<215;i++){
 await wait(1000)
 const {data:d}=await call('read')
 if(d.message || (!d.audio&&!d.loading))throw Error('stopped after '+pos+' '+d.message)
 if(d.position>last+3)throw Error('unexpected jump in playback position')
 last=pos=d.position
 if(i%10===0)console.log('played',pos,'of',d.duration,d.codec)
 if(pos>185){console.log('PASS continuous audio beyond the first two block boundaries');return}
 }
 throw Error('stalled '+pos)
}
module.exports={run}
