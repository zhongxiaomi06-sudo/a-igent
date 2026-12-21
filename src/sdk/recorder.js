import { actions, controls, interactive, privateNodes, matching, own, labelOf, actionOf, candidates } from './targets.js';

let active;

function selectorOf(node, stable) {
  for (const attr of ['data-guide-id', 'id', 'data-testid', 'name']) {
    if (!stable(node, attr)) continue;
    const raw = node.getAttribute(attr);
    if (raw && /^[\p{L}\p{N}_:.-]{1,80}$/u.test(raw) && !/\d{7}|[A-Za-z0-9_-]{32,}/.test(raw)) {
      if (attr === 'id') return '#' + CSS.escape(raw);
      if (attr === 'name' && matching(node.localName + '[name="' + raw + '"]').length > 1) continue;
      return (attr === 'name' ? node.localName : '') + '[' + attr + '="' + raw + '"]';
    }
  }
  // Avoid nth-child guesses. If the DOM cannot identify a single control, playback will pause.
  const owner = node.parentElement?.closest('[data-guide-id],[id]');
  const base = node.localName;
  if (owner) {
    const scope = selectorOf(owner, stable);
    if ((scope + ' ' + base).length <= 512 && matching(scope + ' ' + base).length === 1) return scope + ' ' + base;
  }
  if (!stable(node, 'class')) return base;
  const classes = [...node.classList].filter(c => /^[A-Za-z_-][\w-]{0,30}$/.test(c));
  for (const cls of classes) {
    const sel = base + '.' + CSS.escape(cls);
    if (matching(sel).length === 1) return sel;
  }
  return base;
}

function controlOf(event) {
  if (own(event) || !(event.target instanceof Element) || event.target.closest(privateNodes)) return null;
  const el = event.target.closest(interactive + ',[data-guide-id]') ||
    event.target.closest('label')?.control || event.target.closest('[data-testid]');
  if (!el || el.closest(privateNodes) || el.matches(':disabled,[aria-disabled=true]')) return null;
  return el;
}

// Track identities and mutation flags only. Text appearing during a recording
// may echo input, including on controls other than the field that was edited.
function descriptions(signal,allowLateMarkers) {
  const named = controls + ',[id],label';
  const known = new WeakSet(matching(named));
  const changedText = new WeakSet(), changedAttrs = new WeakMap();
  const path = /^\/(?:[a-z][a-z-]{0,24}\/){0,6}(?:[a-z][a-z-]{0,24}(?:\.html?)?)?$/.test(location.pathname)
    ? location.pathname : '';
  // Dialogs may be mounted after "New". Once any field is edited (including
  // an ignored/password field), new controls can only supply explicit markers.
  let edited = false;
  for (const name of ['beforeinput','input','change','paste','drop','compositionstart']) {
    window.addEventListener(name, () => { edited = true; }, {capture:true, signal, once:true});
  }
  function track(records) {
    for (const mutation of records) {
      if (!edited && mutation.type === 'childList') {
        for (const added of mutation.addedNodes) {
          if (added.nodeType !== 1) continue;
          if (added.matches(named)) known.add(added);
          for (const node of added.querySelectorAll(named)) known.add(node);
        }
      }
      const el = mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement;
      if (!el) continue;
      if (mutation.type === 'attributes') {
        if (!changedAttrs.has(el)) changedAttrs.set(el, new Set());
        changedAttrs.get(el).add(mutation.attributeName);
        if (!['aria-label','title','placeholder','for','data-guide-label'].includes(mutation.attributeName)) continue;
      }
      const control = el.closest(controls);
      for (let owner = control; owner; owner = owner.parentElement?.closest(controls)) changedText.add(owner);
      const label = el.closest('label');
      if (label) changedText.add(label);
    }
  }
  const watcher = new MutationObserver(track);
  watcher.observe(document, {subtree:true, childList:true, characterData:true,
    attributeFilter:['id','class','data-guide-id','data-testid','name','aria-label','title','placeholder','for','data-guide-label']});
  signal.addEventListener('abort', () => watcher.disconnect(), {once:true});
  // Interactive authors may explicitly label late controls. Unattended
  // acceptance cannot review such labels, which could reflect form content.
  const stable = (node, key) => (known.has(node) || (allowLateMarkers && (key === 'data-guide-id' || key === 'data-guide-label'))) &&
    !changedAttrs.get(node)?.has(key);
  return el => {
    track(watcher.takeRecords());
    const action = actionOf(el);
    const caption = el.labels?.[0];
    const dynamic = !known.has(el) || changedText.has(el) || (caption && (!known.has(caption) || changedText.has(caption)));
    const signature = stable(el, 'data-guide-label') && labelOf(el, dynamic);
    const label = signature || ({ click: '按钮', input: '输入框', change: '选项' })[action];
    const text = ({ click: '点击', input: '填写', change: '选择' })[action] + '“' + label + '”';
    return { action, selector: selectorOf(el, stable), label, text, tag: el.localName,
      ...(signature && {signature}), ...(path && path === location.pathname && {path}) };
  };
}

export function record({ onStep, allowLateMarkers=true } = {}) {
  active?.();
  const steps = [], controller = new AbortController();
  const describe = descriptions(controller.signal,allowLateMarkers);
  let lastInput;
  function capture(e) {
    const el = controlOf(e);
    if (!el || actionOf(el) !== e.type || (e.type === 'input' && el === lastInput)) return;
    lastInput = e.type === 'input' ? el : null;
    const step = describe(el);
    steps.push(step);
    const matches = candidates(step);
    const unique = matches.length === 1 && matches[0] === el &&
      (step.selector !== step.tag || !!step.signature);
    onStep?.(steps.length - 1, {...step}, {unique});
  }
  for (const event of actions) window.addEventListener(event, capture, { capture: true, signal: controller.signal });
  function stop() {
    controller.abort();
    if (active === stop) active = undefined;
    return steps.slice();
  }
  active = stop;
  return { stop };
}
