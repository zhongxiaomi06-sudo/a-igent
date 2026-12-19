import { record } from '../sdk/recorder.js'
import { validate } from '../sdk/player.js'

// The CLI injects this expression into a fresh, local development page only.
// Resolve a single value back to Playwright. No network listener or project write API.
window.__startAigentCapture = () => new Promise(resolve => {
  delete window.__startAigentCapture
  const host = document.createElement('div')
  // A second recording should not be obstructed by the previously installed guide.
  const launcher = document.querySelector('[data-aigent="guide"]')
  if (launcher) launcher.hidden = true
  host.setAttribute('data-aigent', 'author')
  const root = host.attachShadow({mode:'open'})
  const style = document.createElement('style')
  style.textContent = `
    :host{all:initial!important;position:fixed!important;display:block!important;right:12px!important;bottom:14px!important;z-index:2147483647!important}
    :host([data-top]){bottom:auto!important;top:12px!important}
    section{box-sizing:border-box;display:flex;align-items:center;gap:9px;background:#212130;padding:7px;border-radius:13px;color:white;box-shadow:0 3px 18px #14122938;font:14px/1.4 system-ui,sans-serif;max-width:calc(100vw - 24px);flex-wrap:wrap}
    span{margin:0 4px}button{border:0;border-radius:8px;font:inherit;cursor:pointer;padding:9px;background:#383847;color:white}
    .main{background:#7058eb;color:white;font-weight:600}
    [data-rec] .main{background:#fff;color:#20202e}
    [data-rec] span::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:#ff6767;margin-right:6px}
    button:focus-visible{outline:2px solid #cfc6ff}`
  const tray = document.createElement('section')
  const status = document.createElement('span')
  status.textContent = 'a-igent'
  status.setAttribute('role','status')
  function button(text, label, action) {
    const el = document.createElement('button')
    el.type = 'button'
    el.textContent = text
    el.title = label
    el.setAttribute('aria-label',label)
    el.onclick = action
    return el
  }
  let session, ambiguous = [], finished = false
  const end = value => {
    if (finished) return
    finished = true
    session?.stop()
    window.removeEventListener('keydown', shortcut, true)
    host.remove()
    resolve(value)
  }
  function toggle() {
    if (!session) {
      tray.dataset.rec = ''
      status.textContent = '0 步'
      main.textContent = '结束并嵌入'
      main.setAttribute('aria-label',main.textContent)
      main.title = 'Alt + Shift + R'
      session = record({ onStep(index, step, match) {
        if (match?.unique === false) ambiguous.push(index + 1)
        status.textContent = (index + 1) + ' 步' + (ambiguous.length ? ' · 定位待确认' : '')
      } })
      return
    }
    const steps = session.stop()
    session = null
    if (!steps.length) return end({cancelled:true})
    if (ambiguous.length) return end({error:'第 ' + ambiguous.join('、') + ' 步定位不唯一，请加稳定的 data-guide-id 后重录。'})
    try { validate({version:1,title:'引导',steps}) }
    catch (err) { return end({error:err.message}) }
    end({steps})
  }
  function shortcut(e) {
    if (e.altKey && e.shiftKey && e.code==='KeyR' && !e.repeat) {
      e.preventDefault()
      e.stopImmediatePropagation()
      toggle()
    }
  }
  const main = button('开始录制','开始录制',toggle)
  main.className='main'
  const move = button('↕','移动录制条',()=>host.toggleAttribute('data-top'))
  const cancel = button('×','取消录制',()=>end({cancelled:true}))
  tray.append(move,status,main,cancel)
  root.append(style,tray)
  document.documentElement.append(host)
  window.addEventListener('keydown',shortcut,true)
})
