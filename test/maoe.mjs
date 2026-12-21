import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {copyFile,mkdir,mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {chromium} from 'playwright-core'
import {executable} from '../src/capture.mjs'
import {tarball} from '../scripts/release.mjs'
import {checkInstalled} from './installed.mjs'
import {serveMaoe} from './maoe-server.mjs'
import {success} from './fixtures/maoe.acceptance.mjs'

const revision = '8734838ea8362d0ec5ba737e62b0764d444ce05d'
const exec = promisify(execFile)
const work = await mkdtemp(join(tmpdir(),'aigent-maoe-'))
const root = join(work,'web')
const read = name => readFile(join(root,name),'utf8')
const button = (page,name) => page.getByRole('button',{name,exact:true})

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
  const original = await read('index.html')
  await exec('npm',['install','--no-audit','--no-fund','--ignore-scripts','--prefer-offline',
    '-D',tarball(process.argv[2])],{cwd:root,timeout:90_000})
  checkInstalled(join(root,'node_modules/a-igent'))
  await exec('node_modules/.bin/a-igent',['init'],{cwd:root})
  assert.match(await read('AGENTS.md'),/npm run acceptance/)
  await mkdir(join(root,'tests'))
  // Ordinary product acceptance written by Codex from MAOE's existing new-project scenario.
  await copyFile(new URL('./fixtures/maoe.acceptance.mjs',import.meta.url),join(root,'tests/acceptance.mjs'))
  return original
}

async function accept(url) {
  const {stdout} = await exec('npm',['run','acceptance'],{
    cwd:root,env:{...process.env,AIGENT_URL:url},timeout:90_000
  })
  console.log(stdout.trim().split('\n').at(-1))
  const source = await read('.a-igent/guide.json')
  const bundle = await read('a-igent.js')
  assert.doesNotMatch(source+bundle,/校园旧书交换角|按课程查找闲置教材|__aigentObserve|开始录制|playwright-core/)
  const guide = JSON.parse(source)
  assert.equal(guide.reveal.label,'打开项目栏')
  assert.deepEqual(guide.steps.map(step=>step.action),['click','input','input','click'])
  assert.equal(guide.steps.at(-1).waitFor,success)
  assert.equal((await read('index.html')).split('a-igent.js').length,2)
  return {source,bundle}
}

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
  for (let pass=0;pass<2;pass++) {
    if (pass) await page.reload()
    assert.equal(await page.locator('#paper h1').innerText(),name)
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
  browser = await chromium.launch({executablePath:await executable(chromium)})
  for (const width of [1440,390]) await follow(browser,service.url,width)
  await follow(browser,service.url,1440,true)
  const cli = command => exec('node_modules/.bin/a-igent',[command],{cwd:root})
  await cli('detach')
  await cli('remove')
  assert.equal(await read('index.html'),original)
  assert.equal(JSON.parse(await read('package.json')).scripts,undefined)
  console.log('PASS MAOE repeat acceptance, no manual recording, detach and remove')
} finally {
  await browser?.close()
  server?.close()
  await rm(work,{recursive:true,force:true})
}
