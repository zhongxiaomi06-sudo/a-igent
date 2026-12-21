// Exercise the packaged CLI as a consumer. The server can only read two public fixture files.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {once} from 'node:events'
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {tarball} from '../scripts/release.mjs'
import {checkInstalled} from './installed.mjs'

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8">
<link rel="icon" href="data:,"></head><body>
<!-- PRIVATE_HTML -->
<button id="open">参加活动</button>
<form hidden>
  <label>昵称<input id="nickname" required></label>
  <label>密码<input type="password" id="password"></label>
  <label>场次<select id="session"><option>任选</option><option>PRIVATE_OPTION</option></select></label>
  <button id="send">确认报名</button>
</form>
<p id="receipt" hidden></p>
<script>
const mode = new URLSearchParams(location.search).get('mode')
const form = document.querySelector('form')
const receipt = document.querySelector('#receipt')
const send = document.querySelector('#send')
if (mode === 'shadow') {
  const host = document.createElement('div')
  host.setAttribute('data-testid','host')
  const field = document.createElement('input')
  field.type = 'password'
  host.attachShadow({mode:'open'}).append(field)
  form.append(host)
}
if (mode === 'marker') {
  document.querySelector('#nickname').oninput = event => {
    const copy = send.cloneNode(true)
    copy.dataset.guideLabel = event.target.value
    copy.dataset.guideId = event.target.value
    send.replaceWith(copy)
  }
}
if (mode === 'reflected') send.textContent = new URLSearchParams(location.search).get('token')
if (mode === 'fragment') send.textContent = location.hash.slice(1)
if (mode === 'fragment-param') send.textContent = new URLSearchParams(location.hash.split('?')[1]).get('code')
if (mode === 'unmapped') {
  const div = document.createElement('div')
  div.id = 'send'
  div.textContent = '提交'
  div.onclick = () => form.requestSubmit()
  send.replaceWith(div)
}
if (mode === 'duplicate-target') send.after(send.cloneNode(true))
document.querySelector('#open').onclick = () => {
  document.cookie = 'acceptance_session=1; Path=/'
  form.hidden = false
  if (mode === 'stale' || mode === 'redraw') {
    receipt.textContent = '已报名 PRIVATE_INPUT'
    receipt.hidden = false
  }
}
form.onsubmit = event => {
  event.preventDefault()
  if (mode === 'stale') return
  if (mode === 'redraw') return receipt.replaceWith(receipt.cloneNode(true))
  setTimeout(() => {
    receipt.textContent = '已报名 ' + document.querySelector('#nickname').value
    receipt.hidden = false
    if (mode === 'duplicate-result') receipt.after(receipt.cloneNode(true))
  }, 40)
}
</script></body></html>`

// Ordinary Playwright assertions, independent of how a-igent records or ships steps.
function scenario(url, chooseSession = false, extra = '') {
  return `import assert from 'node:assert/strict'
