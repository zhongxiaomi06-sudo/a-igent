import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdir,mkdtemp,readdir,rm,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {delimiter,join,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {isDeepStrictEqual} from 'node:util'
import {commandKind} from './setup.mjs'
import {openingStep} from './acceptance.mjs'
import {read,parse} from './files.mjs'
import {validate} from './sdk/validate.js'

async function command(root,argv,kind,work,selected) {
  if (kind==='python') return argv
  // Use the host's Playwright version, configuration, fixtures and webServer.
  const cli=createRequire(join(root,'package.json')).resolve('@playwright/test/cli')
  const args=[process.execPath,cli,...argv.slice(1),'--forbid-only','--fail-on-flaky-tests']
  if (selected) {
    // Select the exact projects and tests even when several are declared
    // on one source line. Keep the original suite's reports intact.
    const list=join(work,'tests.txt')
    const lines=selected.map(({project,file,titles})=>['['+project+']',file,...titles].join(' › '))
    await writeFile(list,lines.join('\n'),{flag:'wx',mode:0o600})
    args.push('--test-list',list,'--reporter=line','--output',join(work,'artifacts'))
  }
  return args
}

function execute([program,...args],cwd,env,signal) {
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const child=spawn(program,args,{cwd,env,stdio:'inherit'})
    let timer
    const abort=()=>{
      child.kill('SIGTERM')
      timer=setTimeout(()=>child.kill('SIGKILL'),5000)
      timer.unref()
    }
    signal.addEventListener('abort',abort,{once:true})
    child.once('error',reject)
    child.once('close',code=>{
      clearTimeout(timer)
      signal.removeEventListener('abort',abort)
      if (signal.aborted) reject(Error('验收取消或超时。'))
      else if (code!==0) reject(Error(env.AIGENT_PHASE==='capture'?'产品验收未通过。':'引导复验未通过，已停止更新。'))
      else resolve()
    })
  })
}

async function reports(dir,kind) {
  const names=await readdir(dir)
  if (names.some(name=>name.endsWith('.pending'))) throw Error('标记的任务未完整通过，无法生成引导。')
  if (!names.length) throw Error('未发现通过的引导任务，请在原验收用例中标记 guide。')
  if (names.length>2) throw Error('一次仅支持一个任务的一个或两个宽度。')
  const rows=[]
  for (const name of names) {
    if (!/^[a-f0-9-]+\.json$/.test(name)) throw Error('验收报告文件异常。')
    const row=parse(await read(dir,name),'验收报告')
    const {title,steps,width,file,project,titles}=row
    validate({version:1,title,steps})
    if (!steps.at(-1).waitFor || !Number.isSafeInteger(width) || width<1)
      throw Error('缺少验收结果条件或浏览器视口宽度。')
    if (kind==='playwright') {
      if (!Array.isArray(titles) || titles.at(-1)!==title || !file || typeof project!=='string' ||
          [file,...titles,project].some(v=>typeof v!=='string' || /[\r\n›]/.test(v) || v.trim()!==v) ||
          isAbsolute(file) || /(^|[\\/])\.\.([\\/]|$)/.test(file))
        throw Error('无法定位原 Playwright 用例。')
    }
    rows.push(row)
  }
  rows.sort((a,b)=>b.width-a.width)
  const [a,b]=rows
  if (b && (a.title!==b.title || a.file!==b.file || !isDeepStrictEqual(a.titles,b.titles) || a.width===b.width))
    throw Error('一次只标记一条任务，每个宽度限一次。')
  return rows
}

export async function runSuite(root,argv,{signal=new AbortController().signal},publish) {
  const kind=commandKind(argv)
  async function phase(js,selected) {
    const work=await mkdtemp(join(tmpdir(),'a-igent-'))
    const dir=join(work,'reports')
    try {
      await mkdir(dir)
      const env={...process.env,AIGENT_REPORTS:dir,AIGENT_PHASE:selected?'replay':'capture',
        AIGENT_ASSET:selected?createHash('sha256').update(js).digest('hex'):''}
      if (kind==='python') {
        const lib=fileURLToPath(new URL('../python',import.meta.url))
        env.PYTHONPATH=[lib,env.PYTHONPATH].filter(Boolean).join(delimiter)
        env.PYTHONDONTWRITEBYTECODE='1'
        env.PYTHONOPTIMIZE='' // Never strip the host suite's business assertions.
      }
      const args=await command(root,argv,kind,work,selected)
      await execute(args,root,env,signal)
      const result=await reports(dir,kind)
      signal.throwIfAborted()
      return result
    } finally {
      await rm(work,{recursive:true,force:true})
    }
  }

  // No project writes until the entire original process (including teardown) succeeds.
  const first=await phase()
  const [main,compact]=first
  const {title,steps}=main
  const reveal=compact && openingStep(steps,compact.steps)
  return publish({title,steps,reveal},async js=>{
    const second=await phase(js,first)
    if (!isDeepStrictEqual(first,second)) throw Error('两次验收路径不一致，停止更新。')
  })
}
