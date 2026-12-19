import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCopy, formatBrief, makeBrief, parseReply, reuseCopy } from '../src/copy.mjs';

const verb = { click: '点击', input: '填写', change: '选择' };
function step(label, action = 'click', selector = '#private-target') {
  return { label, action, selector, path: '/private', text: verb[action] + '“' + label + '”' };
}
function guide(...steps) {
  return { version: 1, title: '本地名称', intro: '不应发送的介绍', steps };
}
const sample = () => guide(
  { ...step('新建'), waitFor: '#private-result', branches: [{when:'#signed-in', to:2}] },
  step('名称', 'input'), step('选择分类', 'change'), step('新建', 'click', '#other')
);
const texts = [[1, '填写「名称」方便查找'], [0, '点击「新建」开始创建'], [2, '选择「选择分类」']];

test('compact IDs group identical action/label pairs only and disclose no page metadata', () => {
  const source = sample();
  const brief = makeBrief(source);
  assert.deepEqual(Object.keys(brief).sort(), ['items', 'rev']);
  assert.match(brief.rev, /^[\w-]{12}$/);
  assert.deepEqual(brief.items, [[0, '点击', '新建'], [1, '填写', '名称'], [2, '选择', '选择分类']]);
  assert.deepEqual(makeBrief(structuredClone(source)), brief);
  source.steps.push(step('名称'));
  assert.deepEqual(makeBrief(source).items.at(-1), [3, '点击', '名称']);
  assert.throws(() => makeBrief({...source, version:2}), /v1/);
});

test('patch by ID updates all matching rule texts and leaves the original and locators intact', () => {
  const source = sample();
  const cache = {};
  const patch = { rev: makeBrief(source).rev, texts };
  const result = applyCopy(source, cache, patch);
  const expected = sample();
  expected.steps.forEach((s, i) => { s.text = texts.find(([id]) => id === i % 3)[1]; });
  assert.deepEqual(result.guide, expected);
  assert.deepEqual(source, sample());
  assert.deepEqual(cache, {});
  assert.equal(result.cache.version, 1);
  assert.equal(result.cache.entries.length, 3);
  assert.equal(makeBrief(source, result.cache), null);
  assert.equal(makeBrief(result.guide), null);
  const cached = JSON.parse(JSON.stringify(result.cache));
  assert.deepEqual(reuseCopy(source, cached), expected);
  const changed = sample();
  changed.steps[2] = step('目的地', 'change', '#new-selector');
  assert.deepEqual(makeBrief(changed, cached).items, [[0, '选择', '目的地']]);
  const next = applyCopy(changed, cached, {
    rev: makeBrief(changed, cached).rev, texts: [[0, '选择「目的地」']],
  });
  assert.equal(next.guide.steps[0].text, texts[1][1]);
  assert.equal(next.guide.steps[2].text, '选择「目的地」');
  assert.equal(next.cache.entries.length, 4);
  assert.equal(cached.entries.length, 3);
});

test('skip suspicious labels and never replace hand edits, even with a cached duplicate', () => {
  const labels = ['密码','验证码','api-key','１８８ １２３４ ５６７８','test@example.org','<script>',
    'https://site.com','?x=y','跳转\n重试','秘'.repeat(49),'secret','AbcDEfghIjklMnopQrStUvwx'];
  const source = guide(...labels.map(label => step(label)), step('新建'), {...step('新建'), text:'作者已修改'});
  const brief = makeBrief(source);
  assert.deepEqual(brief.items, [[0, '点击', '新建']]);
  const { guide: updated, cache } = applyCopy(source, {}, {rev:brief.rev, texts:[texts[1]]});
  assert.deepEqual(updated.steps.slice(0, labels.length), source.steps.slice(0, labels.length));
  assert.equal(updated.steps.at(-2).text, texts[1][1]);
  assert.equal(updated.steps.at(-1).text, '作者已修改');
  assert.equal(reuseCopy(source, cache).steps.at(-1).text, '作者已修改');
  assert.equal(makeBrief(source, cache), null);
});

