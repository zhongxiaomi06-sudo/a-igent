import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {chromium} from 'playwright-core'
import {executable} from '../src/capture.mjs'
import {tarball} from '../scripts/release.mjs'
import {checkInstalled} from './installed.mjs'
import {serveMaoe} from './maoe-server.mjs'

const revision = '8734838ea8362d0ec5ba737e62b0764d444ce05d'
// Only the first version of a newly created project offers the "draft" action.
const success = '#paper article.doc:has([data-do="draft"]) #part0 .textBlock'
const chrome = await executable(chromium)
const exec = promisify(execFile)
const work = await mkdtemp(join(tmpdir(),'aigent-maoe-'))
const root = join(work,'web')
const smoke = join(work,'tools/workspace_smoke.py')
const runs = join(work,'tools/workspace_smoke.log')
const read = name => readFile(join(root,name),'utf8')
const button = (page,name) => page.getByRole('button',{name,exact:true})
const cli = (...args) => exec('node_modules/.bin/a-igent',args,{cwd:root})

// Adapt the pinned suite in its disposable checkout. Keep the original helpers,
// viewports and assertions. Both passes execute the same three source lines.
function connect(source) {
  const lines = source.split('\n')
  const loaded = lines.indexOf('    page.goto(URL, wait_until="load")')+1
  const start = lines.indexOf('    sidebar("new")')
  const end = start+3
  const close = lines.indexOf('    context.close()')
  assert.ok(loaded>0 && start>loaded && close>end)
  assert.match(lines[start+1],/^    form\(/)
  assert.match(lines[start+2],/^    assert read\(\)\[0\] == /)
  const indent = (a,b) => lines.slice(a,b).map(line=>'    '+line)
  return [
    ...lines.slice(0,loaded),
    '    if not replaying():',
    ...indent(loaded,start),
    `    with guide(page, title="新建项目", success='${success}'):`,
    ...indent(start,end),
    '    if not replaying():',
    ...indent(end,close),
    '    else:',
    '        assert not errors, errors',
    ...lines.slice(close)
  ].join('\n')
    .replace(/^URL = .+$/m,'from os import environ\nfrom aigent import guide, replaying\n\nURL = environ["AIGENT_URL"]')
    .replace('channel="chrome"','executable_path=environ["AIGENT_CHROME"]')
    .replace('context.route("http://**/*", lambda r: r.abort())',
      'context.route("http://**/*", lambda r: r.continue_() if r.request.method == "GET" and r.request.url.startswith(URL) else r.abort())')
    .replace('                verify(b, *size, Path(tmp))',`$&
                with Path(__file__).with_suffix(".log").open("a") as log:
                    print("replay" if replaying() else "suite", *size, file=log)`)
}

async function prepare() {
  const archive = join(work,'maoe.tar.gz')
  if (process.env.MAOE_SOURCE) {
    await exec('git',['-C',process.env.MAOE_SOURCE,'archive','--format=tar.gz',
      '--output='+archive,revision,'web','tools/workspace_smoke.py'])
    await exec('tar',['-xzf',archive,'-C',work])
  } else {
    await exec('curl',['--fail','--silent','--show-error','--max-time','60','--retry','2',
      'https://codeload.github.com/zhongxiaomi06-sudo/maoe/tar.gz/'+revision,'-o',archive])
    await exec('tar',['-xzf',archive,'--strip-components=1','-C',work,
      'maoe-'+revision+'/web','maoe-'+revision+'/tools/workspace_smoke.py'])
  }
  const html = await read('index.html')
  const test = connect(await readFile(smoke,'utf8'))
  await writeFile(smoke,test)
  await exec('npm',['install','--no-audit','--no-fund','--ignore-scripts','--prefer-offline',
    '-D',tarball(process.argv[2])],{cwd:root,timeout:90_000})
  checkInstalled(join(root,'node_modules/a-igent'))
  // Upstream invokes Python directly. Give that command an npm entry before init.
  const pkg = JSON.parse(await read('package.json'))
  pkg.scripts = {...pkg.scripts,'test:e2e':'python3 ../tools/workspace_smoke.py'}
  const manifest = JSON.stringify(pkg,null,2)+'\n'
  await writeFile(join(root,'package.json'),manifest)
  await cli('init','--script','test:e2e')
  assert.match(await read('AGENTS.md'),/npm run test:e2e/)
  return {html,test,manifest}
}

async function execute(url) {
  await writeFile(runs,'')
  return exec('npm',['run','test:e2e'],{
    cwd:root,env:{...process.env,AIGENT_URL:url,AIGENT_CHROME:chrome,PYTHONOPTIMIZE:''},timeout:90_000
  })
}

async function snapshot() {
  const files = ['index.html','a-igent.js','package.json']
  for (const name of await readdir(join(root,'.a-igent'))) files.push('.a-igent/'+name)
  return Object.fromEntries(await Promise.all(files.map(async name=>[name,await read(name)])))
}

const suite = 'suite 1440 900\nsuite 390 844\n'
const both = suite+'replay 1440 900\nreplay 390 844\n'

async function accept(url) {
  const {stdout} = await execute(url)
  assert.equal(await readFile(runs,'utf8'),both,'expected one full suite and one isolated replay')
  console.log(stdout.trim().split('\n').at(-1))
  const state = await snapshot()
  const source = state['.a-igent/guide.json']
  assert.doesNotMatch(source+state['a-igent.js'],/第二个项目|一次独立的尝试|参考资料秘密文本|__aigentObserve|开始录制|playwright-core/)
  const guide = JSON.parse(source)
  assert.equal(guide.title,'新建项目')
  assert.equal(guide.reveal.label,'打开项目栏')
  assert.deepEqual(guide.steps.map(step=>step.action),['click','input','input','click'])
  assert.deepEqual(guide.steps.map(step=>step.label),['新建项目','项目名称','先说说你的想法，零散一点也没关系','开始梳理'])
  assert.equal(guide.steps.at(-1).waitFor,success)
  assert.equal(state['index.html'].split('a-igent.js').length,2)
  return state
}

// Fail after both layouts have returned, including the original business
// assertions. A different title forces a real update on the replay path.
async function reject({server,url},test,before,replay) {
  let requestedUpdate = false
  function track(req) {
    if (req.url==='/maoe/a-igent.js' && readFileSync(join(root,'a-igent.js'),'utf8').includes('候选新标题'))
      requestedUpdate = true
  }
  const failing = test.replace('title="新建项目"','title="候选新标题"')
    .replace('        finally:',`            if replaying() is ${replay?'True':'False'}:
                raise AssertionError("simulated suite failure")
        finally:`)
  server.on('request',track)
  try {
    await writeFile(smoke,failing)
    await assert.rejects(execute(url),error=>error.code>0 && !error.killed)
    assert.equal(await readFile(runs,'utf8'),replay?both:suite)
    assert.equal(requestedUpdate,replay,'unexpected candidate exposure before or during replay')
    assert.deepEqual(await snapshot(),before,'failed run changed managed files')
  } finally {
    server.off('request',track)
    await writeFile(smoke,test)
  }
  console.log('PASS MAOE',replay?'replay failure rolled back update':'failed suite prevented publication')
}

// Independent visitor QA only. This runs after publication and never creates a guide.
async function follow(browser,url,width,blank=false) {
  const phone = width < 500
  const page = await browser.newPage({viewport:{width,height:phone?844:900},isMobile:phone,hasTouch:phone})
  const errors = [], assets = []
  page.setDefaultTimeout(6000)
  page.on('pageerror',error=>errors.push(error.message))
  page.on('response',response=>{
    if (response.url()===url+'a-igent.js') assets.push(response.status())
  })
  await page.context().route('**/*',route=>{
    const r=route.request()
    if (r.method()==='GET' && r.url().startsWith(url)) return route.continue()
    errors.push('unexpected request')
    return route.abort()
  })
  const click = locator => phone ? locator.tap() : locator.click()
  const spot = page.locator('[data-aigent=""] .spot')
  async function step(number, target) {
    const i = number + Number(phone)
    await page.getByText(i+' / '+(phone?5:4),{exact:true}).waitFor()
    await spot.waitFor()
    const a = await target.boundingBox(), b = await spot.boundingBox()
    assert.ok(a && b && ['x','y','width','height'].every(k => Math.abs(a[k]-b[k])<2),
      'MAOE '+width+' step '+i+' must highlight its actual control')
  }
  const name = '校园音乐会 '+width
  const idea = '为周五草地音乐会安排乐队与志愿者。'
  await page.goto(url,{waitUntil:'networkidle'})
  assert.deepEqual(assets,[200])
  assert.equal(await page.locator('#paper h1').innerText(),'MAOE 产品构想')
  // The collapsed launcher must not take over MAOE's floating AI button.
  if (phone) await page.locator('#bar .openStudio').tap({trial:true})
  await click(button(page,'新手引导'))
  await click(button(page,'开始引导'))
  if (phone) {
    const open = page.locator('#bar [data-do="side"]')
    await step(0,open)
    await click(open)
  }
  const add = page.locator('#nav [data-do="new"]')
  const field = page.locator('#form [name="name"]')
  const body = page.locator('#form [name="source"]')
  const save = page.locator('#form [type="submit"]')
  await step(1,add)
  await click(add)
  await step(2,field)
  assert.equal(await field.inputValue(),'')
  await field.fill(name)
  await click(button(page,'完成输入'))
  await step(3,body)
  assert.equal(await body.inputValue(),'')
  await body.fill(blank?'   ':idea)
  await click(button(page,'完成输入'))
  await step(4,save)
  assert.equal(await page.getByText('引导已完成',{exact:true}).count(),0)
  await click(save)
  if (blank) {
    await button(page,'重试').waitFor()
    assert.equal(await page.getByText('引导已完成',{exact:true}).count(),0)
    assert.equal(await page.locator(success).count(),0)
    assert.equal(await page.locator('#paper h1').innerText(),'MAOE 产品构想')
    assert.ok(await body.isVisible())
    assert.deepEqual(errors,[])
    await page.close()
    console.log('PASS MAOE whitespace submission kept the form open and never completed the guide')
    return
  }
  await page.getByText('引导已完成',{exact:true}).waitFor()
  assert.equal(await page.locator('#bar .saved').innerText(),'本机已保存')
  assert.equal(await page.locator('#form').isVisible(),false)
  for (let pass=0;pass<2;pass++) {
    if (pass) await page.reload()
    assert.equal(await page.locator('#nav .project b').innerText(),name)
    assert.equal(await page.locator('#paper h1').innerText(),name)
    assert.equal(await page.locator('#part0 h2').innerText(),'项目目标')
    assert.equal(await page.locator(success).innerText(),idea)
  }
  assert.deepEqual(errors,[])
  await page.close()
  console.log('PASS MAOE',width,phone?'5/5':'4/4','real targets, independent input, actual title/body persisted after reload')
}

let server, browser
try {
  console.log('MAOE',revision)
  const original = await prepare()
  const service = await serveMaoe(root)
  server = service.server
  const first = await accept(service.url)
  assert.deepEqual(await accept(service.url),first,'unstable output on second acceptance')
  await reject(service,original.test,first,false)
  await reject(service,original.test,first,true)
  browser = await chromium.launch({executablePath:chrome})
  for (const width of [1440,390]) await follow(browser,service.url,width)
  await follow(browser,service.url,1440,true)
  await cli('detach')
  await cli('remove')
  assert.equal(await read('index.html'),original.html)
  assert.equal(await read('package.json'),original.manifest)
  assert.equal(await readFile(smoke,'utf8'),original.test)
  console.log('PASS MAOE native Python suite, isolated replay, repeat acceptance, detach and remove')
} finally {
  await browser?.close()
  server?.close()
  await rm(work,{recursive:true,force:true})
}
