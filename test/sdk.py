"""Bundle in memory and exercise both independent ESM entry points offline. Run python3 test/sdk.py."""
import json
import os
import subprocess
from pathlib import Path
from time import monotonic
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BUNDLE = """
import {buildSync} from 'esbuild';
function bundle(name, globalName) {
  const result = buildSync({entryPoints:['src/sdk/' + name + '.js'], bundle:true, minify:true,
                            format:'iife', globalName, write:false, metafile:true});
  return {code:result.outputFiles[0].text, inputs:Object.keys(result.metafile.inputs)};
}
console.log(JSON.stringify({player:bundle('player','AIgent'), recorder:bundle('recorder','Recorder')}));
"""
def bundles():
    result = subprocess.run(['node','--input-type=module','-e',BUNDLE], cwd=ROOT,
                            check=True,capture_output=True,text=True)
    files = json.loads(result.stdout)
    assert 'src/sdk/recorder.js' not in files['player']['inputs']
    assert 'src/sdk/player.js' not in files['recorder']['inputs']
    assert 'src/sdk/overlay.js' not in files['recorder']['inputs']
    player = files['player']['code']
    assert all(key not in player for key in ['setInterval(', 'fetch(', 'XMLHttpRequest', '开始录制'])
    print('Minified player only',len(player.encode()),'bytes; no authoring module, model calls or intervals')
    return player, files['recorder']['code']


PAGE = """<!doctype html><html lang="zh"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{margin:0;font:16px system-ui;color:#272437}
main{width:min(320px,85vw);margin:12vh auto;padding:14px}
button,input,select{display:block;box-sizing:border-box;margin:6px 0 20px;width:100%;padding:11px;border-radius:9px;border:1px solid #ccc;background:#fff}
#other{position:fixed;bottom:10px;width:130px;margin:0;right:12px}
[hidden]{display:none}
</style><main><button id="other">其他操作</button>
<button data-guide-id="create" id="add" onclick="setTimeout(()=>{document.querySelector('#form').hidden=false},200)"><span>新建画板</span></button>
<section hidden id="form">
<label for="title">画板名称</label><input id="title" data-guide-id="name" placeholder="填入名称">
<label>画板分类<select data-guide-id="category" id="kind"><option>默认</option><option>工作</option></select></label>
<button data-guide-id="save" onclick="setTimeout(()=>{result.hidden=false},300)">创建</button>
</section>
<div hidden id="result" data-guide-id="created">已创建</div>
<input type="password" id="secret" placeholder="密码">
<div data-guide-ignore><input type="text" id="ignored"></div>
</main></html>"""
START = """(guide) => {
  window.progress = []; window.exits=0; window.done=false;
  window.player = AIgent.play(guide, { onStep: (i,s)=>progress.push(i),
    onComplete:()=>window.done=true, onExit:()=>window.exits++, timeout:2500 })
}"""


def new_page(context, errors, record=False):
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(15000)
    page.route('**/*', lambda route: route.fulfill(status=200, content_type='text/html; charset=utf-8', body=PAGE))
    page.goto('https://site.invalid/boards?token=QUERY_SENTINEL#fragment')
    page.add_script_tag(content=PLAYER)
    assert page.evaluate("Object.keys(AIgent).sort()") == ['play', 'validate']
    if record:
        page.add_script_tag(content=RECORDER)
        assert page.evaluate('Object.keys(Recorder)') == ['record']
    return page


