// Real consumer, real Playwright Test. The business tests never drive the guide UI.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {chromium} from 'playwright-core'
import {root,tarball} from '../scripts/release.mjs'
import {executable} from '../src/capture.mjs'
import {checkInstalled} from './installed.mjs'

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8">
<link rel="icon" href="data:,"></head><body style="padding:200px 24px">
<!-- PRIVATE_HTML -->
<button id="open">开始报名</button>
<form hidden>
  <label>昵称<input id="name" required></label>
  <label>场次<select id="session"><option>任选</option><option>PRIVATE_OPTION</option></select></label>
  <button id="send">确认报名</button>
</form>
<p id="receipt" hidden></p>
<script>
const form = document.querySelector('form')
const receipt = document.querySelector('#receipt')
document.querySelector('#open').onclick = () => {
  document.cookie = 'registered=1; Path=/'
  form.hidden = false
}
form.onsubmit = async event => {
  event.preventDefault()
  const guided = Boolean(document.querySelector('[data-aigent=""]'))
  const result = await fetch('/register',{method:'POST',headers:{'X-Guided':String(guided)}})
  receipt.textContent = await result.text()
  receipt.hidden = false
}
</script></body></html>`

function spec(marked,extra=false,skip=false) {
  return `import {test,expect} from '${marked ? 'a-igent/playwright' : '@playwright/test'}'

test('活动报名', async ({page${marked ? ',guide' : ''}}) => {
  await page.goto('/?token=PRIVATE_QUERY#PRIVATE_HASH')
  ${marked ? "await guide('#receipt')" : ''}
  await page.getByRole('button',{name:'开始报名'}).click()
  await page.getByLabel('昵称').fill('PRIVATE_INPUT')
  ${extra ? "await page.getByLabel('场次').selectOption({label:'PRIVATE_OPTION'})" : ''}
  await page.locator('#send').click()
  await expect(page.locator('#receipt')).toHaveText('报名成功')
})

