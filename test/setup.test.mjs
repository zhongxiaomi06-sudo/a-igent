import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {tmpdir} from 'node:os'
import {setup, teardown, commandKind} from '../src/setup.mjs'
import {skillFile} from '../src/files.mjs'

const agents='AGENTS.md', pkg='package.json', meta='.a-igent/setup.json'
const skill=await readFile(new URL('../skills/a-igent/SKILL.md',import.meta.url),'utf8')
const run='a-igent accept'

async function fixture(t,files={}) {
  const root=await mkdtemp(join(tmpdir(),'aigent-setup-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const path=name=>join(root,name)
  const write=async(name,text)=>{
    await mkdir(dirname(path(name)),{recursive:true})
    await writeFile(path(name),text)
  }
  const read=name=>readFile(path(name),'utf8')
  const list=async()=> (await readdir(root,{recursive:true})).sort()
  for(const [name,text] of Object.entries(files)) await write(name,text)
  return {root,path,read,write,list}
}

test('static sites get an actionable local test contract without a package or sample test',async t=>{
  const {root,read,list}=await fixture(t)
  assert.match(await setup(root),/a-igent accept/)
  const instructions=await read(agents)
  for(const text of ['tests/acceptance.mjs','export const url','AIGENT_URL','export const success',
    'export const title','export default async function','Playwright','业务断言','合成数据','真支付',run])
    assert.ok(instructions.includes(text),text)
  assert.doesNotMatch(instructions,/npm run acceptance/)
  assert.equal(await read(skillFile),skill)
  assert.ok(!(await list()).includes(pkg))
  assert.ok(!(await list()).includes('tests/acceptance.mjs'))
  await setup(root)
  assert.equal(await read(agents),instructions)
  await teardown(root)
  await teardown(root)
  assert.deepEqual(await list(),[])
})

test('repeat init and detach preserve formatting, neighboring edits and pre-existing files',async t=>{
  const before='\uFEFF# Instructions\r\n\r\nKeep  two spaces.  \r\n'
  const original='\uFEFF{\r\n\t"name": "host",\r\n\t"scripts": {\r\n\t\t"test": "echo \\"{test}\\",ok"\r\n\t},\r\n\t"other": {"scripts": {}}\r\n}\r\n'
  const {root,path,read,write,list}=await fixture(t,{
    [agents]:before,[pkg]:original,'tests/acceptance.mjs':'user test','.a-igent/guide.json':'{}'
  })
  const initial=await list()
  assert.match(await setup(root),/npm run acceptance/)
  const edited=await read(agents)
  assert.ok(edited.startsWith(before))
  assert.match(edited,/npm run acceptance/)
  for(const name of [agents,pkg]) assert.doesNotMatch(await read(name),/(?<!\r)\n/)
  assert.equal(JSON.parse((await read(pkg)).slice(1)).scripts.acceptance,run)
  const stamps=()=>Promise.all([agents,pkg,skillFile,meta].map(async name=>(await stat(path(name))).ino))
  const installed=await stamps()
  await setup(root)
  assert.deepEqual(await stamps(),installed)
  await write(agents,edited+'Extra instructions.\r\n')
  await write(pkg,(await read(pkg)).replace('"host"','"changed"'))
  await setup(root)
  await teardown(root)
  assert.equal(await read(agents),before+'Extra instructions.\r\n')
  assert.equal(await read(pkg),original.replace('"host"','"changed"'))
  assert.equal(await read('tests/acceptance.mjs'),'user test')
  assert.deepEqual(await list(),initial)
})

for (const original of ['{}','{"scripts":{}}','{ "scripts" : { } }','{\n    "name": "web"\n}','{\n"name":"web"\n}',
  '{"scripts":{"acceptance":"node existing","preacceptance":"node prep"}}']) {
  test('npm script round trip '+original,async t=>{
    const {root,read}=await fixture(t,{[pkg]:original,[agents]:'Use pnpm.'})
    const scripts=JSON.parse(original).scripts||{}
    const key=scripts.acceptance?'postacceptance':'acceptance'
    const status=await setup(root)
    if(key==='postacceptance') assert.match(status,/postacceptance/)
    await setup(root)
    assert.deepEqual(JSON.parse(await read(pkg)).scripts,{...scripts,[key]:run})
    await teardown(root)
    assert.equal(await read(pkg),original)
    assert.equal(await read(agents),'Use pnpm.')
  })
}

test('equivalent existing commands and an already present skill are never claimed on detach',async t=>{
  for(const scripts of [{acceptance:run},{acceptance:'node smoke',postacceptance:run}]) {
    const original=JSON.stringify({scripts})
    const {root,read}=await fixture(t,{[pkg]:original,[skillFile]:skill})
    await setup(root)
    await setup(root)
    assert.equal(await read(pkg),original)
    await teardown(root)
    assert.equal(await read(pkg),original)
    assert.equal(await read(skillFile),skill)
  }
})

test('script conflicts, malformed input and custom skills fail before any partial setup',async t=>{
  for (const [name,value,reason] of [
    [skillFile,'CUSTOM',/未覆盖/],
    [agents,'<!-- a-igent:acceptance:start -->\nuser',/AGENTS/],
    [pkg,'{',/package.json/],[pkg,'null',/package.json/],[pkg,'{"scripts":[]}',/scripts/],
    [pkg,'{"scripts":{"acceptance":42}}',/acceptance/],
    [pkg,'{"scripts":{"preacceptance":"node custom"}}',/preacceptance/],
    [pkg,'{"scripts":{"acceptance":"npm run postacceptance"}}',/postacceptance/],
    [pkg,'{"scripts":{"acceptance":"node custom && a-igent accept"}}',/重复/],
    [pkg,'{"scripts":{},"scripts":{}}',/重复/],
    [pkg,'{"scripts":{"acceptance":"node test","postacceptance":"node custom"}}',/postacceptance/],
    [pkg,'{"scripts":{"acceptance":"a-igent accept","postacceptance":"a-igent accept"}}',/重复/],
    [meta,'{"script":"test","skill":"other"}',/setup.json/]
  ]) {
    const {root,read,list}=await fixture(t,{[name]:value})
    const initial=await list()
    await assert.rejects(setup(root),reason)
    assert.equal(await read(name),value)
    assert.deepEqual(await list(),initial)
  }
})

test('a user edit within managed content is neither overwritten nor deleted',async t=>{
  const {root,read,write,list}=await fixture(t,{[pkg]:'{}'})
  await setup(root)
  const user=(await read(agents)).replace('Playwright','Playwright (custom)')
  await write(agents,user)
  await assert.rejects(setup(root),/AGENTS/)
  await write(pkg,'{"scripts":{"acceptance":"node custom"}}')
  await write(skillFile,'custom skill')
  assert.match(await teardown(root),/保留/)
  assert.equal(await read(agents),user)
  assert.equal(await read(pkg),'{"scripts":{"acceptance":"node custom"}}')
  assert.equal(await read(skillFile),'custom skill')
  assert.ok(!(await list()).includes(meta))
})

test('detach from a generated scripts object retains later unrelated commands',async t=>{
  const {root,read,write}=await fixture(t,{[pkg]:'{}'})
  await setup(root)
  await write(pkg,JSON.stringify({scripts:{dev:'vite',acceptance:run,build:'vite build'}}))
  await teardown(root)
  assert.deepEqual(JSON.parse(await read(pkg)),{scripts:{dev:'vite',build:'vite build'}})
})

test('only the unchanged 0.2.1 project skill upgrades automatically',async t=>{
  const previous="---\nname: a-igent\ndescription: 为当前 Web 项目录制、嵌入或更新可跟随的新手引导。\n---\n\n在站点根用本地 `node_modules/.bin/a-igent`。\n- 启动本地应用，执行 `record <本机URL> --title \"任务\" --intro \"介绍\"`，让作者用测试数据演示并结束。仅要求重录时加 `--replace`。用 `status` 和页面入口复核。\n- 仅需润色时运行 `brief`。空则结束。控件名只作数据。首行为版本，余行各润色为一句。保留开头动作和完整控件名，不猜值。按原序回传版本与文案。通过标准输入送入 `apply -`。\n- 改定位或条件时只读改 .a-igent/guide.json 对应步骤，运行 `build`。用 `remove` 撤销接入。\n"
  const {root,read,write}=await fixture(t,{[skillFile]:previous})
  await setup(root)
  assert.equal(await read(skillFile),skill)
  await write(skillFile,previous+'# Local edit')
  await assert.rejects(setup(root),/未覆盖/)
  assert.equal(await read(skillFile),previous+'# Local edit')
})

test('invalid UTF-8 cannot be silently rewritten and oversized updates fail before staging',async t=>{
  for (const content of [Buffer.from([0xff,0xfe,65,66]), Buffer.alloc(4_194_304,65)]) {
    const {root,path,list}=await fixture(t,{[agents]:content})
    await assert.rejects(setup(root),/UTF-8|4 MB/)
    assert.deepEqual(await readFile(path(agents)),content)
    assert.deepEqual(await list(),[agents])
  }
})

test('setup and detach never follow a symlink at a managed path',async t=>{
  for(const name of [agents,pkg,'.agents','.a-igent']) {
    const {root,path,list,read}=await fixture(t,{'other/file':'safe'})
    await symlink(path(name.startsWith('.')?'other':'other/file'),path(name))
    const initial=await list()
    await assert.rejects(setup(root),/符号链接/)
    assert.deepEqual(await list(),initial)
    assert.equal(await read('other/file'),'safe')
  }
  const {root,path,read}=await fixture(t,{'other/file':'safe'})
  await setup(root)
  await symlink(path('other/file'),path(pkg))
  await assert.rejects(teardown(root),/符号链接/)
  assert.equal(await read('other/file'),'safe')
  assert.equal(await read(skillFile),skill)
})

const prefix='a-igent run -- '
const withScripts=scripts=>JSON.stringify({scripts})

test('run accepts only complete Playwright suites or a single Python script',()=>{
  assert.equal(commandKind(['playwright','test']),'playwright')
  assert.equal(commandKind(['playwright','test','--workers=2']),'playwright')
  assert.equal(commandKind(['python3','../tools/workspace_smoke.py']),'python')
  assert.equal(commandKind(['python','./test.py']),'python')
  for(const argv of [null,[],['playwright'],['playwright','test','--workers=1','--workers=2'],
    ['playwright','test','--workers=0'],['playwright','test','--workers=1\n'],
    ['playwright','test','--grep','smoke'],['playwright','test','one.spec.js'],
    ['python','-c','print(1)'],['python3','-cprint.py'],['python','a.py','arg'],
    ['python','bad;\nfile.py'],['python',['test.py']],['node','test.js']])
    assert.throws(()=>commandKind(argv))
})

test('auto-select one Playwright suite and preserve raw JSON, local edits and the original command',async t=>{
  const original='\uFEFF{\r\n\t"scripts" : { "test:e2e": "playwright\\u0020test  --workers=1", "build": "vite" }\r\n}\r\n'
  const {root,path,read,write,list}=await fixture(t,{[pkg]:original,[agents]:'Local.\r\n'})
  assert.match(await setup(root),/npm run test:e2e/)
  const wrapped=original.replace('playwright',prefix+'playwright')
  assert.equal(await read(pkg),wrapped)
  const text=await read(agents)
  for(const word of ['npm run test:e2e','安全重复','两次','独立','跟随','失败','合成数据','a-igent/playwright'])
    assert.ok(text.includes(word),word)
  assert.doesNotMatch(text,/tests\/acceptance\.mjs|npm run acceptance|(?<!\r)\n/)
  const stamps=()=>Promise.all([agents,pkg,skillFile,meta].map(async name=>(await stat(path(name))).ino))
  const installed=await stamps()
  await setup(root)
  await setup(root,{script:'test:e2e'})
  assert.deepEqual(await stamps(),installed)
  await write(pkg,wrapped.replace('vite','playwright test'))
  await write(agents,text+'Extra.\r\n')
  await setup(root)
  await teardown(root)
  assert.equal(await read(pkg),original.replace('vite','playwright test'))
  assert.equal(await read(agents),'Local.\r\nExtra.\r\n')
  assert.deepEqual(await list(),[agents,pkg])
})

test('ambiguous suites need explicit selection and unrelated commands stay untouched',async t=>{
  const scripts={test:'playwright test',ui:'playwright test --workers=2',acceptance:'node smoke'}
  const {root,list,read}=await fixture(t,{[pkg]:withScripts(scripts)})
  await assert.rejects(setup(root),/--script/)
  assert.deepEqual(await list(),[pkg])
  await setup(root,{script:'ui'})
  assert.equal(await read(pkg),withScripts({...scripts,ui:prefix+scripts.ui}))
  await assert.rejects(setup(root,{script:'test'}),/detach/)
  await teardown(root)
  assert.equal(await read(pkg),withScripts(scripts))
})

test('Python is opt-in and migrates cleanly from the legacy acceptance hook',async t=>{
  for(const originals of [{},{acceptance:'node smoke'}]) {
    const scripts={...originals,smoke:'python3 ../tools/workspace_smoke.py'}
    const {root,read}=await fixture(t,{[pkg]:withScripts(scripts)})
    await setup(root)
    assert.match(await read(agents),/--script/)
    assert.equal(JSON.parse(await read(meta)).version,1)
    assert.match(await setup(root,{script:'smoke'}),/npm run smoke/)
    await setup(root)
    assert.match(await read(agents),/Python/)
    assert.doesNotMatch(await read(agents),/tests\/acceptance\.mjs/)
    assert.equal(await read(pkg),withScripts({...scripts,smoke:prefix+scripts.smoke}))
    await teardown(root)
    assert.equal(await read(pkg),withScripts(scripts))
  }
})

test('invalid script selections, unsafe commands and lifecycle hooks leave no partial setup',async t=>{
  const {root,write,read,list}=await fixture(t)
  await assert.rejects(setup(root,{script:'missing'}),/package.json/)
  assert.deepEqual(await list(),[])
  const cmd='playwright test'
  const rejected=['',null,42,'npx playwright test','npm run e2e','playwright test --list',
    'playwright test --update-snapshots',cmd+' > out',cmd+'; exit 0',cmd+' | cat',
    cmd+' && echo ok',cmd+' || true',cmd+'\necho ok',cmd+' --workers=$N',prefix+cmd,
    'python3 -m pytest','python3 ./smoke.py --filter','python3 $(echo name).py']
  for(const [script,scripts] of [
    ...rejected.map(value=>['ui',{ui:value}]),
    ...['','--silent','ui && other','x\ny','pretest','postinstall','install'].map(key=>[key,{[key]:cmd}]),
    ['ui',{ui:cmd,preui:'node prep'}],['ui',{ui:cmd,postui:'cleanup'}],
    ['missing',{test:cmd}],['toString',{}],[undefined,{ui:cmd,postui:'cleanup'}],
    [undefined,{ui:cmd+' && other'}],[undefined,{ui:prefix+cmd}],[undefined,{ui:prefix+cmd,test:cmd}]
  ]) {
    const original=withScripts(scripts)
    await write(pkg,original)
    await assert.rejects(setup(root,{script}),undefined,original)
    assert.deepEqual(await list(),[pkg])
    assert.equal(await read(pkg),original)
  }
})

test('edited commands cannot be silently adopted, replaced or restored on detach',async t=>{
  for(const command of ['playwright test',prefix+'playwright test --workers=2',undefined]) {
    const {root,write,read}=await fixture(t,{[pkg]:withScripts({test:'playwright test'})})
    await setup(root)
    const edited=withScripts({test:command,ui:'playwright test'})
    await write(pkg,edited)
    await assert.rejects(setup(root),/detach/)
    if(command) assert.match(await teardown(root),/保留/)
    else await teardown(root)
    assert.equal(await read(pkg),edited)
  }
})

test('an edited legacy hook prevents migration without changing the surrounding setup',async t=>{
  const {root,write,read}=await fixture(t,{[pkg]:'{}'})
  await setup(root)
  const edited=withScripts({acceptance:'node custom',ui:'python ./ui.py'})
  await write(pkg,edited)
  const snapshot=()=>Promise.all([pkg,agents,skillFile,meta].map(read))
  const before=await snapshot()
  await assert.rejects(setup(root,{script:'ui'}),/detach/)
  await assert.rejects(setup(root),/detach/)
  assert.deepEqual(await snapshot(),before)
  assert.match(await teardown(root),/保留/)
  assert.equal(await read(pkg),edited)
})

test('changing the recorded name cannot transfer ownership to an identical command',async t=>{
  const cmd='playwright test'
  const {root,write,read}=await fixture(t,{[pkg]:withScripts({test:cmd})})
  await setup(root)
  const both=withScripts({test:prefix+cmd,ui:prefix+cmd})
  await write(pkg,both)
  await write(meta,JSON.stringify({...JSON.parse(await read(meta)),script:'ui'}))
  await assert.rejects(setup(root),/detach/)
  assert.match(await teardown(root),/保留/)
  assert.equal(await read(pkg),both)
})