def record(page):
    page.evaluate("window.stats=[];window.recorder=Recorder.record({onStep:(i,s,m)=>stats.push([i,m.unique])})")
    started = monotonic()
    page.locator('#secret').fill('PASSWORD_SENTINEL')
    page.locator('#ignored').fill('IGNORED_SENTINEL')
    page.locator('#add span').click()
    page.locator('#title').click()
    page.locator('#title').press_sequentially('INPUT_SENTINEL')
    page.locator('#kind').select_option('工作')
    page.locator('[data-guide-id=save]').click()
    steps = page.evaluate('recorder.stop()')
    elapsed = monotonic() - started
    assert [step['action'] for step in steps] == ['click','input','change','click'], steps
    assert [step['label'] for step in steps] == ['新建画板','画板名称','画板分类','创建'], steps
    assert page.evaluate('stats') == [[i,True] for i in range(4)]
    assert all(step['selector'].startswith('[data-guide-id=') for step in steps)
    assert 'SENTINEL' not in json.dumps(steps) and '工作' not in str(steps)
    steps[-1]['waitFor'] = '[data-guide-id="created"]'
    guide = dict(version=1, title='创建画板', intro='第一次使用', steps=steps)
    assert page.evaluate('g=>AIgent.validate(g)', guide)
    print(f'4 steps recorded in {elapsed:.2f}s incl. 200ms host delay. No input/password/query sentinels.')
    return guide


def unblocked(page, selector):
    page.wait_for_function("""sel => {
      const host=document.querySelector('[data-aigent]');
      const bubble=host?.shadowRoot.querySelector('.tip');
      const spot=host?.shadowRoot.querySelector('.spot');
      if (!bubble || bubble.hidden || !spot || spot.hidden) return false;
      const r=document.querySelector(sel).getBoundingClientRect(), b=bubble.getBoundingClientRect(), s=spot.getBoundingClientRect();
      return Math.abs(s.top-r.top)<2 && Math.abs(s.left-r.left)<2 &&
        b.left>=0 && b.right<=innerWidth && b.top>=0 && b.bottom<=innerHeight &&
        (r.top>=b.bottom || r.bottom<=b.top || r.right<=b.left || r.left>=b.right);
    }""", arg=selector)


def follow(page, guide, mobile):
    page.evaluate(START, guide)
    click = lambda sel: page.locator(sel).tap() if mobile else page.locator(sel).click()
    unblocked(page, '#add')
    click('#other')
    assert page.evaluate('progress') == [0]
    click('#add span')
    unblocked(page, '#title')
    click('#title')
    page.locator('#title').press_sequentially('多字内容')
    assert page.evaluate('progress') == [0,1]
    unblocked(page, '#title')
    page.get_by_role('button', name='完成输入').wait_for()
    assert page.evaluate("""() => {
      const t=document.querySelector('[data-aigent]').shadowRoot.querySelector('.tip').getBoundingClientRect();
      const s=document.querySelector('#kind').getBoundingClientRect();
      return t.bottom <= s.top || t.top >= s.bottom || t.right <= s.left || t.left >= s.right;
    }""")
    # Move to the next control in one interaction. A real click normally blurs the input.
    if mobile:
        page.get_by_role('button', name='完成输入').tap()
        unblocked(page, '#kind')
    page.locator('#kind').select_option('工作')
    unblocked(page, '[data-guide-id=save]')
    click('[data-guide-id=save]')
    assert not page.evaluate('done')
    page.wait_for_function('window.done')
    assert page.evaluate('progress') == [0,1,2,3] and page.evaluate('exits') == 0
    assert not page.locator('[data-aigent]').count()
    print('390px touch' if mobile else 'desktop', '4/4 targets, 0 wrong advances; async target and result OK')


