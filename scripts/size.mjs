import {readFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'

const read=name=>readFile(new URL('../'+name,import.meta.url),'utf8')
const data=JSON.stringify({version:1,title:'活动报名',steps:[
 ['click','参加活动','button','join'],['input','昵称','input','name'],
 ['change','场次','select','session'],['click','确认报名','button','submit']
].map(([action,label,tag,id])=>({
  action, selector:'#'+id, label, tag, signature:label, path:'/',
  text:({click:'点击',input:'填写',change:'选择'})[action]+'“'+label+'”'
}))})
const after=(await read('dist/player.js')).replace('__AIGENT_GUIDE__',data)
const sdk=await read('dist/a-igent-sdk.js')
const bytes=s=>({bytes:Buffer.byteLength(s),gzip:gzipSync(s).length})
for(const js of [after,sdk])
  assert(!/开始录制|setInterval\(|__AIGENT_GUIDE__|fetch\(|playwright-core|MutationRecorder/.test(js))
const result={fourStepGuide:bytes(after),standaloneSDK:bytes(sdk)}
assert(result.fourStepGuide.gzip<=7*1024,'four-step guide exceeds 7 KiB gzip')
assert(result.standaloneSDK.gzip<=6*1024,'SDK exceeds 6 KiB gzip')
console.log(JSON.stringify(result,null,2))
