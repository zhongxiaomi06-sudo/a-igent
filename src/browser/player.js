import { play } from '../sdk/player.js'
import { button, element, stepsFor } from '../sdk/overlay.js'
import { interactive } from '../sdk/targets.js'

// This file is compiled separately. The only host data is the generated guide.
const guide = __AIGENT_GUIDE__
function mount() {
  if (document.querySelector('[data-aigent="guide"]')) return
  const host = document.createElement('div')
  host.setAttribute('data-aigent','guide')
  const root = host.attachShadow({mode:'open'})
  const css = document.createElement('style')
  css.textContent = /* css */ `
    :host{all:initial!important;position:fixed!important;right:16px!important;bottom:max(16px,env(safe-area-inset-bottom))!important;z-index:2147483646!important;display:block!important;color:#242437!important;font:14px/1.55 system-ui,sans-serif!important;pointer-events:none!important}
    button,section{pointer-events:auto}
    :host([hidden]),[hidden]{display:none!important}
    button{font:inherit;font-weight:600;cursor:pointer;border:0;background:#6049e9;color:#fff;padding:11px 16px;border-radius:12px}
    button:hover{background:#5036da}button:focus-visible{outline:3px solid #bdb3ff;outline-offset:2px}
    .open{border-radius:26px;box-shadow:0 4px 18px #33297230}
    section{border-radius:16px;background:white;box-shadow:0 8px 40px #29234024;border:1px solid #e7e6ee;padding:19px;width:min(254px,calc(100vw - 76px));overflow-wrap:anywhere;max-height:75dvh;overflow:auto}
    span{color:#6049e9;font-weight:600;font-size:13px}
    h2{font-size:17px;margin:11px 0 5px}p{color:#626178;margin:0 0 16px;white-space:pre-wrap}
    .close{float:right;background:transparent;color:#797889;margin:-10px -9px 0 0;padding:5px 11px;font-size:20px}
    .start{width:100%}`
  const open=button('?  新手引导',null,'open')
  const panel=element('section','')
  const close=button('×',null,'close')
  const title=element('h2','',guide.title)
  const info=element('p','')
  const state=element('span','')
  const start=button('开始引导',null,'start')
  open.setAttribute('aria-label','新手引导')
  panel.setAttribute('aria-label','新手引导')
  panel.hidden=true
  panel.append(close,state,title,info,start)
  root.append(css,open,panel)
  function show(heading,text,button) {
    host.hidden=false
    open.hidden=true
    panel.hidden=false
    state.textContent=heading
    info.textContent=text
    start.textContent=button
  }
  function collapse(){
    panel.hidden=true
    open.hidden=false
    host.hidden=false
    dock()
  }
  // Move just the launcher. Its original footprint must pass clicks through.
  function dock(){
    if(open.hidden || host.hidden)return
    const {right,top,height}=host.getBoundingClientRect()
    let lift=0
    while(lift<120 && top>lift+68 &&
      [22,70].some(x=>document.elementsFromPoint(right-x,top+height/2-lift).some(el=>el.matches(interactive)))) lift+=60
    open.style.transform='translateY(-'+lift+'px)'
  }
  open.onclick=()=>{
    show('操作引导 · '+stepsFor(guide).length+' 步',guide.intro||'跟随高亮完成操作。你可以随时退出。','开始引导')
    start.focus({preventScroll:true})
  }
  close.onclick=()=>{collapse();open.focus({preventScroll:true})}
  root.addEventListener('keydown',e=>{if(e.key==='Escape')close.click()})
  start.onclick=()=>{
    host.hidden=true
    try {
      play(guide,{
        onComplete:()=>show('引导已完成','已走完所有步骤。','再来一次'),
        onExit:collapse
      })
    } catch {
      show('暂时无法开始','请检查引导配置。','重试')
    }
  }
  document.body.appendChild(host)
  addEventListener('resize',dock)
  dock()
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true})
else mount()