def edge_cases(page, guide):
    single = {**guide, 'steps':guide['steps'][:1]}
    page.evaluate("document.querySelector('#add').after(document.querySelector('#add').cloneNode(true))")
    page.evaluate(START, single)
    page.get_by_text('找到多个匹配目标',exact=False).wait_for()
    page.evaluate("document.querySelectorAll('#add')[1].remove()")
    page.locator('#add').click()
    assert not page.evaluate('done')
    page.get_by_role('button', name='重试').click()
    unblocked(page, '#add')
    page.locator('#add').click()
    assert page.evaluate('done')
    page.evaluate("document.querySelector('#add span').textContent='删除画板'")
    page.evaluate(START, single)
    page.get_by_text('控件与录制时不符', exact=False).wait_for()
    page.keyboard.press('Escape')
    assert page.evaluate('exits===1 && !done')
    page.evaluate("document.querySelector('#add span').textContent='新建画板'; history.replaceState({},'', '/elsewhere')")
    page.evaluate(START, single)
    page.get_by_text('页面不匹配',exact=False).wait_for()
    page.get_by_role('button',name='关闭',exact=True).click()
    assert page.evaluate('exits===1 && !done')
    page.evaluate("history.replaceState({},'', '/boards'); document.querySelector('#add').hidden=true")
    page.evaluate(START, single)
    page.get_by_text('未找到可用的',exact=False).wait_for()
    page.evaluate('player.stop();document.querySelector("#add").hidden=false')
    page.evaluate('g=>{window.player=AIgent.play(g,{startAt:2,onStep:i=>window.preview=i})}', guide)
    unblocked(page, '#kind')
    assert page.evaluate('preview===2')
    page.evaluate('player.stop()')
    branch = json.loads(json.dumps(guide))
    branch['steps'][0]['branches']=[dict(when='#other',to=3)]
    page.evaluate(START, branch)
    page.locator('#add').click()
    page.wait_for_function('progress.length===2')
    assert page.evaluate('progress') == [0,3]
    page.evaluate('player.stop()')
    for update in [dict(action='eval'),dict(value='x'),dict(selector=''),dict(selector='['),dict(selector='[value=x]'),
                   dict(path='/a?token=123'),dict(branches=[dict(when='button',to=0)])]:
        invalid = {**single, 'steps':[{**single['steps'][0],**update}]}
        assert page.evaluate('g=>{try{AIgent.validate(g);return false}catch{return true}}',invalid)
    print('Ambiguity + retry, changed label, wrong page, hidden, exit, branch and bad data OK')


def reflected_input(page):
    page.evaluate("""() => {
      document.querySelector('#form').hidden = false;
      document.querySelector('#title').oninput = e => {
        const secret = e.target.value;
        document.querySelector('#add span').textContent = '提交 ' + secret;
        document.querySelector('#other').setAttribute('aria-label', secret);
        history.replaceState({}, '', '/boards/' + secret);
        const button = document.createElement('button');
        button.dataset.guideId = 'extra';
        button.id = secret;
        button.textContent = secret;
        document.body.append(button);
        const marked = button.cloneNode(true);
        marked.dataset.guideId = 'marked';
        marked.dataset.guideLabel = '安全的静态控件名';
        document.body.append(marked);
      };
      window.captured = [];
      window.rec = Recorder.record({onStep:(i,step) => captured.push(step)});
    }""")
    page.locator('#title').fill('mirror')
    for selector in ('#add','#other','[data-guide-id=extra]','[data-guide-id=marked]'):
        page.locator(selector).click()
    steps = page.evaluate('rec.stop()')
    assert len(steps) == 5 and steps == page.evaluate('captured')
    assert 'mirror' not in json.dumps(steps), steps
    assert [s['label'] for s in steps] == ['画板名称','按钮','按钮','按钮','安全的静态控件名']
    assert all('path' not in s for s in steps[1:])
    assert steps[-1]['selector'] == '[data-guide-id="marked"]'
    print('Mirrored text, changed aria-label, dynamic labels, path privacy and explicit metadata OK')


