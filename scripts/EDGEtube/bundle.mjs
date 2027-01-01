// Developer-only step. The ZIP includes the JavaScript bundle and notices.
import {build} from 'esbuild'
import {readFileSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
const root=resolve(import.meta.dirname,'../../source/EDGEtube')
const result=await build({
  absWorkingDir:import.meta.dirname,
  stdin:{contents:"export { Innertube, Log } from 'youtubei.js'",resolveDir:import.meta.dirname},
  platform:'node', target:'node24', format:'esm', bundle:true, minify:true,
  keepNames:true, legalComments:'eof', metafile:true, charset:'ascii',
  outfile:join(root,'red4ext/plugins/REDnode/apps/edgetube/youtube.mjs')
})
const modules = [...new Set(Object.keys(result.metafile.inputs)
  .map(path=>path.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1]).filter(Boolean))].sort()
const notices = modules.map(name=>{
  const dir=join(import.meta.dirname,'node_modules',name)
  const {version, license}=JSON.parse(readFileSync(join(dir,'package.json')))
  const text=readFileSync(name==='@bufbuild/protobuf' ? join(import.meta.dirname,'protobuf-LICENSE.txt') :
    join(dir,name==='meriyah'?'LICENSE.md':'LICENSE'),'utf8')
  return name+' '+version+' ('+license+')\n\n'+text.trim()
})
const headers=readFileSync(join(import.meta.dirname,'node_modules/node-api-headers/LICENSE'),'utf8')
notices.push('node-api-headers 1.9.0 (build headers for hud-key.node)\n\n'+headers.trim())
writeFileSync(join(root,'EDGEtube/THIRD-PARTY.txt'),
  'EDGEtube bundles these JavaScript libraries using esbuild.\n\n'+notices.join('\n\n')+'\n')
console.log('Bundled',modules)
