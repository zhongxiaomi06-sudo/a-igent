// Developer-only bundle. The test drives the page as usual. No screenshot,
// Playwright trace, form value or DOM snapshot leaves the page.
import {record} from '../sdk/recorder.js'
import {controls, matching, privateNodes, own} from '../sdk/targets.js'
import {visible} from '../sdk/overlay.js'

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

window.__aigentObserve = success => {
  delete window.__aigentObserve
  matching(success) // Validate CSS before the test can change product state.
  let before, problem
  const initial = addressValues()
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
    if ([...initial,...addressValues()].some(value => [step.label,step.selector].some(text =>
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
    return 'passed'
  }
  return {
    check,
    finish() {
      guard.abort()
      const steps = observer.stop()
      const status = check()
      return status === 'passed' ? {status, steps} : {status}
    }
  }
}
