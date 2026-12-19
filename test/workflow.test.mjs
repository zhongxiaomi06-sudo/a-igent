import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,writeFile,rm,symlink,access} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {main} from '../bin/a-igent.mjs'
import {localAddress} from '../src/capture.mjs'
import {stage} from '../src/files.mjs'

const guide={version:1,title:'首次体验',steps:[{action:'click',selector:'#join',label:'报名',text:'点击“报名”'}]}
const html='<!doctype html><html><body><button id="join">报名</button></body></html>'
const doc='.a-igent/guide.json'
async function fixture(t) {
  const root=await mkdtemp(join(tmpdir(),'aigent-fixture-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const path=s=>join(root,s), read=s=>readFile(path(s),'utf8'), write=(s,v)=>writeFile(path(s),v)
  const run=(...args)=>main([...args,'--root',root])
  await mkdir(path('.a-igent'))
  await write('index.html',html)
  await write(doc,JSON.stringify(guide))
  return {root,path,read,write,run}
}

test('only loopback HTTP sites without URL credentials are valid recording targets',()=>{
  for(const u of ['http://localhost:3000','https://127.0.0.1:8080','http://[::1]/'])assert.ok(localAddress(u))
  for(const u of ['file:///etc','about:blank','https://example.org','http://me:pw@localhost','http://localhost.example.org']) assert.throws(()=>localAddress(u))
})
test('project init is opt-in, idempotent and retains author changes',async t=>{
  const {path,run,write,read}=await fixture(t)
  const skill='.agents/skills/a-igent/SKILL.md'
  await run('status')
  await assert.rejects(access(path(skill)))
  await run('init')
  await run('init')
  await write(skill,'LOCAL CUSTOMIZATION')
  await assert.rejects(run('init'),/未覆盖/)
  assert.equal(await read(skill),'LOCAL CUSTOMIZATION')
})
test('a conflicting site script keeps both source and cache unchanged',async t=>{
  const {path,run,write,read}=await fixture(t)
  await run('build')
  const guideBefore=await read(doc)
  const brief=JSON.parse(await run('brief','--json'))
  await write('copy.json',JSON.stringify({rev:brief.rev,texts:[[0,'点击「报名」开始']]}))
  await write('a-igent.js','// edited')
  await assert.rejects(run('apply',path('copy.json'),'--json'),/已被修改/)
  assert.equal(await read(doc),guideBefore)
  await assert.rejects(access(path('.a-igent/copy.json')))
  assert.equal(await read('a-igent.js'),'// edited')
})
test('unsafe targets, unknown properties and invalid wait conditions fail without installation',async t=>{
  const {path,run,write,read}=await fixture(t)
  await assert.rejects(run('build','--wait-for','[value=secret]'),/敏感/)
  await write(doc,JSON.stringify({...guide,unexpected:'private'}))
  await assert.rejects(run('build'),/不支持/)
  assert.equal(await read('index.html'),html)
  await assert.rejects(access(path('a-igent.js')))
  await symlink(path('index.html'),path('.a-igent/copy.json'))
  await write(doc,JSON.stringify(guide))
  await assert.rejects(run('build'),/符号链接/)
})
test('updating a stale snapshot leaves a concurrent local edit alone',async t=>{
  const {root,read,write}=await fixture(t)
  const raw=await read(doc)
  await write(doc,'NEWER')
  await assert.rejects(stage(root,[[doc,raw,'STALE']],()=>{}),/进程修改/)
  assert.equal(await read(doc),'NEWER')
})
test('approved JSON text update preserves the selected target, condition and intro',async t=>{
  const {run,read,write,path}=await fixture(t)
  await run('build','--wait-for','#receipt','--intro','填写信息','--title','活动报名')
  const {rev}=JSON.parse(await run('brief','--json'))
  await write('copy.json',JSON.stringify({rev,texts:[[0,'点击「报名」开始']]}))
  await run('apply','--json',path('copy.json'))
  const authored=JSON.parse(await read(doc))
  assert.equal(authored.steps[0].waitFor,'#receipt')
  assert.equal(authored.steps[0].selector,'#join')
  assert.equal(authored.steps[0].text,'点击「报名」开始')
  assert.equal(authored.intro,'填写信息')
  assert.equal(await run('brief'),'')
  await run('remove')
  assert.equal(await read('index.html'),html)
  await run('build')
  assert.equal(JSON.parse(await run('status')).installed,true)
})
