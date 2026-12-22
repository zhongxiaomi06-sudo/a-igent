# a-igent

**把浏览器验收测试变成网页里的新手引导。** a-igent 复用 Playwright 在浏览器里实际执行的操作。开发者只维护一份业务测试，访客在自己的页面上跟着高亮，亲手完成同一个任务。

- **首次接入**　安装引擎，接入项目的 npm 验收命令，让 Codex 在原测试里标出任务起点和成功条件。
- **日常开发**　运行接入过的命令，例如 `npm run test:e2e`。整套测试通过后，引擎自动生成、嵌入并逐步复验引导。
- **产品更新**　如果流程多了一步，更新原测试再验收即可。无需录屏，也无需另写引导脚本。

> **v0.4.0 使用主分支源码安装。** [Releases](https://github.com/zhongxiaomi06-sudo/a-igent/releases) 里的 v0.2.1 是旧版，不支持下面的验收流程。

## 访客会看到什么

以 [MAOE](https://github.com/zhongxiaomi06-sudo/maoe/tree/8734838ea8362d0ec5ba737e62b0764d444ce05d) 为例。访客在页面右下角点 **新手引导 → 开始引导**，页面依次高亮真实控件。

| 步骤 | 访客在 MAOE 里做什么 |
| --- | --- |
| 1 | 点击「新建项目」 |
| 2 | 填写自己的项目名称 |
| 3 | 写下自己的想法 |
| 4 | 点击「开始梳理」，等项目正文出现 |

窄屏上多一步「打开项目栏」。引导不会替访客点击或填入测试数据。访客只填空格就提交，表单会保持打开，引导也不会显示完成。

在 MAOE 的测试副本里，桌面 4 步和模拟手机 5 步都已通过。换一组数据填写后刷新，项目名和正文仍然保留。[查看验收记录](./specs/005-playwright-acceptance/evidence.md)

## 用 Codex 接入

把「新建项目」换成你希望用户学会的任务，然后把这段话发给 Codex。

> 请按 <https://github.com/zhongxiaomi06-sudo/a-igent> 的 README 接入引擎。复用「新建项目」的 Playwright 测试，保留原操作和断言，标记起点和成功条件。使用可重复的本地测试数据，跑原来的 npm 验收命令。确认引导已嵌入并通过复验，告诉我在哪里体验。不要另写引导脚本或部署应用。

**还没有浏览器测试？** 先让 Codex 为这项功能补一条正常的业务验收。引擎需要看到浏览器实际完成任务，仅读取源码、安装依赖或结束一次 Codex 对话都不会生成引导。

## 第一次接入需要改什么

<details>
<summary>展开查看安装命令和 Playwright Test 用例改动</summary>

假设应用的 `package.json` 已有 `"test:e2e": "playwright test"`，并已配置本机测试地址、浏览器和 `@playwright/test`。如果你的脚本叫别的名字，把下文的 `test:e2e` 换成它。

### 1. 安装并接入原命令

使用 Node.js 22+。先在应用目录外构建安装包。

```sh
git clone https://github.com/zhongxiaomi06-sudo/a-igent.git
cd a-igent
npm ci
npm run pack:release
```

把生成的 `releases/a-igent-0.4.0.tgz` 放到应用的 `vendor/` 目录（示例路径），确保团队和 CI 也能读到这个包。然后在**应用根目录**执行下面两行。

```sh
npm install --save-dev ./vendor/a-igent-0.4.0.tgz
npx a-igent init --script test:e2e
```

`init` 将脚本内容改为 `a-igent run -- playwright test`，保留 `test:e2e` 这个名字，并写入项目的 `AGENTS.md` 和 Codex 技能说明。**它不会自动改测试文件。** 下一步需要由 Codex 或开发者标记用例。

### 2. 在原测试里标记一次

下面是根据[仓库集成测试](./test/playwright.mjs)简化的「活动报名」示例。改动只有导入、增加 `guide` 参数和调用一次 `guide()`。点击、填写和业务断言都沿用原测试。

```diff
-import {test, expect} from '@playwright/test'
+import {test, expect} from 'a-igent/playwright'

-test('活动报名', async ({page}) => {
+test('活动报名', async ({page, guide}) => {
   await page.goto('/')
+  await guide('#receipt')
   await page.getByRole('button', {name: '开始报名'}).click()
   await page.getByLabel('昵称').fill('示例用户')
   await page.locator('#send').click()
   await expect(page.locator('#receipt')).toHaveText('报名成功')
 })
```

- **从哪里开始**由 `guide()` 的位置决定。把登录、准备数据和打开页面放在它之前。用例名「活动报名」会成为公开的引导标题。
- **怎样算成功**由 `#receipt` 和原断言共同决定。提交前回执不可见，提交后选择器必须只匹配一个节点且它已可见。原断言继续检查内容是否为「报名成功」。

</details>

<details>
<summary>Python 同步 Playwright 项目怎么接入（MAOE）</summary>

按上方示例构建并安装引擎。在 Web 项目的 `package.json` 中用 `"test:e2e": "python3 ../tools/workspace_smoke.py"` 调用现有脚本，再运行 `npx a-igent init --script test:e2e`。接入后的 npm 命令会为脚本提供 `aigent` 模块路径。

下面是 [MAOE 接入测试](./test/maoe.mjs) 对[上游用例](https://github.com/zhongxiaomi06-sudo/maoe/blob/8734838ea8362d0ec5ba737e62b0764d444ce05d/tools/workspace_smoke.py)的改动示意。`sidebar`、`form` 和 `read` 都来自原测试。

```python
from aigent import guide, replaying

# 两轮都要打开本地页面，并准备好同样的初始状态
with guide(page, title="新建项目",
           success='#paper article.doc:has([data-do="draft"]) #part0 .textBlock'):
    sidebar("new")
    form(name="第二个项目", source="一次独立的尝试")
    assert read()[0] == "一次独立的尝试"
```

Python 复验会重新启动整份脚本。若还有其他业务段落，用 `if not replaying():` 包住它们，避免重复执行。MAOE 的测试副本还把页面改为本机 HTTP 地址，并在静态资源白名单中允许 `a-igent.js`。

</details>

## 以后每次验收

启动本机应用，沿用项目原来的命令。直接运行 `npx playwright test` 会绕过引擎。

```sh
npm run test:e2e
```

1. **先跑整套测试。** 引擎只从标记的任务提取点击、填写和选择操作。没有标记时会报错。整套通过后，才把引导写入应用。
2. **再跟着引导走一遍。** 引擎在新进程里复跑任务，核对网页加载的脚本、每一步高亮的位置与顺序、最后的成功标志和业务断言。Playwright Test 复验只选中标记的用例。
3. **确认结果。** 终端出现「整套验收和逐步引导复验通过 · 已嵌入」后，刷新任务所在页面即可体验。要让线上访客看到引导，仍需按应用原有流程发布。

如果复验失败，引擎会尝试恢复本次修改的文件。**测试产生的业务数据不会回滚**，请使用能重复执行的隔离环境和模拟数据，避开真实支付、发信和删除操作。

## 当前支持范围

| 关心的问题 | v0.4.0 的行为 |
| --- | --- |
| 能接哪些项目？ | 静态 HTML、标准 Vite、Create React App、Next.js App Router。仅在本机 HTTP(S) 页面验收，复验时页面必须能加载最新的同源脚本。 |
| 支持哪些命令？ | `playwright test` 可带 `--workers=N`（正整数），或 `python` / `python3` 加一个相对路径脚本。使用没有前后钩子的独立 npm 脚本。 |
| 能覆盖整个应用吗？ | 一次一条单页任务，支持一到两个不同宽度。窄屏可多一次开头的展开点击。整页跳转、多窗口、跨域框架、Canvas 内部控件和原生 App 暂不支持。 |
| 会调用模型或保存输入吗？ | 引擎生成和播放均不调用模型，Codex 本身仍消耗 Token。引导不保存输入值。标题、控件名和定位信息会随网页公开，测试日志和 trace 由应用项目管理。 |

<details>
<summary>生成的文件、维护命令与旧版迁移</summary>

`.a-igent/guide.json` 保存步骤。静态 HTML 的播放器位于入口旁，其他受支持的项目使用 `public/a-igent.js`。引擎会在页面入口或根布局里插入脚本引用。保留 `.a-igent/setup.json` 和 `.a-igent/install.json`，引擎靠它们识别自己改过的内容。

| 在应用目录运行 | 效果 |
| --- | --- |
| `npx a-igent status` | 查看接入位置和步骤数 |
| `npx a-igent build` | 从已有引导重建播放器，不执行浏览器验收 |
| `npx a-igent brief` / `npx a-igent apply reply.txt` | 导出待润色的动作与控件名，应用文案并重建 |
| `npx a-igent detach` | 撤销自动接入，保留页面引导和测试代码 |
| `npx a-igent remove` | 从页面移除引导并保留源稿。仍接入验收时，下次成功会再次生成 |
| `npx a-igent record <本机网址>` | 可选的手动演示入口 |

彻底卸载前，先撤销接入并移除页面引导，再还原测试中的导入和标记。Python 脚本还需撤下 `replaying()` 分支。

旧版 `a-igent accept` 仍读取 `tests/acceptance.mjs`，新访客复验只检查首步。迁移时用 `init --script` 指定现有验收命令。已有帮助按钮的产品也可以单独使用[浏览器 SDK](./dist/a-igent-sdk.js) 的 `play(guide)`。

</details>

<details>
<summary>在 a-igent 仓库复现验收</summary>

完成打包后，准备 Chrome、Python 3 和 Python Playwright 1.60.0。仓库的 Playwright Test 版本为 1.66.1。

```sh
npm run test:playwright
npm run test:maoe
```

MAOE 测试默认下载固定的公开快照，也可以用 `MAOE_SOURCE` 指向含该提交的本地 Git 仓库。`npm run verify` 运行完整回归。

</details>
