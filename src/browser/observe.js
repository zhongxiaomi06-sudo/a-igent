// Developer-only bundle. The test drives the page as usual. No screenshot,
// Playwright trace, form value or DOM snapshot leaves the page.
import {record} from '../sdk/recorder.js'
import {controls, matching, privateNodes, own} from '../sdk/targets.js'
import {visible} from '../sdk/overlay.js'

window.__aigentObserve = success => {
  delete window.__aigentObserve
  matching(success) // Validate CSS before the test can change product state.
  let before, problem
  // Compare only in this page. A site may echo an initial query parameter
  // into a button label before the mutation guard starts observing changes.
  const query = [...new URLSearchParams(location.search).values()].filter(Boolean)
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
    if (query.some(value => [step.label,step.selector].some(text =>
      text === value || (value.length >= 3 && text.includes(value))))) problem = 'private'
    if (index >= 300) problem = 'limit'
    before = new Set(matching(success).filter(visible))
  }})
  function check() {
    if (problem) return problem
    if (!before) return 'empty'
    const found = matching(success)
    if (found.length > 1) return 'multiple'
    if (!visible(found[0])) return 'missing'
    if (before.has(found[0])) return 'stale'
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