def fresh_results(page, guide):
    first = dict(guide['steps'][0], waitFor='#result')
    page.evaluate('document.querySelector("#result").hidden=false')
    page.evaluate(START, {**guide, 'steps':[first]})
    page.locator('#add').click()
    page.get_by_text('正在等待操作结果', exact=False).wait_for()
    assert not page.evaluate('done')
    page.evaluate('document.querySelector("#result").hidden=true')
    page.wait_for_timeout(200)
    page.evaluate('document.querySelector("#result").hidden=false')
    page.wait_for_function('window.done')
    # A new matching DOM node counts, then the existing branch conditions still apply.
    page.evaluate("""() => {
      document.querySelector('#add').onclick = () => {
        const result = document.querySelector('#result');
        result.replaceWith(result.cloneNode(true));
      };
    }""")
    first['branches'] = [dict(when='#other',to=3)]
    page.evaluate(START, {**guide, 'steps':[first]+guide['steps'][1:]})
    page.locator('#add').click()
    page.wait_for_function('progress.length===2')
    assert page.evaluate('progress') == [0,3]
    page.evaluate('player.stop()')
    # An input handler may display success before the user confirms or leaves the field.
    page.evaluate("""() => {
      const result = document.querySelector('#result');
      result.hidden = true;
      document.querySelector('#title').oninput = () => {result.hidden=false};
    }""")
    page.evaluate(START, {**guide, 'steps':[dict(guide['steps'][1],waitFor='#result')]})
    page.locator('#title').fill('abc')
    page.get_by_role('button', name='完成输入').click()
    page.wait_for_function('window.done')
    print('Stale success rejected; reappearance, replacement, branch and input confirmation OK')


def exact_labels(page):
    page.evaluate("""() => {
      document.body.innerHTML = '<main><button>新建</button><button><span data-testid="icon">保存</span></button>' +
        '<button>取消</button><button>取消</button><button data-guide-ignore>私密</button>' +
        '<button data-aigent>结束录制</button></main>';
      window.stats=[];
      window.rec=Recorder.record({onStep:(i,s,m)=>stats.push([i,m.unique])});
    }""")
    page.locator('button').nth(1).click()
    page.locator('button').nth(2).click()
    page.locator('button').nth(4).click()
    page.locator('button').nth(5).click()
    steps = page.evaluate('rec.stop()')
    assert len(steps)==2 and page.evaluate('stats')==[[0,True],[1,False]], steps
    assert steps[0]['selector']=='button' and steps[0]['signature']=='保存'
    assert steps[0]['text']=='点击“保存”'
    guide = dict(version=1,title='保存',steps=steps[:1])
    page.evaluate('document.querySelector("[data-aigent]").remove()')
    page.evaluate(START, guide)
    unblocked(page, 'button:nth-child(2)')
    page.evaluate("document.querySelector('button').click()")
    assert not page.evaluate('done')
    page.locator('button').nth(1).click()
    assert page.evaluate('done')
    page.evaluate(START, {**guide,'steps':steps[1:]})
    page.get_by_text('找到多个匹配目标',exact=False).wait_for()
    assert not page.evaluate('done')
    page.evaluate('player.stop()')
    print('Exact labels disambiguate unnamed selectors, duplicate labels pause, protected controls excluded')


def spa(page):
    page.evaluate("""() => {
      document.body.innerHTML = '<main><button id="open">新建</button></main>';
      document.querySelector('#open').onclick = () => {
        document.querySelector('main').innerHTML =
          '<label>项目名<input id="project"></label><button>保存</button><button>取消</button>';
      };
      window.exact=[];
      window.session=Recorder.record({onStep:(i,s,m)=>exact.push(m.unique)});
    }""")
    page.locator('#open').click()
    page.locator('#project').fill('INPUT_SENTINEL')
    page.get_by_text('保存',exact=True).click()
    steps = page.evaluate('session.stop()')
    assert page.evaluate('exact') == [True]*3, steps
    assert [s['label'] for s in steps] == ['新建','项目名','保存']
    assert 'SENTINEL' not in str(steps)
    page.evaluate("""() => {
      document.body.innerHTML = '<main><button id="open">新建</button></main>';
      document.querySelector('#open').onclick = event => {
        event.currentTarget.textContent = '确认';
        history.pushState({},'', '/next');
      };
    }""")
    end = dict(steps[0],path='/next',text='点击“确认”',signature='确认',label='确认')
    page.evaluate(START,dict(version=1,title='新建',steps=[steps[0],end]))
    page.locator('#open').click()
    page.get_by_text('点击“确认”',exact=True).wait_for()
    page.locator('#open').click()
    assert page.evaluate('done')
    print('Dynamically mounted form and reused SPA control on a new route OK')