test('活动报名须知', async ({page${skip ? ',guide' : ''}}) => {
  const response = await page.goto('/rules')
  expect(response.ok()).toBe(true)
  ${skip ? "await guide('#receipt'); test.skip(true, 'intentionally skipped')" : ''}
})
`
}

const work = await mkdtemp(join(tmpdir(),'a-igent-playwright-'))
const app = join(work,'app')
const path = name => join(app,name)
const read = name => readFile(path(name),'utf8')
const write = (name,value) => writeFile(path(name),value)
const file = 'tests/signup.spec.mjs'
const config = 'playwright.config.mjs'
const guide = '.a-igent/guide.json'
const previous = '.a-igent/guide.previous.json'
const asset = 'a-igent.js'
const safe = value => assert.doesNotMatch(value,/PRIVATE_(?:INPUT|OPTION|QUERY|HASH|HTML)/)
const env = {...process.env, npm_config_cache:join(work,'empty-cache'), npm_config_offline:'true'}
const exec = promisify(execFile)
const run = (cmd,args) => exec(cmd,args,{cwd:app,env,timeout:60_000})
const cli = (...args) => run(path('node_modules/.bin/a-igent'),args)

async function snapshot() {
  const result = {'index.html':await read('index.html')}
  for (const name of [asset,...(await readdir(path('.a-igent'))).map(n=>'.a-igent/'+n)]) {
    try { result[name] = await read(name) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    safe(result[name] ?? '')
  }
  return result
}

let visits, scripts, submissions, rules, fault
const server = createServer(async (req,res) => {
  try {
    const url = new URL(req.url,'http://127.0.0.1')
    if (url.pathname === '/rules') {
      rules.push((await read('index.html')).includes(asset))
      return res.writeHead(fault==='suite' ? 409 : 200).end('rules')
    }
    if (url.pathname === '/') {
      let body = await read('index.html')
      visits.push(req.headers.cookie)
      if (fault==='private') body = body.replace('id="name"','id="name" type="password"')
      // The original locator still works, but the guide should refuse the changed label.
      if (fault==='drift' && visits.length===2) body = body.replace('确认报名','取消报名')
      return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(body)
    }
    if (url.pathname === '/register') {
      submissions.push(req.headers['x-guided'])
      const wrong = fault==='assertion' && visits.length===2
      return res.end(wrong ? '尚未报名' : '报名成功')
    }
    if (url.pathname === '/a-igent.js') {
      scripts.push(await read(asset))
      const stale = fault==='stale' && visits.length===2
      return res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'})
        .end(stale ? scripts[0] : scripts.at(-1))
    }
    res.writeHead(404).end()
  } catch { res.writeHead(500).end() }
})

function suite(mode) {
  fault = mode
  visits = []
  scripts = []
  submissions = []
  rules = []
  return run('npm',['run','test:e2e'])
}

async function accept() {
  const {stdout,stderr} = await suite()
  safe(stdout+stderr)
  assert.deepEqual(visits,[undefined,undefined],'expected two independent visitors')
  assert.equal(rules.length,1,'a different test in the same file was replayed')
  assert.deepEqual(submissions,['false','true'],'expected a real submission in each phase')
  assert.equal(JSON.parse(await read('suite.json')).stats.expected,2,'replay replaced the original suite report')
  const after = await snapshot()
  assert.equal(after['index.html'].split(asset).length,2)
  assert.ok(after['.a-igent/install.json'])
  assert.equal(scripts.at(-1),after[asset])
  return after
}

async function reject(mode,before,reason,replay=false) {
  await assert.rejects(suite(mode),error=>{
    assert.ok(error.code>0 && !error.killed,mode+' did not fail normally')
    assert.match(error.stdout+error.stderr,reason,mode+' failed for the wrong reason')
    return true
  })
  assert.equal(visits.length,replay ? 2 : 1,mode)
  assert.equal(submissions[0],'false',mode+' never completed the original task')
  if (mode!=='private') assert.deepEqual(rules,[Boolean(before[asset])],mode+' changed the page before the whole suite passed')
  if (replay) {
    assert.equal(scripts.length,2,mode+' did not request the new player')
    assert.notEqual(scripts[1],before[asset],mode+' never staged a changed guide')
  }
  if (mode==='assertion' || mode==='drift') assert.deepEqual(submissions,['false','true'])
  assert.deepEqual(await snapshot(),before,mode+' changed managed files')
  console.log('PASS refused '+mode+' and preserved managed files')
}

try {
  await mkdir(path('tests'),{recursive:true})
  await write('index.html',html)
  await write('package.json',JSON.stringify({name:'fixture',private:true,scripts:{'test:e2e':'playwright test'}}))
  // Link the existing test host and install a-igent from the actual distribution.
  await run('npm',['install','--offline','--ignore-scripts','--no-audit','--no-fund','--install-links=false',
    '-D',join(root,'node_modules/@playwright/test'),tarball(process.argv[2])])
  checkInstalled(path('node_modules/a-igent'))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const settings = 'export default '+JSON.stringify({
    testDir:'tests',workers:1,reporter:[['line'],['json',{outputFile:'suite.json'}]],timeout:15_000,expect:{timeout:1600},
    use:{baseURL:'http://127.0.0.1:'+server.address().port,launchOptions:{executablePath:await executable(chromium)}}
  })
  await write(config,settings)
  await write(file,spec(false))
  const manifest = await read('package.json')
  await cli('init')
  const hooked = await read('package.json')
  assert.match(JSON.parse(hooked).scripts['test:e2e'],/^a-igent run /)
  await cli('init','--script','test:e2e')
  assert.equal(await read('package.json'),hooked)
  assert.equal(await read(file),spec(false))
  assert.equal(await read(config),settings)
  await assert.rejects(read('tests/acceptance.mjs'),{code:'ENOENT'})
  const clean = await snapshot()
  await reject('unmarked',clean,/未发现通过的引导任务/)
  await write(file,spec(true,false,true))
  await reject('skipped',clean,/标记的任务未完整通过/)
  await write(file,spec(true).replace("'活动报名'","'活动报名 PRIVATE_QUERY'"))
  await reject('private-title',clean,/引导验收未通过.*private/)
  await write(file,spec(true))
  await reject('suite',clean,/产品验收未通过/)
  await reject('private',clean,/引导验收未通过.*private/)
  const first = await accept()
  const source = JSON.parse(first[guide])
  assert.equal(source.title,'活动报名')
  assert.deepEqual(source.steps.map(s=>s.action),['click','input','click'])
  assert.equal(source.steps.at(-1).waitFor,'#receipt')
  assert.equal(first[previous],undefined)
  assert.deepEqual(await accept(),first,'identical suite changed the installed guide')
  console.log('PASS packaged Playwright Test integration, selective replay, privacy and repeatability')

  await write(file,spec(true,true))
  await reject('drift',first,/引导验收未通过.*alignment/,true)
  await reject('assertion',first,/尚未报名/,true)
  await reject('stale',first,/未加载本次生成的引导/,true)
  const second = await accept()
  assert.deepEqual(JSON.parse(second[guide]).steps.map(s=>s.action),['click','input','change','click'])
  assert.equal(second[previous],first[guide])
  await cli('detach')
  assert.equal(await read('package.json'),manifest)
  assert.equal(await read(file),spec(true,true))
  assert.equal(await read(config),settings)
  console.log('PASS updated guide from the original test, preserved history and restored npm script')
} finally {
  server.close()
  await rm(work,{recursive:true,force:true})
}
