import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {inspect, install, uninstall} from '../src/install.mjs'

const html = '\uFEFF<!doctype html>\r\n<html><body>\r\n  <p>你好</p>\r\n</body></html>\r\n'
const layout = '"use client";\nimport "./globals.css";\nexport default function RootLayout({children}) {\n  return <html lang="zh"><body className="theme">{children}</body></html>\n}\n'
const js = 'window.ready = true;'
const meta = '.a-igent/install.json'

function fixture(t, files = {}) {
  const root = fs.mkdtempSync(join(import.meta.dirname, '.install-'))
  t.after(() => fs.rmSync(root,{recursive:true,force:true}))
  const path = name => join(root, name)
  const read = name => fs.readFileSync(path(name),'utf8')
  const write = (name, text) => {
    const dest = path(name)
    fs.mkdirSync(join(dest, '..'), {recursive:true})
    fs.writeFileSync(dest, text)
  }
  for (const [name, text] of Object.entries(files)) write(name,text)
  return {root, path, read, write, list:()=>fs.readdirSync(root,{recursive:true}).sort()}
}

for (const [kind,entry,dep,source,src] of [
  ['html','index.html',null,html,'./a-igent.js'],
  ['vite','index.html','vite',html,'/a-igent.js'],
  ['cra','public/index.html','react-scripts',html,'%PUBLIC_URL%/a-igent.js'],
  ['next','src/app/layout.tsx','next',layout,'/a-igent.js'],
  ['next','app/layout.jsx','next',layout.replace('"use client";\n',''),'/a-igent.js']
]) {
  test(kind+' '+entry+' installation, rebuild, removal and adjacent edits', async t=>{
    const {root,path,read,write,list} = fixture(t,{[entry]:source})
    if (dep) write('package.json',JSON.stringify({devDependencies:{[dep]:'latest'}}))
    const initial = list()
    const asset = kind==='html'?'a-igent.js':'public/a-igent.js'
    const plan = {kind, entry, asset, installed:false}
    assert.deepEqual(await inspect(root),plan)
    assert.deepEqual(list(),initial)
    fs.chmodSync(path(entry),0o640)
    assert.deepEqual(await install(root,js),{...plan,installed:true})
    assert.equal(fs.statSync(path(entry)).mode & 0o777,0o640)
    assert.equal(read(asset),js)
    const patched = read(entry)
    assert.ok(patched.includes('src="'+src+'"'))
    assert.equal(patched.match(/a-igent\.js/g).length,1)
    if (kind==='next') {
      assert.ok(patched.includes('next/script'))
      assert.ok(patched.startsWith(source.split('export default')[0]))
      assert.ok(patched.includes('strategy="afterInteractive"'))
    } else assert.doesNotMatch(patched,/(?<!\r)\n/)
    const stamps = () => [entry,asset,meta].map(f=>fs.statSync(path(f)).ino)
    const before = stamps()
    await install(root,js)
    assert.deepEqual(stamps(),before)
    const edit = text => text.replace('<html','<html data-new="1"')
      .replace('</body>', '<footer>新内容</footer></body>') + (kind==='next'?'':'<!-- 作者备注 -->')
    write(entry,edit(patched))
    await install(root,js+'// v2')
    assert.equal(read(entry),edit(patched))
    assert.equal(read(asset),js+'// v2')
    assert.deepEqual(await uninstall(root),plan)
    assert.equal(read(entry),edit(source))
    assert.deepEqual(list(),initial)
    assert.deepEqual(await uninstall(root),plan)
  })
}

test('existing metadata, assets and adjacent changes stay intact',async t=>{
  const {root,list,write,read} = fixture(t,{
    'index.html':html, '.a-igent/guide.json':'{}', '.a-igent/copy.json':'[]'
  })
  const files = list()
  await install(root,js)
  await uninstall(root)
  assert.deepEqual(list(),files)
  assert.equal(read('.a-igent/guide.json'),'{}')
  assert.equal(read('.a-igent/copy.json'),'[]')
  write('a-igent.js','handwritten')
  await assert.rejects(install(root,js),/已存在/)
  assert.equal(read('a-igent.js'),'handwritten')
})

