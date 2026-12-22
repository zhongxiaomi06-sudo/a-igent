// Playwright Test owns the page, fixtures, assertions and the final suite exit code.
import {test as base, expect} from '@playwright/test'
import {createHash,randomUUID} from 'node:crypto'
import {readFile,writeFile,unlink} from 'node:fs/promises'
import {join,relative} from 'node:path'
import {localAddress} from './capture.mjs'

export {expect}

function locationOf(page) {
  if (page.context().pages().length !== 1) throw Error('引导只支持单页验收。')
  const {origin,pathname}=localAddress(page.url())
  return origin+pathname
}

async function startGuide(page) {
  const launcher=page.locator('[data-aigent="guide"]')
  await launcher.locator('.open').click({timeout:4500})
  const request=(await page.requests()).findLast(req=>{
    const url=new URL(req.url())
    return req.resourceType()==='script' && url.origin===new URL(page.url()).origin &&
      url.pathname.endsWith('/a-igent.js')
  })
  const response=await request?.response()
  if (!response?.ok() || createHash('sha256').update(await response.body()).digest('hex')!==process.env.AIGENT_ASSET)
    throw Error('未加载本次生成的引导。')
  await launcher.locator('.start').click({timeout:4500})
  await page.locator('[data-aigent=""] .spot').waitFor({state:'visible',timeout:4000})
}

export const test=base.extend({
  guide: async ({page},use,info)=>{
    const reports=process.env.AIGENT_REPORTS
    if (!reports) return use(async () => {})
    const follow=process.env.AIGENT_PHASE==='replay'
    const id=join(reports,randomUUID())
    let observer,start
    await use(async success=>{
      // An exception, a skip after guide(), or an interrupted worker must
      // invalidate the suite even if another viewport produced a valid report.
      await writeFile(id+'.pending','',{flag:'wx',mode:0o600})
      if (observer || info.retry || info.expectedStatus!=='passed')
        throw Error('请在可重复、预期通过的单个用例中标记一次 guide。')
      start=locationOf(page)
      await page.evaluate(await readFile(new URL('../dist/observe.js',import.meta.url),'utf8'))
      observer=await page.evaluateHandle(args=>window.__aigentObserve(...args),[success,follow,info.title])
      if (follow) await startGuide(page)
    })
    if (!observer || info.status!=='passed') return
    if (locationOf(page)!==start) throw Error('引导期间不能离开任务页面。')
    const {status,steps}=await observer.evaluate(handle=>handle.result())
    if (status!=='passed') throw Error('引导验收未通过 · '+status)
    const report={title:info.title,width:page.viewportSize()?.width,steps,
      file:relative(info.config.rootDir,info.file),titles:info.titlePath.slice(1),project:info.project.name}
    await writeFile(id+'.json',JSON.stringify(report),{flag:'wx',mode:0o600})
    await unlink(id+'.pending')
  }
})