def ignored_labels(page):
    for caption in [
        '<div data-guide-ignore><label for="field">PRIVATE_SENTINEL</label></div>',
        '<label for="field" data-guide-ignore>PRIVATE_SENTINEL</label>',
        '<label for="field">公开字段<span data-guide-ignore>PRIVATE_SENTINEL</span></label>',
    ]:
        page.evaluate("""html => {
          document.body.innerHTML = html + '<input id="field" placeholder="公开字段">'
          window.session = Recorder.record()
        }""", caption)
        page.locator('#field').fill('INPUT_SENTINEL')
        steps = page.evaluate('session.stop()')
        assert len(steps) == 1 and steps[0]['label'] == '公开字段', steps
        assert 'SENTINEL' not in json.dumps(steps), steps
    print('Ignored labels and ancestors cannot name an external control')


def private_edits(page):
    for markup, recorded in [
        ('<input id="field" type="password">', False),
        ('<input id="field" data-guide-ignore>', False),
        ('<div id="field" contenteditable data-guide-ignore></div>', False),
        ('<div id="field" contenteditable></div>', True),
    ]:
        page.evaluate("""markup => {
          document.body.innerHTML = '<main>' + markup + '</main>';
          document.querySelector('#field').oninput = () => {
            document.querySelector('main').insertAdjacentHTML('beforeend',
              '<button id="PERSONAL_SENTINEL" aria-label="PERSONAL_SENTINEL">PERSONAL_SENTINEL</button>');
          };
          window.confidence=[];
          window.session=Recorder.record({onStep:(i,s,m)=>confidence.push(m.unique)});
        }""", markup)
        page.locator('#field').fill('PERSONAL_SENTINEL')
        page.locator('button').click()
        steps = page.evaluate('session.stop()')
        assert len(steps) == 1 + int(recorded), steps
        assert 'SENTINEL' not in json.dumps(steps), steps
        assert steps[-1]['label'] == '按钮' and not page.evaluate('confidence.at(-1)')
    print('Password, ignored and contenteditable edits all prevent later capture of reflected names and IDs')


def idle_and_cleanup(page, guide):
    page.evaluate("""() => {
      const queries = document.querySelectorAll.bind(document);
      window.counts={lookups:0,intervals:0};
      document.querySelectorAll=css=>{ counts.lookups++; return queries(css); };
      const repeat = window.setInterval;
      window.setInterval=(...args)=>{ counts.intervals++;return repeat(...args); };
    }""")
    page.evaluate(START, guide)
    unblocked(page,'#add')
    page.wait_for_timeout(250)
    before = page.evaluate('counts')
    page.wait_for_timeout(450)
    assert before == page.evaluate('counts') and not before['intervals']
    page.evaluate('document.querySelector("main").style.marginTop="23vh"')
    unblocked(page,'#add')
    page.evaluate('player.stop()')
    after = page.evaluate('counts')
    page.evaluate('document.querySelector("main").style.marginTop="8vh"')
    page.wait_for_timeout(200)
    assert after == page.evaluate('counts')
    assert not page.locator('[data-aigent]').count()
    print('No idle queries or intervals; placement responds to layout changes; observers disconnected on stop')


if __name__ == '__main__':
    PLAYER, RECORDER = bundles()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv('AIGENT_CHROME') or None)
        errors = []
        desktop = browser.new_context(viewport={'width':1280,'height':800})
        mobile = browser.new_context(viewport={'width':390,'height':844}, has_touch=True, is_mobile=True)
        guide = record(new_page(desktop, errors, True))
        follow(new_page(desktop, errors), guide, False)
        follow(new_page(mobile, errors), guide, True)
        reflected_input(new_page(desktop, errors, True))
        fresh_results(new_page(desktop, errors), guide)
        edge_cases(new_page(desktop, errors), guide)
        exact_labels(new_page(desktop, errors, True))
        spa(new_page(desktop, errors, True))
        ignored_labels(new_page(desktop, errors, True))
        private_edits(new_page(desktop, errors, True))
        idle_and_cleanup(new_page(desktop, errors), guide)
        assert not errors, errors
        browser.close()

