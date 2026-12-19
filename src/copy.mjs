import { createHash } from 'node:crypto';
import { validate } from './sdk/validate.js';

const version = 1;
const limit = 600;
const verbs = new Map([['click', '点击'], ['input', '填写'], ['change', '选择']]);
const key = ({ action, label }) => JSON.stringify([action, label]);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// Skip the entire label if it resembles a credential, URL or personal identifier.
// The author still needs to check project-specific names before sharing a brief.
function safe(value, max) {
  if (typeof value !== 'string' || !value || value.length > max || value !== value.trim()) return false;
  const text = value.normalize('NFKC');
  return !/[\p{C}\p{Zl}\p{Zp}<>@/?#&=:\\]|https?|www\.|\w\.\w|(?:\d[ .-]*){5}|[\w-]{20}/iu.test(text) &&
    !/密码|口令|验证码|令牌|密钥|助记词|身份证|银行卡|私钥|password|passcode|secret|token|api[ _-]?key|bearer|\botp\b/iu.test(text);
}

function eligible(step) {
  // Only the recorder's exact v1 template is replaceable. A manually edited
  // occurrence of an otherwise identical action stays local and untouched.
  return safe(step.label, 48) && step.text === verbs.get(step.action) + '“' + step.label + '”';
}

function verifyText(verb, label, text) {
  if (!verb || !safe(label, 48) || !safe(text, 80) || !text.startsWith(verb) ||
      !text.slice(verb.length).includes(label) ||
      /点击|填写|选择/.test(text.slice(verb.length).replace(label, ''))) {
    throw Error('文案须以原动作开头，包含原控件名，限 80 字且不含其他操作或敏感内容。');
  }
}

function readCache(cache) {
  const entries = new Map();
  if (record(cache) && !Object.keys(cache).length) return entries;
  if (!record(cache) || cache.version !== version || !Array.isArray(cache.entries) ||
      cache.entries.length > limit) throw Error('文案缓存版本或格式不正确。');
  for (const row of cache.entries) {
    if (!Array.isArray(row) || row.length !== 3) throw Error('文案缓存条目格式不正确。');
    const [action, label, text] = row;
    verifyText(verbs.get(action), label, text);
    const id = key({ action, label });
    if (entries.has(id)) throw Error('文案缓存条目重复。');
    entries.set(id, row);
  }
  return entries;
}

function prepare(guide, cache) {
  validate(guide);
  const entries = readCache(cache);
  const missing = new Map();
  const order = [];
  for (const [index, step] of guide.steps.entries()) {
    if (!eligible(step)) continue;
    const id = key(step);
    if (entries.has(id)) {
      // Keep active hits ahead of eviction when a large cache is updated.
      const row = entries.get(id);
      entries.delete(id);
      entries.set(id, row);
    } else {
      if (!missing.has(id)) missing.set(id, step);
      order.push([index, id, step.selector, step.path]);
    }
  }
  const rows = [...missing.values()];
  // Bind short row IDs to the current pending targets. No locator is in items.
  const rev = createHash('sha256').update(JSON.stringify([version, order])).digest('base64url').slice(0, 12);
  return { entries, rows, rev };
}

export function makeBrief(guide, cache = {}) {
  const { rows, rev } = prepare(guide, cache);
  if (!rows.length) return null;
  return { rev, items: rows.map(({ action, label }, i) => [i, verbs.get(action), label]) };
}

// The compact protocol is all-or-nothing. JSON patches can still select IDs.
export function formatBrief(brief) {
  if (!brief) return '';
  return [brief.rev, ...brief.items.map(([, verb, label]) => verb + label)].join('\n');
}

export function parseReply(brief, text) {
  if (!brief) throw Error('没有待润色的步骤，请重新运行 brief。');
  if (typeof text !== 'string' || text.length > 25000) throw Error('请提供逐行文案。');
  // Accept a single final newline from a pipe. Never trim or drop empty lines.
  const [rev, ...lines] = text.replaceAll('\r\n', '\n').replace(/\n$/, '').split('\n');
  if (rev !== brief.rev) throw Error('文案摘要已过期，请重新运行 brief。');
  if (lines.length !== brief.items.length) throw Error('请按原顺序逐行返回全部文案。');
  const texts = brief.items.map(([id, verb, label], i) => {
    verifyText(verb, label, lines[i]);
    return [id, lines[i]];
  });
  return { rev, texts };
}

function merge(guide, entries) {
  const output = structuredClone(guide);
  for (const step of output.steps) {
    if (eligible(step)) step.text = entries.get(key(step))?.[2] ?? step.text;
  }
  return output;
}

export function reuseCopy(guide, cache = {}) {
  return merge(guide, prepare(guide, cache).entries);
}

export function applyCopy(guide, cache = {}, patch) {
  const { entries, rows, rev } = prepare(guide, cache);
  if (!record(patch) || Object.keys(patch).length !== 2 || !Object.hasOwn(patch, 'rev') ||
      !Object.hasOwn(patch, 'texts') || !Array.isArray(patch.texts) || !patch.texts.length) {
    throw Error('请仅提交 rev 和非空 texts 数组。');
  }
  if (!rows.length || patch.rev !== rev) throw Error('文案摘要已过期，请重新运行 brief。');
  const seen = new Set();
  for (const row of patch.texts) {
    if (!Array.isArray(row) || row.length !== 2) throw Error('每条文案仅允许编号和文本。');
    const [i, text] = row;
    if (!Number.isSafeInteger(i) || i < 0 || i >= rows.length || seen.has(i)) {
      throw Error('文案编号无效或重复。');
    }
    seen.add(i);
    const step = rows[i];
    verifyText(verbs.get(step.action), step.label, text);
    entries.set(key(step), [step.action, step.label, text]);
  }
  const updated = [...entries.values()].slice(-limit);
  return { guide: merge(guide, entries), cache: { version, entries: structuredClone(updated) } };
}