export const url = ${JSON.stringify(url)}
export const success = '#receipt'
export const title = '活动报名'
export default async function (page) {
  page.setDefaultTimeout(4000)
  await page.getByRole('button', {name:'参加活动'}).click()
  await page.getByLabel('昵称').fill('PRIVATE_INPUT')
  if (new URL(page.url()).searchParams.get('mode') === 'private') {
    await page.getByLabel('密码').fill('PRIVATE_PASSWORD')
  }
  if (new URL(page.url()).searchParams.get('mode') === 'shadow') {
    await page.locator('[data-testid=host] input').fill('PRIVATE_PASSWORD')
  }
  ${chooseSession ? "await page.getByLabel('场次').selectOption({label:'PRIVATE_OPTION'})" : ''}
  if (new URL(page.url()).searchParams.get('mode') === 'keyboard') await page.getByLabel('昵称').press('Enter')
  else await page.locator('#send').first().click()
  await page.getByText('已报名 PRIVATE_INPUT', {exact:true}).first().waitFor()
  assert.equal(await page.locator('#receipt').first().textContent(), '已报名 PRIVATE_INPUT')
  ${extra}
}
`
}

const work = await mkdtemp(join(tmpdir(),'a-igent-acceptance-'))
const root = join(work,'app')
const path = name => join(root,name)
const read = name => readFile(path(name),'utf8')
const write = (name,value) => writeFile(path(name),value)
const testFile = 'tests/acceptance.mjs'
const guide = '.a-igent/guide.json'
const previous = '.a-igent/guide.previous.json'
const asset = 'a-igent.js'
const managed = ['index.html',asset,guide,previous,'.a-igent/install.json','.a-igent/setup.json','.a-igent/copy.json']
async function snapshot() {
  const files = {}
  for (const name of managed) {
    try { files[name] = await read(name) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  return files
}

let fault
const requests = []
const server = createServer(async (req,res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  requests.push({url,cookie:req.headers.cookie})
  try {
    if (url.pathname === '/') {
      const body = await read('index.html')
      return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(body)
    }
    if (url.pathname === '/a-igent.js') {
      let js = await read(asset)
      // Keep the existing player available to the business test. Break only the new deployment.
      if (fault && js !== fault.before) {
        fault.triggered = true
        if (fault.status === 404) return res.writeHead(404).end()
        js = fault.before
      }
      return res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'}).end(js)
    }
    res.writeHead(404).end()
  } catch { res.writeHead(500).end() }
})

const exec = promisify(execFile)
const env = {...process.env, npm_config_cache:join(work,'empty-cache'), npm_config_offline:'true'}
delete env.AIGENT_URL
const run = (cmd,args,overrides={}) => exec(cmd,args,{cwd:root, env:{...env,...overrides}, timeout:45_000})
const cli = (...args) => run(path('node_modules/.bin/a-igent'),args)
const safe = text => assert.doesNotMatch(text,/PRIVATE_(?:INPUT|PASSWORD|OPTION|QUERY|HASH|HTML|ASSERTION)/)

try {
  await mkdir(path('tests'),{recursive:true})
  await write('package.json', JSON.stringify({name:'fixture', private:true, scripts:{lint:'existing'}}))
  await write('index.html',html)
  await run('npm',['install','--offline','--ignore-scripts','--no-audit','--no-fund','-D',tarball(process.argv[2])])
  checkInstalled(path('node_modules/a-igent'))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url = 'http://127.0.0.1:'+server.address().port+'/?token=PRIVATE_QUERY'
  const original = scenario(url+'#PRIVATE_HASH')
  const updated = scenario(url,true)
  await write(testFile,original)
  await cli('init')
  await cli('init')
  assert.equal(await read(testFile),original)
  assert.equal(JSON.parse(await read('package.json')).scripts.lint,'existing')

  function execute(mode) {
    requests.length = 0
    const hash = mode === 'fragment-param' ? '#/join?code=PRIVATE%5FHASH' : '#PRIVATE_HASH'
    const overrides = mode ? {AIGENT_URL:url+'&mode='+mode+hash} : {}
    return run('npm',['run','acceptance'],overrides)
  }
  async function accept() {
    const {stdout,stderr} = await execute()
    safe(stdout+stderr)
    const pages = requests.filter(r=>r.url.pathname==='/')
    assert.ok(pages.length >= 2,'expected an independent check after installation')
    assert.ok(!pages.at(-1).cookie,'new visitor inherited acceptance session')
    assert.ok(requests.some(r=>r.url.pathname==='/a-igent.js'),'player was never requested')
    const after = await snapshot()
    assert.equal(after['index.html'].split('a-igent.js').length,2)
    assert.ok(after['.a-igent/install.json'])
    for (const name of managed) if (name !== 'index.html') safe(after[name] ?? '')
    return after
  }
  async function reject(mode, before, reason, status) {
    if (status) fault = {status, before:before[asset]}
    await assert.rejects(execute(mode), error => {
      assert.ok(error.code > 0 && !error.killed,'expected a CLI refusal for '+mode)
      safe(error.stdout+error.stderr)
      assert.match(error.stderr,reason)
      return true
    })
    assert.ok(requests.some(r=>r.url.searchParams.get('mode')===mode),'AIGENT_URL ignored for '+mode)
    if (fault) assert.ok(fault.triggered,'new player never requested for '+mode)
    fault = undefined
    assert.deepEqual(await snapshot(),before,'files changed after failure: '+mode)
    console.log('PASS refused '+mode+' and preserved files')
  }

  const clean = await snapshot()
  const unavailable = /新访客未能加载/
  await reject('first-install-404',clean,unavailable,404)
  const first = await accept()
  const source = JSON.parse(first[guide])
  assert.equal(source.title,'活动报名')
  assert.deepEqual(source.steps.map(s=>s.action),['click','input','click'])
  assert.equal(source.steps.at(-1).waitFor,'#receipt')
  assert.equal(first[previous],undefined)
  assert.deepEqual(await accept(),first,'identical acceptance changed files')
  console.log('PASS automatic embed, privacy, repeat acceptance without duplicate script or backup')

  await write(testFile,updated)
  const second = await accept()
  assert.deepEqual(JSON.parse(second[guide]).steps.map(s=>s.action),['click','input','change','click'])
  assert.equal(second[previous],first[guide])
  assert.notEqual(second[asset],first[asset])
  assert.deepEqual(await accept(),second,'identical acceptance replaced useful history')
  console.log('PASS changed interaction updates the guide and preserves one earlier revision')

  await write(testFile,scenario(url,false,"assert.fail('PRIVATE_ASSERTION')"))
  await reject('business-assertion',second,/业务断言/)
  const showResult = "await page.locator('#receipt').evaluate(el=>{el.textContent='已报名'; el.hidden=false})"
  await write(testFile,scenario(url,false,'await page.reload()\n  '+showResult))
  await reject('full-navigation',second,/整页跳转/)
  await write(testFile,`export const url = '${url}', success = '#receipt'
export default async function (page) { ${showResult} }`)
  await reject('no-interaction',second,/未操作/)
  await write(testFile,original)
  await reject('private',second,/私密/)
  await reject('shadow',second,/私密/)
  await reject('marker',second,/不能唯一定位/)
  await reject('reflected',second,/私密/)
  await reject('fragment',second,/私密/)
  await reject('fragment-param',second,/私密/)
  await reject('unmapped',second,/没有可跟随/)
  await reject('keyboard',second,/按键提交/)
  await reject('stale',second,/已存在/)
  await reject('redraw',second,/已存在/)
  await reject('duplicate-target',second,/不能唯一定位/)
  await reject('duplicate-result',second,/结果不唯一/)
  await reject('update-404',second,unavailable,404)
  await reject('update-old-js',second,unavailable,200)
  await cli('remove')
  assert.equal(await read('index.html'),html)
  assert.equal((await snapshot())[asset],undefined)
  assert.equal(await read(guide),second[guide])
  console.log('PASS remove restores the entry and retains the accepted source')
} finally {
  server.close()
  await rm(work,{recursive:true,force:true})
}
