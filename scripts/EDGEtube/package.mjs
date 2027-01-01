import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {zipSync,unzipSync} from 'fflate'

const project=resolve(import.meta.dirname,'../..')
const root=join(project,'source/EDGEtube')
const app='red4ext/plugins/REDnode/apps/edgetube/'
const names=['rednode-app.json','app.js','shortcuts.mjs','index.html','style.css','service.mjs',
  'stream.mjs','youtube.mjs','audio.mjs','hud-key.node'].map(name=>app+name)
names.push('EDGEtube/README.md','EDGEtube/THIRD-PARTY.txt')
const files=Object.fromEntries(names.map(n=>[n,readFileSync(join(root,n))]))
assert.equal(files[app+'hud-key.node'].toString('ascii',0,2),'MZ')
const manifest=JSON.parse(files[app+'rednode-app.json'])
const {version}=manifest
assert.equal(manifest.id,'edgetube')
assert.equal(manifest.name,'EDGEtube')
assert.match(version,/^\d+\.\d+(?:\.\d+|\([a-z]\))$/)
for(const file of ['EDGEtube/README.md',app+'service.mjs'])assert(files[file].includes(version))
for(const file of [app+'service.mjs',app+'stream.mjs']){
  assert.doesNotMatch(files[file].toString(),/mpv|node:child_process|python|node\.exe|yt[_-]dlp|Setup\.(cmd|ps1)/i)
}
const out=join(project,'build')
mkdirSync(out,{recursive:true})
const name='EDGEtube-'+version+'.zip'
const zip=zipSync(files,{level:9,mtime:new Date(2020,0,1)})
const contents=unzipSync(zip)
assert.deepEqual(Object.keys(contents),names)
for(const n of names)assert(files[n].equals(contents[n]),n)
const digest=createHash('sha256').update(zip).digest('hex')
writeFileSync(join(out,name),zip)
writeFileSync(join(out,name+'.sha256'),digest+'  '+name+'\n')
console.log('Verified',names.length,'files in',name,digest)
