import test from 'node:test';
import assert from 'node:assert/strict';
import * as player from '../src/sdk/player.js';
import * as recorder from '../src/sdk/recorder.js';
import {openingStep} from '../src/acceptance.mjs';

const first = {action:'click', label:'新建', text:'点击“新建”', selector:'button', tag:'button', signature:'新建'};
const second = {action:'input', label:'名称', text:'填写“名称”', selector:'#name'};
const guide = {version:1, title:'新建项目', steps:[first, second]};

test('only a matching path with one extra opening click can be shared across layouts', () => {
  const reveal = {...first,selector:'#menu'};
  assert.equal(openingStep(guide.steps,structuredClone(guide.steps)),undefined);
  assert.equal(openingStep(guide.steps,[reveal,...guide.steps]),reveal);
  for(const compact of [[second,...guide.steps],[reveal,first],[reveal,reveal,...guide.steps],[second,first]])
    assert.throws(()=>openingStep(guide.steps,compact),/窄屏/);
  assert.equal(player.validate({...guide,reveal}),true);
  for(const invalid of [null,second,{...reveal,waitFor:'#open'},{...reveal,selector:'[value=secret]'}])
    assert.throws(()=>player.validate({...guide,reveal:invalid}));
});

test('SDK has two separate ESM entry points, importable without window or a DOM', () => {
  assert.deepEqual(Object.keys(player), ['play','validate']);
  assert.deepEqual(Object.keys(recorder), ['record']);
  assert.equal(player.validate(guide), true);
  assert.equal(player.validate({...guide,intro:'初次使用'}), true);
  assert.equal(player.validate({...guide,intro:''}), true);
  assert.throws(() => player.validate({...guide,intro:42}));
  assert.throws(() => player.validate({...guide,intro:'字'.repeat(1001)}));
});

test('Node validates the data contract, including sensitive selectors and branch boundaries', () => {
  function check(extra) {
    return player.validate({...guide,steps:[{...first,...extra},second]});
  }
  assert.equal(check({waitFor:'#ready',branches:[{when:'.returning',to:1}]}), true);
  for (const invalid of [
    {selector:'[value=x]'}, {selector:'a[href]'}, {path:'/page?key=x'}, {path:'/page#token'},
    {selector:''}, {value:'x'}, {waitFor:'a:visited'}, {branches:[{when:'[src]',to:1}]},
    {branches:[{when:'.ok',to:2}]}, {branches:[{when:'.ok',to:0}]},
    {branches:[{when:'.ok',to:1,run:'custom'}]},
  ]) assert.throws(() => check(invalid));
});
