import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'
import {file, read} from './files.mjs'
import {executable, localAddress} from './capture.mjs'
import {checkCSS} from './sdk/validate.js'

const spec = 'tests/acceptance.mjs'
const reasons = {
  empty:'验收未操作可跟随的控件。',
  private:'路径包含私密或忽略的控件，无法生成完整引导。',
  unsupported:'该操作没有可跟随的控件，请使用明确的按钮并避免按键提交。',
  ambiguous:'验收控件不能唯一定位，请提供稳定的 data-guide-id 或控件名。',
  limit:'单条验收路径超过 300 步。',
  multiple:'业务结果不唯一，请缩小 success 范围。',
  missing:'未看到可见的业务结果，请检查 success。',
  stale:'最后一步之前已存在相同的结果，无法证明操作成功。'
}

async function scenario(root) {
  if (await read(root,spec) === null) {
    throw Error('缺少 tests/acceptance.mjs。请让 Codex 根据当前功能补一个浏览器验收用例，参见 AGENTS.md。')
  }
  // This is executable project code, just like the rest of the test suite.
  const path = pathToFileURL(await file(root,spec))
  path.search = String(Date.now())
  const test = await import(path.href).catch(() => { throw Error('无法载入 '+spec+'，请检查其语法及依赖。') })
  const {default:run, success, title, narrow} = test
  if (typeof run !== 'function' || typeof success !== 'string' || !success.trim())
    throw Error(spec+' 需要默认导出浏览器测试函数和具名 success 结果选择器。')
  const url = localAddress(process.env.AIGENT_URL || test.url)
  checkCSS(success)
  if (title !== undefined && (typeof title !== 'string' || !title.trim() || title.length>160))
    throw Error('title 需要 1 至 160 字的任务名。')
  if (narrow !== undefined && (!Number.isInteger(narrow) || narrow<320 || narrow>1024))
    throw Error('narrow 应为 320 至 1024 的整数宽度。')
  return {run,success,url,title,narrow}
}

async function open(browser, url, expected, width=1440) {
  const page = await browser.newPage({
    viewport:{width,height:width<768?844:900}, serviceWorkers:'block', acceptDownloads:false
  })
  page.setDefaultTimeout(10_000)
  await page.context().route('**/*', route => {
    const request = route.request()
    return new URL(request.url()).origin === url.origin ? route.continue() : route.abort()
  })
  let loaded
  if (expected) {
    page.on('response', response => {
      if (response.request().resourceType() === 'script' && response.ok() &&
          new URL(response.url()).pathname.endsWith('/a-igent.js')) {
        loaded = response.body().then(body => body.equals(Buffer.from(expected)), () => false)
      }
    })
  }
  const response = await page.goto(url.href,{waitUntil:'load'})
  if (!response?.ok() || new URL(page.url()).origin !== url.origin) throw Error()
  if (expected) {
    const launcher = page.locator('[data-aigent="guide"]')
    await launcher.locator('.open').click({timeout:4500})
    if (!await loaded) throw Error()
    await launcher.locator('.start').click({timeout:4500})
    // Exercise only the guide UI. Never click a product control on this visit.
    await page.locator('[data-aigent=""] .spot').waitFor({state:'visible',timeout:4000})
  }
  return page
}

// A second run is opt-in. Only merge a proven single opening click followed
// by the exact same controls and business condition. Never infer a breakpoint.
export function openingStep(steps, compact) {
  if (isDeepStrictEqual(compact,steps)) return
  if (compact[0]?.action==='click' && isDeepStrictEqual(compact.slice(1),steps)) return compact[0]
  throw Error('窄屏验收与主路径不一致。仅支持多一次展开操作，已保留原引导。')
}

async function exercise(page,{run,success}) {
  const source = await readFile(new URL('../dist/observe.js',import.meta.url),'utf8')
  await page.evaluate(source)
  const observation = await page.evaluateHandle(css => window.__aigentObserve(css),success)
    .catch(() => { throw Error('无法启动验收观察，请检查 success 是否为合法的 CSS 选择器。') })
  let timeout
  try {
    const deadline = new Promise((_,reject) => { timeout = setTimeout(reject,60_000) })
    const value = await Promise.race([run(page),deadline])
    if (value === false) throw Error()
  } catch {
    // Playwright call logs and assertion messages can include synthetic input or URLs.
    throw Error('浏览器用例失败或超时。请单独检查 '+spec+' 的动作与业务断言。')
  } finally {
    clearTimeout(timeout)
  }
  if (page.context().pages().length !== 1) throw Error('只支持单页面验收，请拆分多窗口流程。')
  const report = await observation.evaluate(async observer => {
    const end = performance.now() + 3500
    while (observer.check() === 'missing' && performance.now() < end)
      await new Promise(resolve => setTimeout(resolve,50))
    return observer.finish()
  }).catch(() => { throw Error('验收页面已关闭、整页跳转或重新加载。请使用单文档路径。') })
  if (report.status !== 'passed') throw Error(reasons[report.status] || '验收未通过。')
  report.steps.at(-1).waitFor = success
  return report.steps
}

// Keep the browser open through the transaction. A fresh context must receive
// the exact generated asset from the real application before the write commits.
export async function runAcceptance(root, {signal}, publish) {
  const test = await scenario(root)
  const {chromium} = await import('playwright-core')
  const browser = await chromium.launch({
    headless:true,executablePath:await executable(chromium),handleSIGINT:false,handleSIGTERM:false
  })
  const close = () => browser.close().catch(() => {})
  signal?.addEventListener('abort',close,{once:true})
  try {
    signal?.throwIfAborted()
    async function visit(width) {
      const page = await open(browser,test.url,undefined,width).catch(() => {
        throw Error('无法打开验收页，请检查本机服务与 AIGENT_URL。')
      })
      const steps = await exercise(page,test)
      await page.close()
      return steps
    }
    const steps = await visit()
    const reveal = test.narrow && openingStep(steps,await visit(test.narrow))
    signal?.throwIfAborted()
    return await publish({steps,title:test.title,reveal},async js => {
      for (const width of [1440,...(test.narrow ? [test.narrow] : [])]) {
        await open(browser,test.url,js,width).catch(() => {
          throw Error('新访客未能加载本次引导或定位首个控件（'+width+' px）。请检查资源白名单、缓存、页面入口和内容安全策略。')
        })
      }
      signal?.throwIfAborted()
    })
  } finally {
    signal?.removeEventListener('abort',close)
    await close()
  }
}
