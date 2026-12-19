// Browser acceptance against two pinned public repositories. Nothing is pushed to either host.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {extname, join, resolve, sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import * as y2k from './product-y2k.mjs'
import * as vibe from './product-vibe.mjs'
import {tarball} from '../scripts/release.mjs'
import {checkInstalled} from './installed.mjs'

const pack = tarball(process.argv[2])
const work = await mkdtemp(join(tmpdir(),'a-igent-products-'))
const hosts = [
  {name:'y2k-loop-lab', ref:'d82c6386bd51e05626df86b4a4d93e55cb7cbb7a', base:'/',
    fixture:'build', app:y2k, result:'.result-panel', actions:Array(6).fill('click')},
  {name:'vibe_ppt_zxm12138', ref:'fb9441f42730986667506185574c35a5d5ffba0a', base:'/vibe_ppt_zxm12138/',
    fixture:'vibe', app:vibe, result:'.workspace-textarea', actions:['click','input','click']}
]
const button=(p,name)=>p.getByRole('button',{name,exact:true})
const npm=(cwd,...args)=>execFileSync('npm',[...args,'--no-fund','--no-audit'],{cwd,stdio:'inherit'})
const authorText='AIGENT_PRIVATE_DEMO_500'
const visitorText='春季运动会的安排'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml',
  '.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'}

async function prepare({name,ref,fixture}) {
  const root=join(work,name)
  if (process.env.AIGENT_FIXTURES) {
    // Local development shortcut. CI always downloads the exact public snapshots.
    await cp(join(resolve(process.env.AIGENT_FIXTURES),fixture),root,{recursive:true,
      filter:source=>!['.git','node_modules','dist'].includes(source.split(sep).at(-1))})
  } else {
    await mkdir(root)
    const archive=join(work,name+'.tgz')
    execFileSync('curl',['--fail','--silent','--show-error','--max-time','60','--retry','2',
      'https://codeload.github.com/zhongxiaomi06-sudo/'+name+'/tar.gz/'+ref,'-o',archive])
    execFileSync('tar',['-xzf',archive,'--strip-components=1','-C',root])
    if (fixture==='build') return join(root,'build')
  }
  return root
}

// Restrict requests to built assets and isolate remote fonts/analytics.
async function serve(dir,base) {
  const server=createServer(async(req,res)=>{
    const path=new URL(req.url,'http://127.0.0.1').pathname
    const file=resolve(dir,path.slice(base.length)||'index.html')
    const type=types[extname(file)]
    if(!path.startsWith(base)||!file.startsWith(dir+sep)||!type) return res.writeHead(404).end()
    try {
      const data=await readFile(file)
      res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'self' data: blob:; style-src 'self' 'unsafe-inline'"}).end(data)
    } catch { res.writeHead(404).end() }
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return {url:'http://127.0.0.1:'+server.address().port+base,server}
}

async function exercise(page,{app,actions},playback) {
  page.setDefaultTimeout(9000)
  const text=playback ? visitorText : authorText
  for (const [i,getTarget] of app.steps.entries()) {
    const target=getTarget(page)
    await target.waitFor()
    if(playback) {
      const guide=page.getByRole('region',{name:'操作引导',exact:true})
      await guide.getByText((i+1)+' / '+actions.length,{exact:true}).waitFor()
      // The host may be in a transition. Wait for the real control and marker to align.
      const spot=page.locator('[data-aigent] .spot')
      await spot.waitFor()
      await page.waitForFunction(([node,marker])=>{
        const a=node.getBoundingClientRect(), b=marker.getBoundingClientRect()
        return a.width>0 && a.height>0 && ['x','y','width','height'].every(k=>Math.abs(a[k]-b[k])<2)
      },[await target.elementHandle(),await spot.elementHandle()])
    }
    if(actions[i]==='input') {
      await target.fill(text)
      if(playback) await button(page,'完成输入').click()
      else await target.blur()
    } else if(playback && page.viewportSize().width===390) await target.tap()
    else await target.click()
  }
  await app.verify(page,text)
}

async function testSite(site,main,browser) {
  const {name,ref,base,actions,result}=site
  console.log('Testing',name,ref)
  const root=await prepare(site)
  const read=file=>readFile(join(root,file),'utf8')
  const before=await read('index.html')
  const vite=site.app===vibe
  const build=()=>{ if(vite) npm(root,'run','build') }
  if(vite) npm(root,'ci','--include=dev','--include=optional','--ignore-scripts')
  build()
  const {server,url}=await serve(vite?join(root,'dist'):root,base)
  try {
    await main(['record',url,'--root',root,'--title',name,'--wait-for',result],{onReady:async page=>{
      page.setDefaultTimeout(9000)
      await button(page,'开始录制').click()
      await exercise(page,site,false)
      await button(page,'结束并嵌入').click()
    }})
    const source=await read('.a-igent/guide.json')
    const steps=JSON.parse(source).steps
    assert.deepEqual(steps.map(step=>step.action),actions)
    const js=await read(vite?'public/a-igent.js':'a-igent.js')
    assert.ok(!source.includes(authorText)&&!js.includes(authorText))
    assert.doesNotMatch(js,/__startAigentCapture|开始录制|playwright|__AIGENT_GUIDE__|fetch\(/)
    build()
    for(const width of [1366,390]) {
      const page=await browser.newPage({viewport:{width,height:880},isMobile:width===390,hasTouch:width===390})
      const errors=[],assets=[]
      page.setDefaultTimeout(9000)
      page.on('pageerror',e=>errors.push(e.message))
      page.on('response',r=>{ if(r.url().endsWith('/a-igent.js')) assets.push([r.url(),r.status()]) })
      await page.goto(url)
      await button(page,'新手引导').click()
      await button(page,'开始引导').click()
      await exercise(page,site,true)
      await page.getByText('引导已完成',{exact:true}).waitFor()
      assert.deepEqual(assets,[[url+'a-igent.js',200]])
      assert.deepEqual(errors,[])
      await page.close()
      console.log('PASS',name,width,actions.length+'/'+actions.length,'targets and business result')
    }
    await main(['remove','--root',root])
    assert.equal(await read('index.html'),before)
    await assert.rejects(read(vite?'public/a-igent.js':'a-igent.js'),{code:'ENOENT'})
    console.log('PASS',name,'removed, original entry restored')
  } finally { server.close() }
}

let browser
try {
  await writeFile(join(work,'package.json'),'{"name":"consumer","private":true}')
  npm(work,'install','--offline','--cache',join(work,'empty-cache'),'--ignore-scripts','-D',pack)
  checkInstalled(join(work,'node_modules/a-igent'))
  const {main}=await import(pathToFileURL(join(work,'node_modules/a-igent/bin/a-igent.mjs')))
  const options={headless:true}
  if(process.env.AIGENT_CHROME) options.executablePath=process.env.AIGENT_CHROME
  else if(process.platform==='darwin') options.channel='chrome'
  browser=await chromium.launch(options)
  for(const site of hosts) await testSite(site,main,browser)
} finally {
  await browser?.close()
  await rm(work,{recursive:true,force:true})
}
