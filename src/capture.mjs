import { readFile, access } from 'node:fs/promises'
import { homedir } from 'node:os'
import { resolve } from 'node:path'

export function localAddress(value) {
  let url
  try { url = new URL(value) } catch { throw Error('请指定本地开发地址，如 http://localhost:5173/') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw Error('录制只允许无凭据的 localhost 或回环开发地址。')
  }
  return url
}

export async function executable(chromium) {
  const paths = process.env.AIGENT_CHROME ? [process.env.AIGENT_CHROME] : [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    resolve(homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    ...[process.env.PROGRAMFILES, process.env.LOCALAPPDATA].filter(Boolean)
      .map(base => resolve(base, 'Google/Chrome/Application/chrome.exe')),
    chromium.executablePath()
  ]
  for (const path of paths) {
    try { await access(path); return path } catch { /* try next local browser */ }
  }
  throw Error('未找到本机 Chrome 或 Chromium，请用 AIGENT_CHROME 指定浏览器可执行文件。')
}

export async function capture(address, { onReady, signal } = {}) {
  const url = localAddress(address)
  const script = await readFile(new URL('../dist/author.js', import.meta.url), 'utf8')
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch({
    headless: !!onReady, executablePath: await executable(chromium),
    handleSIGINT: false, handleSIGTERM: false
  })
  const close = () => browser.close().catch(() => {})
  signal?.addEventListener('abort', close, {once:true})
  try {
    if (signal?.aborted) return null
    const page = await browser.newPage({ viewport:null, acceptDownloads:false })
    // Do not follow a server redirect to an external sign-in page.
    await page.route('**/*', route => {
      const request = route.request()
      if (request.isNavigationRequest() && request.frame() === page.mainFrame() &&
          new URL(request.url()).origin !== url.origin) return route.abort()
      return route.continue()
    })
    let response
    try { response = await page.goto(url.href,{waitUntil:'load',timeout:30_000}) }
    catch { throw Error('无法打开目标页，请确认开发服务已启动且没有跨站重定向。') }
    if (!response?.ok() || new URL(page.url()).origin !== url.origin)
      throw Error('开发页面响应异常，未开始录制。')
    // Inject into this one document. No server port, extension or privileged page binding.
    const pending = page.evaluate(script + '\n;window.__startAigentCapture()')
      .catch(error => {
        if (page.isClosed() || !browser.isConnected() || signal?.aborted) return { cancelled:true }
        if (/context was destroyed|navigation/i.test(error.message))
          return { error:'页面发生整页跳转，本次未写入。请从目标页面开始或分段演示。' }
        return {error:'无法注入录制器，请检查页面环境。'}
      })
    if (onReady) await onReady(page)
    const result = await pending
    if (signal?.aborted || result?.cancelled) return null
    if (result?.error) throw Error(String(result.error).slice(0,220))
    if (!Array.isArray(result?.steps)) throw Error('未收到有效录制。')
    return result.steps
  } catch (err) {
    if (signal?.aborted || !browser.isConnected()) return null
    throw err
  } finally {
    signal?.removeEventListener('abort',close)
    await close()
  }
}
