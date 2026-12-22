import { controls, matching, candidates } from './targets.js';

export function stepsFor({steps,reveal}) {
  if (!reveal) return steps;
  const first = candidates(steps[0]);
  return first.length < 2 && !visible(first[0]) && visible(candidates(reveal)[0])
    ? [reveal,...steps] : steps;
}

function element(tag, cls, caption) {
  const el = document.createElement(tag);
  el.className = cls;
  if (caption) el.textContent = caption;
  return el;
}

function button(text, handler, cls = '') {
  const b = element('button', cls, text);
  b.type = 'button';
  b.onclick = handler;
  if (text === '×') b.setAttribute('aria-label', '关闭');
  return b;
}

function layer() {
  const host = document.createElement('div');
  host.setAttribute('data-aigent', '');
  const root = host.attachShadow({ mode:'open' });
  // Host-page styles must never let the overlay consume the target's click.
  host.style.setProperty('pointer-events', 'none', 'important');
  const style = element('style', '');
  style.textContent = /* css */ `
    :host { all:initial!important; display:block!important; position:fixed!important; inset:0!important; z-index:2147483647!important;
      pointer-events:none!important; color:#242532!important; font:14px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif!important }
    * { box-sizing:border-box }
    [hidden] { display:none!important }
    .spot { position:fixed; border-radius:11px; box-shadow:0 0 0 2px white,0 0 0 5px #6049e9,0 0 0 100vmax rgba(21,17,46,.14); }
    .box { position:fixed; display:flex; align-items:center; gap:10px; max-width:calc(100vw - 24px);
      background:white; padding:10px 12px; border:1px solid #e4e1ef; border-radius:16px;
      box-shadow:0 8px 26px #28203c20,0 2px 5px #28203c0c; pointer-events:auto; }
    .tip { display:block; padding:14px 16px 15px; width:min(290px,calc(100vw - 24px)); }
    .tip .close { position:absolute; top:5px; right:5px }
    .stem { position:absolute; width:12px; height:12px; transform:rotate(45deg); background:white }
    .above { bottom:-6px; border-right:1px solid #e4e1ef; border-bottom:1px solid #e4e1ef }
    .below { top:-6px; border-left:1px solid #e4e1ef; border-top:1px solid #e4e1ef }
    .head { display:flex; align-items:center; gap:7px; letter-spacing:.03em; line-height:18px;
      color:#6049e9; font-size:13px; font-weight:650; margin-right:24px }
    .meter { height:4px; border-radius:4px; width:48px; background:#eeebfc; overflow:hidden }
    .meter i { display:block; height:4px; background:#6049e9; border-radius:4px }
    .copy { font-size:16px; font-weight:560; line-height:1.48; margin-top:7px;
      max-height:min(26vh,180px); overflow:auto; overscroll-behavior:contain; overflow-wrap:anywhere }
    .tip button:not(.close) { margin-top:10px; }
    .tip.typed { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; column-gap:10px; padding-block:11px }
    .typed .head { grid-column:1/-1 }
    .tip.typed button:not(.close) { margin-top:7px; padding:8px 10px }
    button { display:inline-flex; flex-shrink:0; cursor:pointer; border:none; background:#6049e9; color:white;
      font:inherit; font-weight:550; padding:8px 14px; border-radius:9px; align-items:center; justify-content:center; }
    button:hover { filter:brightness(.96) } button:focus-visible { outline:2px solid #6049e9; outline-offset:2px }
    .close { color:#787689; background:transparent; width:34px; height:34px; padding:0; font:22px Arial }
    .close:hover { color:#222; background:#f2f0fa }

  `;
  root.append(style);
  (document.body || document.documentElement).append(host);
  return { host, root };
}

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
function viewport() {
  const vp = window.visualViewport;
  const x = vp?.offsetLeft || 0, y = vp?.offsetTop || 0;
  return { x, y, right:x + (vp?.width || innerWidth), bottom:y + (vp?.height || innerHeight) };
}
function visible(el) {
  if (!el || !el.isConnected || el.closest('[inert],[hidden],[aria-hidden=true]')) return false;
  if (el.checkVisibility && !el.checkVisibility({opacityProperty:true,visibilityProperty:true})) return false;
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility === 'visible';
}
function fit(tip, stem, rect, next) {
  const v = viewport();
  tip.style.maxHeight = tip.style.overflow = '';
  const width = tip.offsetWidth, height = tip.offsetHeight;
  const cx = rect.left + rect.width / 2;
  const left = clamp(cx - width / 2, v.x + 10, v.right - width - 10);
  const top = rect.top - height - 18, bottom = rect.bottom + 18;
  // Prefer the side that leaves the next control (especially the other form fields) available.
  // Limit layout reads on long lists. The next control always has priority.
  const obstacles = matching(controls).slice(0, 60).map(el => ({r:el.getBoundingClientRect(), weight:1}));
  if (next) obstacles.push({r:next.getBoundingClientRect(), weight:100});
  const score = y => {
    if (y < v.y + 8 || y + height > v.bottom - 8) return 10000;
    return obstacles.reduce((n, {r,weight}) =>
      r.width && r.right > left && r.left < left + width && r.top < y + height && r.bottom > y ? n + weight : n, 0);
  };
  const above = score(top) <= score(bottom);
  const y = above ? top : bottom;
  if (score(y) >= 10000) {
    for (const x of [rect.right + 14, rect.left - width - 14]) {
      if (x >= v.x + 8 && x + width < v.right - 8) {
        tip.style.left = x + 'px';
        tip.style.top = clamp(rect.top, v.y + 8, v.bottom-height-8) + 'px';
        stem.hidden = true;
        return;
      }
    }
    // There is no non-overlapping region, e.g. an open soft keyboard. Keep the target usable.
    const gapTop = rect.top - v.y, gapBottom = v.bottom - rect.bottom;
    const limit = Math.max(gapTop, gapBottom) - 12;
    if (limit < 44) { tip.hidden = true; return; }
    tip.style.maxHeight = limit + 'px';
    tip.style.overflow = 'auto';
    tip.style.left = left + 'px';
    tip.style.top = (gapTop > gapBottom ? rect.top - tip.offsetHeight - 6 : rect.bottom + 6) + 'px';
    stem.hidden = true;
    return;
  }
  tip.style.left = left + 'px';
  tip.style.top = y + 'px';
  stem.hidden = false;
  stem.className = 'stem ' + (above ? 'above' : 'below');
  stem.style.left = clamp(cx - left - 6, 20, width - 32) + 'px';
}

export { element, button, layer, viewport, visible, fit };