test('partial patches require a fresh brief and reordered or retargeted steps reject stale IDs', () => {
  const source = sample();
  const patch = { rev: makeBrief(source).rev, texts:[texts[0]] };
  const { guide: partial, cache } = applyCopy(source, {}, patch);
  const brief = makeBrief(partial, cache);
  assert.deepEqual(brief.items, [[0, '点击', '新建'], [1, '选择', '选择分类']]);
  assert.notEqual(brief.rev, patch.rev);
  assert.throws(() => applyCopy(partial, cache, patch), /过期/);
  for (const edit of [
    s => { [s[1], s[2]] = [s[2], s[1]]; },
    s => { [s[0].selector, s[3].selector] = [s[3].selector, s[0].selector]; },
    s => { s[1].text = '手写文案'; },
    s => { s[1].path = '/other'; },
  ]) {
    const changed = sample();
    edit(changed.steps);
    assert.throws(() => applyCopy(changed, {}, patch), /过期/);
  }
});

test('invalid patches and cache entries fail atomically', () => {
  const source = sample();
  const rev = makeBrief(source).rev;
  for (const patch of [
    null, {rev,texts,selector:'#oops'}, {rev,texts:[]}, {rev,texts:[texts[0], texts[0]]},
    ...[null, [0], [-1,'点击新建'], ['1','填写名称'], [5,'点击新建'], [0, {selector:'#bad'}],
      [0,'点击新建','#bad'], [0,'点击别处'], [0,'填写新建'], [0,'点击新建后点击保存'],
      [0,'点击新建后填写密码'], [0,'点击新建<script>'], [0,'点击新建'+'呀'.repeat(78)]]
      .map(row => ({rev, texts:[texts[0], row]})),
  ]) assert.throws(() => applyCopy(source, {}, patch));
  assert.deepEqual(source, sample());
  assert.throws(() => reuseCopy(source, {version:2, entries:[]}), /版本/);
  assert.throws(() => makeBrief(source, {version:1, entries:[['click','新建','跳过']]}), /文案/);
});

test('bounded cache evicts old rows before the current active set', () => {
  const entries = Array.from({length:600}, (_,i) => ['click','文档'+i,'点击「文档'+i+'」']);
  const source = guide(step('文档0'),step('新建'));
  const cache = {version:1, entries};
  const updated = applyCopy(source, cache, {rev:makeBrief(source,cache).rev, texts:[texts[1]]});
  assert.equal(updated.cache.entries.length, 600);
  assert.equal(makeBrief(source, updated.cache), null);
  assert.deepEqual(makeBrief(guide(step('文档1')),updated.cache).items, [[0,'点击','文档1']]);
});

test('line protocol preserves exact labels, accepts one terminal newline and round-trips through JSON', () => {
  const source = sample();
  const brief = makeBrief(source);
  const rows = [brief.rev, texts[1][1], texts[0][1], texts[2][1]];
  assert.equal(formatBrief(brief), brief.rev + '\n点击新建\n填写名称\n选择选择分类');
  const patch = {rev:brief.rev, texts: [texts[1],texts[0],texts[2]]};
  for (const reply of [rows.join('\n'), rows.join('\n')+'\n', rows.join('\r\n')+'\r\n']) {
    const parsed = parseReply(brief, reply);
    assert.deepEqual(parsed, patch);
    const {guide:updated, cache} = applyCopy(source, {}, parsed);
    assert.equal(updated.steps.at(-1).text, rows[1]);
    assert.equal(formatBrief(makeBrief(source,cache)), '');
    assert.throws(() => parseReply(null, reply), /没有待/);
  }
  const english = makeBrief(guide(step('New project')));
  assert.equal(formatBrief(english), english.rev + '\n点击New project');
});

test('reject extra, missing, reordered, stale, unsafe or malformed reply lines', () => {
  const source = sample();
  const brief = makeBrief(source);
  const lines = [brief.rev, texts[1][1], texts[0][1], texts[2][1]];
  const reply = lines.join('\n');
  for (const rejected of [null, '', JSON.stringify(lines), ' '+reply, reply+'\n\n', reply+'\n附言',
    reply.replace(brief.rev,'stale'), reply.replace('\n','\n\n'),
    lines.slice(0,-1).join('\n'), [lines[0],lines[2],lines[1],lines[3]].join('\n'),
    reply.replace('名称','姓名'), reply.replace('名称','名称<script>'),
    reply.replace('填写','选择'), reply.replace('填写','2. 填写'), reply.replace('填写',' 填写')]) {
    assert.throws(() => parseReply(brief, rejected));
  }
  const parsed = parseReply(brief, reply);
  source.steps[1].selector = '#different';
  assert.throws(() => applyCopy(source, {}, parsed), /过期/);
});
