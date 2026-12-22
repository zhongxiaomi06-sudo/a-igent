// Developer-only bundle. The test drives the page as usual. No screenshot,
// Playwright trace, form value or DOM snapshot leaves the page.
import {record} from '../sdk/recorder.js'
import {controls, matching, privateNodes, own, candidates} from '../sdk/targets.js'
import {visible} from '../sdk/overlay.js'
import {checkCSS} from '../sdk/validate.js'

// Check reflected URL data in the browser only. Hash routers can put
// query parameters behind '#', outside location.search.
function addressValues() {
  const hash = location.hash.slice(1)
  const values = [...new URLSearchParams(location.search).values(),hash]
  if (hash) {
    const params = hash.slice(hash.indexOf('?') + 1)
    values.push(...new URLSearchParams(params).values())
    try { values.push(decodeURIComponent(hash)) } catch { /* retain raw fragment */ }
  }
  return values.filter(Boolean)
}

// Compare what the visitor sees, independently of the player's internal state.
function aligned(index,step) {
  const root = document.querySelector('[data-aigent=""]')?.shadowRoot
  const spot = root?.querySelector('.spot')
  const target = candidates(step)[0]
  if (!visible(spot) || !visible(target) || !visible(root.querySelector('.tip'))) return false
  if (!root.querySelector('.head span:last-child')?.textContent.startsWith((index+1)+' / ')) return false
  const actual = spot.getBoundingClientRect(), expected = target.getBoundingClientRect()
  return ['left','top','width','height'].every(key => Math.abs(actual[key]-expected[key]) <= 2)
}

function completed() {
  const restart = document.querySelector('[data-aigent="guide"]')?.shadowRoot?.querySelector('.start')
  return !document.querySelector('[data-aigent=""]') && visible(restart) && restart.textContent === '再来一次'
}

window.__aigentObserve = (success,follow=false,title='') => {
  delete window.__aigentObserve
  checkCSS(success)
  let before, problem
  const initial = addressValues()
  if ([title,success].some(text => /https?:|[?&]\S+=|\S+@\S+|\d{7}|[A-Za-z0-9_-]{32,}|(?:token|secret|password)\s*[:=]/i.test(text)))
    problem = 'private'
  const guard = new AbortController()
  for (const name of ['click','input','change']) {
    window.addEventListener(name, event => {
      if (own(event)) return
      if (event.composedPath().some(node => node.matches?.(privateNodes))) problem = 'private'
      else if (event.composedPath()[0] !== event.target) problem = 'unsupported'
      else if (!event.target.closest?.(controls) && !event.target.closest?.('label')?.control) problem = 'unsupported'
    }, {capture:true, signal:guard.signal})
  }
  window.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing && !event.target.matches?.('textarea,[contenteditable]'))
      problem = 'unsupported'
  }, {capture:true, signal:guard.signal})
  const observer = record({allowLateMarkers:false, onStep(index, step, {unique}) {
    if (!unique) problem = 'ambiguous'
    if (follow && !aligned(index,step)) problem = 'alignment'
    if ([...initial,...addressValues()].some(value => [step.label,step.selector,title,success].some(text =>
      text === value || (value.length >= 3 && text.includes(value))))) problem = 'private'
    if (index >= 300) problem = 'limit'
    // A framework can redraw the previous receipt as a brand-new DOM node.
    // Require an actual transition from absent/hidden to visible at acceptance.
    before = matching(success).some(visible)
  }})
  function check() {
    if (problem) return problem
    if (before === undefined) return 'empty'
    if (before) return 'stale'
    const found = matching(success)
    if (found.length > 1) return 'multiple'
    if (!visible(found[0])) return 'missing'
    if (follow && !completed()) return 'incomplete'
    return 'passed'
  }
  return {
    check,
    async result() {
      const deadline = performance.now()+4000
      while (['missing','incomplete'].includes(check()) && performance.now()<deadline)
        await new Promise(resolve => setTimeout(resolve,40))
      const result = this.finish()
      if (result.steps) result.steps.at(-1).waitFor = success
      return result
    },
    finish() {
      guard.abort()
      const steps = observer.stop()
      const status = check()
      return status === 'passed' ? {status, steps} : {status}
    }
  }
}