test('reject unknown, ambiguous or unsafe locations before creating files',async t=>{
  for (const files of [
    {}, {'index.html':'<body>missing close'}, {'index.html':'<body><!-- </body> -->'},
    {'index.html':html+'<body></body>'},
    {'index.html':html,'public/index.html':html},
    {'index.html':html.replace('<p>','<script src="/a-igent.js"></script><p>')},
    {'index.html':html,'vite.config.ts':'export default {publicDir:false}'},
    {'package.json':'{"dependencies":{"next":"*"}}','app/layout.js':layout,'src/app/layout.tsx':layout},
    {'package.json':'{"dependencies":{"next":"*"}}','app/layout.js':layout.replace('RootLayout','AigentGuideScript')},
    {'package.json':'{"dependencies":{"next":"*"}}','app/layout.js':'export default "<html><body></body></html>"'},
    {'index.html':html,[meta]:'{"entry":"../other.html","asset":"../other.js"}'}
  ]) {
    const {root,list} = fixture(t,files)
    const before = list()
    await assert.rejects(install(root,js))
    assert.deepEqual(list(),before)
  }
})

test('hard-linked worktree entries are replaced locally without changing other owners',async t=>{
  const {root,read,path}=fixture(t,{'index.html':html,'package.json':'{}'})
  fs.linkSync(path('index.html'),path('snapshot.html'))
  fs.linkSync(path('package.json'),path('snapshot.json'))
  await install(root,js)
  assert.equal(read('snapshot.html'),html)
  fs.linkSync(path('a-igent.js'),path('snapshot.js'))
  await install(root,js+'// update')
  assert.equal(read('snapshot.js'),js)
  await uninstall(root)
  assert.equal(read('snapshot.html'),html)
  assert.equal(read('snapshot.json'),'{}')
  assert.equal(read('snapshot.js'),js)
  assert.equal(read('index.html'),html)
})

test('symbolic links in entry, output or metadata never followed',async t=>{
  for(const name of ['index.html','public','.a-igent','public/a-igent.js']){
    const {path,write,root} = fixture(t,{'vite.config.mjs':'export default {}','other/file':'safe'})
    if (name!=='index.html') write('index.html',html)
    if (name.startsWith('public/')) fs.mkdirSync(path('public'))
    fs.symlinkSync(path(name.includes('.js')||name.endsWith('.html')?'other/file':'other'),path(name))
    await assert.rejects(install(root,js),/符号链接/)
    assert.deepEqual(fs.readdirSync(path('other')),['file'])
  }
})

test('do not repair or delete changed markers, metadata or assets',async t=>{
  const {root,read,write} = fixture(t,{'index.html':html})
  await install(root,js)
  for (const name of ['a-igent.js','index.html',meta]) {
    const original = read(name)
    const changed = name==='index.html'?original.replace('src=','async src='):original+'// edit'
    write(name,changed)
    const snapshot = () => ['index.html','a-igent.js',meta].map(read)
    const before = snapshot()
    await assert.rejects(install(root,js+'// new'))
    await assert.rejects(uninstall(root))
    assert.deepEqual(snapshot(), before)
    write(name,original)
  }
})

test('late write and removal failures undo earlier changes',async t=>{
  const {root,path,read,list} = fixture(t,{'index.html':html,'vite.config.js':'export default {}'})
  const initial = list()
  const rename = fs.renameSync
  const failure = t.mock.method(fs,'renameSync',(from,to)=>{
    if (to === path('index.html')) throw new Error('rename failed')
    return rename(from,to)
  })
  await assert.rejects(install(root,js),/rename failed/)
  assert.deepEqual(list(),initial)
  assert.equal(read('index.html'),html)
  failure.mock.restore()
  const {asset} = await install(root,js)
  const snapshot = () => ['index.html',asset,meta].map(read)
  const before = snapshot()
  const removeFile = fs.unlinkSync
  t.mock.method(fs,'unlinkSync',target=>{
    if (target===path(meta)) throw new Error('removal failed')
    return removeFile(target)
  })
  await assert.rejects(uninstall(root), /removal failed/)
  assert.deepEqual(snapshot(),before)
})
