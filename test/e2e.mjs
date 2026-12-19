// Packaged consumer test. Only the test fixture and generated script are served.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {mkdtemp,writeFile,readFile,access,rm,mkdir} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {chromium} from 'playwright-core'

const work=await mkdtemp(join(tmpdir(),'a-igent-test-'))
const pack=resolve(process.argv[2]||'releases/a-igent-0.2.0.tgz')
const root=join(work,'app')
await mkdir(root)
const path=s=>join(root,s)
const read=s=>readFile(path(s),'utf8')
const exists=async s=>access(path(s)).then(()=>true,()=>false)
const original=`<!doctype html><html lang="zh"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="data:,">
<style>body{font:16px system-ui;margin:18vh 5vw}button,select,input{font:inherit;margin:8px 0;padding:12px;display:block}</style>
</head><body>
<h1>活动报名</h1>
<button>历史活动</button>
<button onclick="document.querySelector('form').hidden=false">参加活动</button>
<form hidden>
<label>昵称<input id="nickname" required></label>
<label>场次<select id="session"><option value="">任选</option><option>周三</option><option>周五</option></select></label>
<button id="submit">确认报名</button>
</form><p id="receipt" hidden>已收到报名</p>
<script>document.querySelector('form').onsubmit=e=>{e.preventDefault();setTimeout(()=>document.getElementById('receipt').hidden=false,120)}</script>
</body></html>`
const requests=[]
const server=createServer(async(req,res)=>{
  const pathname=req.url.split('?')[0]
  requests.push(pathname)
  try{
    if(pathname==='/custom')res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(original)
    else if(pathname==='/a-igent-sdk.js')res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'}).end(await read('node_modules/a-igent/dist/a-igent-sdk.js'))
    else if(pathname==='/')res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(await read('index.html'))
    else if(pathname==='/a-igent.js')res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'}).end(await read('a-igent.js'))
    else res.writeHead(404).end()
  }catch{res.end()}
})
const run=(args,input)=>execFileSync(path('node_modules/.bin/a-igent'),args,{cwd:root,input,encoding:'utf8',stdio:'pipe'}).trim()
let browser
try{
  await writeFile(path('package.json'),'{"name":"local-test","private":true}')
  await writeFile(path('index.html'),original)
  execFileSync('npm',['install','--offline','--cache',join(work,'empty-cache'),'--no-audit','--no-fund','--ignore-scripts','-D',pack],{cwd:root,stdio:'pipe'})
  const pkg='node_modules/a-igent/'
  for(const forbidden of ['legacy','node_modules/gpt-tokenizer','node_modules/esbuild','public','src/browser','test','server.mjs'])
    assert.ok(!await exists(pkg+forbidden),forbidden)
  console.log('PASS offline install from tarball with an empty npm cache')
  assert.match(run(['init']),/SKILL/)
  assert.match(run(['init']),/SKILL/)
  assert.equal(JSON.parse(run(['status'])).installed,false)
  const {main}=await import(pathToFileURL(path(pkg+'bin/a-igent.mjs')))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port+'/?debug=SECRET_QUERY'
  const button=(page,name)=>page.getByRole('button',{name,exact:true})
  const execute=async(page,input)=>{
    await button(page,'参加活动').click()
    await page.locator('#nickname').fill(input)
    await page.locator('#session').selectOption({label:'周三'})
    await button(page,'确认报名').click()
    await page.locator('#receipt').waitFor({state:'visible'})
  }
  const record=['record',url,'--root',root,'--title','报名指引','--intro','填写昵称并选择合适的场次。']
  await main(record,{onReady:async page=>{
    page.setDefaultTimeout(5000)
    await button(page,'取消录制').click()
  }})
  assert.ok(!await exists('.a-igent/guide.json'))
  assert.equal(await read('index.html'),original)
  const recording=await main(record,{onReady:async page=>{
    page.setDefaultTimeout(7000)
    await button(page,'开始录制').click()
    await execute(page,'NO_STORAGE_TEST')
    await button(page,'结束并嵌入').click()
  }})
  assert.match(recording,/已嵌入 4 步/)
  console.log('PASS cancel then real capture:',recording)
  const file='.a-igent/guide.json'
  const source=JSON.parse(await read(file))
  assert.deepEqual(source.steps.map(s=>s.action),['click','input','change','click'])
  assert.equal(source.intro,'填写昵称并选择合适的场次。')
  assert.doesNotMatch(await read(file),/NO_STORAGE_TEST|SECRET_QUERY|周三/)
  assert.equal(JSON.parse(run(['status'])).steps,4)
  await assert.rejects(main(record),/replace/)
  assert.doesNotMatch(await read('a-igent.js'),/__startAigentCapture|开始录制|playwright|__AIGENT_GUIDE__|fetch\(|SECRET_QUERY|NO_STORAGE_TEST/)
  const baked=await read('a-igent.js')
  run(['build'])
  assert.equal(await read('a-igent.js'),baked)
  const lines=run(['brief']).split('\n')
  assert.equal(lines.length,5)
  assert.doesNotMatch(lines.join(' '),/selector|path|nickname|SECRET_QUERY/)
  const reply=[lines[0],'点击「参加活动」打开报名表','填写「昵称」','选择「场次」','点击「确认报名」提交信息'].join('\n')
  run(['apply','-'],reply)
  assert.equal(run(['brief']),'')
  assert.throws(()=>run(['apply','-'],reply))
  run(['build','--wait-for','#receipt'])
  console.log('PASS idempotence, compact patch, stale refusal, no pending copy')
  const options={headless:true}
  if(process.env.AIGENT_CHROME)options.executablePath=process.env.AIGENT_CHROME
  else if(process.platform==='darwin')options.channel='chrome'
  browser=await chromium.launch(options)
  {
    const custom=await browser.newPage()
    custom.setDefaultTimeout(5000)
    const seen=[]
    custom.on('request',r=>seen.push(new URL(r.url()).pathname))
    await custom.goto(new URL('/custom',url).href)
    await custom.evaluate(async()=>{
      const {play,validate}=await import('/a-igent-sdk.js')
      const guide={version:1,title:'报名',steps:[
        {action:'click',selector:'body > button:nth-of-type(2)',label:'参加活动',text:'点击参加活动'}
      ]}
      validate(guide)
      document.querySelector('button').onclick=()=>play(guide,{
        onComplete:()=>document.body.dataset.completed='true'
      })
    })
    assert.equal(await custom.locator('[data-aigent]').count(),0)
    await button(custom,'历史活动').click()
    await custom.locator('.spot').waitFor()
    await button(custom,'参加活动').click()
    await custom.locator('body[data-completed=true] form').waitFor()
    assert.deepEqual(seen,['/custom','/a-igent-sdk.js'])
    await custom.close()
    console.log('PASS standalone browser SDK, custom trigger, no external imports or default launcher')
  }
  for(const width of [1366,390]){
    const page=await browser.newPage({viewport:{width,height:850},isMobile:width===390,hasTouch:width===390})
    page.setDefaultTimeout(5000)
    const errors=[],seen=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>seen.push(new URL(r.url()).pathname))
    await page.goto(url,{waitUntil:'networkidle'})
    const click=loc=>width===390?loc.tap():loc.click()
    await click(button(page,'新手引导'))
    await page.getByText(source.intro).waitFor()
    await click(button(page,'开始引导'))
    const step=async(i,sel)=>{
      const spot=page.locator('.spot')
      await page.getByText(i+' / 4',{exact:true}).waitFor()
      await spot.waitFor()
      const box=await page.locator(sel).boundingBox()
      const mark=await spot.boundingBox()
      assert.ok(['x','y','width','height'].every(k=>Math.abs(box[k]-mark[k])<2),'target '+i)
    }
    await click(button(page,'历史活动'))
    await step(1,'body > button:nth-of-type(2)')
    await click(button(page,'参加活动'))
    await step(2,'#nickname')
    await page.locator('#nickname').fill('访客')
    await click(button(page,'完成输入'))
    await step(3,'#session')
    await page.locator('#session').selectOption({label:'周五'})
    await step(4,'#submit')
    await click(button(page,'确认报名'))
    await page.getByText('引导已完成',{exact:true}).waitFor()
    assert.ok(await page.locator('#receipt').isVisible())
    assert.deepEqual(errors,[])
    assert.deepEqual(seen,['/','/a-igent.js'])
    await page.close()
    console.log('PASS',width,'4/4 matched, wrong click did not advance, delayed success, no other requests')
  }
  await main([...record,'--replace'],{onReady:async page=>{
    page.setDefaultTimeout(5000)
    await button(page,'开始录制').click()
    await execute(page,'SECOND_TEST')
    await button(page,'结束并嵌入').click()
  }})
  assert.equal(run(['brief']),'')
  assert.equal(JSON.parse(await read('.a-igent/guide.previous.json')).steps[3].waitFor,'#receipt')
  assert.equal(JSON.parse(await read(file)).steps[0].text,'点击「参加活动」打开报名表')
  run(['remove'])
  assert.equal(await read('index.html'),original)
  assert.ok(await exists(file)&&!await exists('a-igent.js'))
  console.log('PASS refreshed recording, reuses copy, previous source retained and uninstalled')
} finally {
  await browser?.close()
  server.close()
  await rm(work,{recursive:true,force:true})
}
