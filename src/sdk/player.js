import { actions, interactive, matching, own, candidates, correct } from './targets.js';
import { element, button, layer, viewport, visible, fit, stepsFor } from './overlay.js';
import { validate } from './validate.js';

export { validate };

let active;

export function play(guide, {onStep, onExit, onComplete, timeout = 3500, startAt = 0} = {}) {
  validate(guide);
  if (!Number.isInteger(startAt) || startAt < 0 || startAt >= guide.steps.length) throw Error('起始步骤超出教程范围');
  const steps = structuredClone(startAt ? guide.steps : stepsFor(guide));
  active?.();
  const controller = new AbortController();
  const {host, root} = layer();
  const spot = element('div','spot'), tip = element('div','box tip');
  const stem = element('i','stem'), copy = element('div','copy'), head = element('div','head');
  const count = element('span',''), meter = element('span','meter'), bar = element('i','');
  const retry = button('重试', () => { paused = false; tick(); });
  const close = button('×', () => stop(), 'close');
  const confirm = button('完成输入', () => { if (entered) accept(); });
  confirm.addEventListener('pointerdown', e => e.preventDefault());
  meter.append(bar);
  head.append(meter, count);
  tip.append(stem, close, head, copy, retry, confirm);
  tip.setAttribute('role', 'region');
  tip.setAttribute('aria-label','操作引导');
  copy.setAttribute('aria-live','polite');
  root.append(spot, tip);
  spot.hidden = tip.hidden = true;
  let index, step, target, entered, paused, awaiting, previous, oldResults;
  let ended = false, frame, waiting;

  // Observe the host document only. The guide's position, text and highlight
  // are in its own shadow tree and cannot trigger the observer in a loop.
  function schedule() {
    if (!frame && !paused && !ended) {
      frame = requestAnimationFrame(() => { frame = null; tick(); });
    }
  }
  const updates = new MutationObserver(() => {
    if (oldResults?.size) {
      for (const old of oldResults) {
        if (!old.matches(step.waitFor) || !visible(old)) oldResults.delete(old);
      }
    }
    schedule();
  });
  const size = new ResizeObserver(schedule);
  function resetTarget() {
    if (target) size.unobserve(target);
    target = previous = null;
  }
  function clearWait() {
    if (!waiting) return;
    clearTimeout(waiting.hint);
    clearTimeout(waiting.deadline);
    waiting = null;
  }

  function finish(done) {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(frame);
    clearWait();
    size.disconnect();
    updates.disconnect();
    controller.abort();
    host.remove();
    if (active === stop) active = undefined;
    if (done) onComplete?.(); else onExit?.();
  }
  function stop() { finish(false); }

  function issue(message, immediate = false) {
    resetTarget();
    entered = false;
    spot.hidden = stem.hidden = confirm.hidden = true;
    tip.classList.remove('typed');
    if (!immediate && !waiting) {
      waiting = {
        hint:setTimeout(() => { waiting.show = true; tick(); }, 350),
        deadline:setTimeout(() => { waiting.expired = true; tick(); }, timeout),
      };
    }
    paused = immediate || !!waiting.expired;
    if (paused) clearWait();
    tip.style.maxHeight = tip.style.overflow = '';
    tip.hidden = !paused && !waiting.show;
    if (tip.hidden) return;
    retry.hidden = !paused;
    const notice = paused ? message : (awaiting ? '正在等待操作结果…' : '正在等待“' + step.label + '”出现…');
    if (copy.textContent !== notice) copy.textContent = notice;
    const v = viewport();
    tip.style.left = ((v.x + v.right - tip.offsetWidth) / 2) + 'px';
    tip.style.top = Math.max(v.y + 8, v.bottom - tip.offsetHeight - 20) + 'px';
  }

  function begin(i, afterHost = false) {
    if (ended) return;
    if (i >= steps.length) return finish(true);
    index = i;
    step = steps[i];
    clearWait();
    resetTarget();
    oldResults = null;
    awaiting = paused = entered = false;
    tip.hidden = spot.hidden = retry.hidden = confirm.hidden = true;
    count.textContent = (index + 1) + ' / ' + steps.length;
    bar.style.width = ((index + 1) / steps.length * 100) + '%';
    onStep?.(index, structuredClone(step));
    if (afterHost) schedule();
    else tick();
  }

  // A success indicator already visible before this action cannot prove it worked.
  // For text input, take the baseline at the first input, before blur/confirmation.
  function markResults() {
    if (step.waitFor && !oldResults) oldResults = new Set(matching(step.waitFor).filter(visible));
  }

  function checkResult() {
    if (step.waitFor) {
      const found = matching(step.waitFor);
      if (found.length > 1) return issue('操作结果不唯一，请检查页面。', true);
      if (!visible(found[0])) {
        oldResults.clear();
        return issue('暂未看到操作结果，请检查后重试。');
      }
      if (oldResults.has(found[0])) return issue('还没有新的操作结果，请检查后重试。');
    }
    let next = index + 1;
    for (const { when, to } of step.branches || []) {
      const matches = matching(when);
      if (matches.length > 1) return issue('分支条件匹配到了多个元素。', true);
      if (visible(matches[0])) { next = to; break; }
    }
    begin(next);
  }

  function tick() {
    if (paused || ended) return;
    const container = document.querySelector('dialog:modal') || document.body || document.documentElement;
    if (host.parentElement !== container) container.append(host);
    if (awaiting) return checkResult();
    if (step.path && step.path !== location.pathname) return issue('页面不匹配，请回到录制时的页面。', true);
    const nodes = candidates(step);
    if (nodes.length > 1) return issue('找到多个匹配目标，请检查定位。', true);
    const node = nodes[0];
    if (node && !correct(node, step)) return issue('控件与录制时不符，请检查页面。', true);
    if (!visible(node) || node.matches(':disabled,[aria-disabled=true]') || getComputedStyle(node).pointerEvents === 'none') {
      return issue('未找到可用的“' + step.label + '”，请检查页面。');
    }
    clearWait();
    let rect = node.getBoundingClientRect();
    const v = viewport();
    if (target !== node) {
      resetTarget();
      entered = false;
      oldResults = null;
      target = node;
      size.observe(node);
      if (rect.top < v.y + 8 || rect.bottom > v.bottom - 8 || rect.left < v.x || rect.right > v.right) {
        node.scrollIntoView({block:'center', inline:'nearest', behavior:'instant'});
        rect = node.getBoundingClientRect();
      }
    }
    const key = [rect.top,rect.left,rect.width,rect.height,v.x,v.y,v.right,v.bottom,entered].join(',');
    if (key === previous) return;
    previous = key;
    tip.hidden = spot.hidden = false;
    retry.hidden = true;
    const next = steps[index + 1] && candidates(steps[index + 1])[0];
    confirm.hidden = !entered;
    tip.classList.toggle('typed', entered);
    copy.textContent = step.text;
    Object.assign(spot.style, { left:rect.left + 'px', top:rect.top + 'px', width:rect.width + 'px', height:rect.height + 'px',
      borderRadius:getComputedStyle(node).borderRadius || '10px' });
    fit(tip, stem, rect, next);
  }

  function accept() {
    if (paused || ended || awaiting || !target) return;
    // Let the host commit a synchronous SPA route or reuse the same DOM node
    // with its next label before checking that step's identity.
    if (!step.waitFor && !step.branches?.length) return begin(index + 1, step.action === 'click');
    markResults();
    awaiting = true;
    resetTarget();
    tip.hidden = spot.hidden = true;
    // Wait for the host's click handler to commit state before testing conditions.
    schedule();
  }
  function handle(e) {
    if (own(e) || paused || ended || awaiting) return;
    tick();
    // Some custom controls dispatch change without moving focus from the text field.
    const next = steps[index + 1];
    // A select emits input before change, even if the text field kept focus.
    if (entered && !step.waitFor && !step.branches?.length &&
        (next?.action === e.type || (next?.action === 'change' && e.type === 'input')) &&
        !target?.contains(e.target) && candidates(next)[0]?.contains(e.target)) accept();
    if (!target || !target.contains(e.target)) return;
    const child = e.target.closest?.(interactive);
    if (child && child !== target && target.contains(child)) return;
    if (e.type === 'input' && step.action !== 'click') markResults();
    if (step.action === 'input') {
      if (e.type === 'input') { entered = true; tick(); }
      if (entered && (e.type === 'change' || e.type === 'focusout')) accept();
    } else if (step.action === e.type) accept();
  }

  const events = { capture:true, signal:controller.signal };
  for (const name of [...actions, 'focusin', 'focusout']) window.addEventListener(name, handle, events);
  window.addEventListener('keydown', e => { if (e.key === 'Escape') stop(); }, events);
  for (const name of ['scroll','resize','load','transitionend','transitioncancel','animationend','pageshow','popstate','hashchange']) {
    window.addEventListener(name, schedule, events);
  }
  window.visualViewport?.addEventListener('resize', schedule, events);
  window.visualViewport?.addEventListener('scroll', schedule, events);
  window.navigation?.addEventListener('currententrychange', schedule, events);
  updates.observe(document, {subtree:true, childList:true, attributes:true, characterData:true});
  size.observe(document.documentElement);
  active = stop;
  begin(startAt);
  return {stop};
}
