import { actions } from './targets.js';

const object = v => v && typeof v === 'object' && !Array.isArray(v);
const string = (v, max) => typeof v === 'string' && v.length <= max && !!v.trim();

export function checkCSS(css) {
  if (!string(css, 512) || /\[\s*(?:value|href|src|action|formaction|style|srcdoc|nonce)\b|:visited|[?]/i.test(css)) {
    throw Error('请选择不含敏感属性的 CSS 定位');
  }
  // Node checks data and privacy. A browser also checks actual CSS syntax.
  if (typeof document === 'undefined') return;
  try { document.querySelector(css); } catch { throw Error('CSS 定位格式有误'); }
}

export function validate(guide) {
  if (!object(guide) || guide.version !== 1 || !string(guide.title, 160) ||
      (guide.intro !== undefined && (typeof guide.intro !== 'string' || guide.intro.length > 1000)) ||
      !Array.isArray(guide.steps) || !guide.steps.length || guide.steps.length > 300) {
    throw Error('请使用 v1 教程，填写标题、简介不超过 1000 字并保留 1 至 300 步');
  }
  const fields = new Set(['action', 'selector', 'label', 'text', 'path', 'tag', 'signature', 'waitFor', 'branches']);
  if (guide.reveal !== undefined && (guide.reveal?.action !== 'click' || guide.reveal.waitFor != null ||
      guide.reveal.branches != null || guide.steps.some(s => s?.branches != null))) throw Error('展开步骤有误');
  for (let i = guide.reveal ? -1 : 0; i < guide.steps.length; i++) {
    const step = i === -1 ? guide.reveal : guide.steps[i];
    if (!object(step) || !actions.includes(step.action) || !string(step.text, 1000) ||
        !string(step.label, 160) || Object.keys(step).some(k => !fields.has(k)) ||
        (step.path != null && (!string(step.path, 1024) || !/^\/[^?#]*$/.test(step.path))) ||
        (step.tag != null && (!string(step.tag, 80) || !/^[a-z][\w-]*$/.test(step.tag))) ||
        (step.signature != null && !string(step.signature, 160))) throw Error('第 ' + (i + 1) + ' 步数据不合法');
    checkCSS(step.selector);
    if (step.waitFor != null) checkCSS(step.waitFor);
    if (step.branches != null) {
      if (!Array.isArray(step.branches) || step.branches.length > 20) throw Error('分支必须是条件列表');
      for (const branch of step.branches) {
        if (!object(branch) || !Number.isInteger(branch.to) || branch.to <= i || branch.to >= guide.steps.length ||
            Object.keys(branch).some(k => k !== 'when' && k !== 'to')) throw Error('分支只能跳到后面的有效步骤');
        checkCSS(branch.when);
      }
    }
  }
  return true;
}
