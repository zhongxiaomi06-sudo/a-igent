# a-igent

**Codex 跑完项目原有的 Web 验收，访客就能在产品里跟着高亮完成同一个任务。**

v0.4.0 直接复用 Playwright Test 或 Python 同步 Playwright 的操作和业务断言。接入时让 Codex 在原测试里标出一项任务和成功条件。之后改功能时只维护业务测试。无需再录制、上传视频、维护第二套引导脚本或打开管理后台。

## 一次接入

在 Node.js 22+ 环境构建本地安装包。下面假设应用已经用 `npm run test:e2e` 执行 `playwright test`，并有自己的浏览器和本机测试服务。

```sh
# 在 a-igent 仓库
npm ci
npm run pack:release
ENGINE="$PWD/releases/a-igent-0.4.0.tgz"

# 在同一个终端切到 Web 应用
cd /path/to/web-app
npm install --save-dev "$ENGINE"
npx a-igent init --script test:e2e
```

只有一个符合条件的 Playwright Test 脚本时，可直接运行 `npx a-igent init`。它保留命令名，包装原脚本，并写入项目级 `AGENTS.md` 受管段和项目技能。已有测试文件和 Playwright 配置保留原样。让 Codex 读取更新后的项目说明，完成下面这一步。

### 让 Codex 标记原用例

可以直接告诉 Codex「在现有的新建项目验收中接入引导，保留测试里的操作和断言，跑原验收命令」。下面是对现有测试的全部改动示例。用例名会展示给访客。

```diff
-import {test,expect} from '@playwright/test'
+import {test,expect} from 'a-igent/playwright'

-test('新建项目', async ({page}) => {
+test('新建项目', async ({page,guide}) => {
   await page.goto('/')
+  await guide('#project-created')
   await page.getByRole('button',{name:'新建项目'}).click()
   await page.getByLabel('名称').fill('示例项目')
   await page.getByRole('button',{name:'保存'}).click()
   await expect(page.locator('#project-created')).toHaveText('示例项目')
 })
```

在页面加载完成、目标操作开始之前调用一次 `guide`。传入最后一步之后才出现、唯一可见的结果 CSS。保留原业务断言来验证结果的内容。用例中的其他可见操作也会进入路径，准备工作放在标记之前。使用宿主的 [Playwright Test fixture](https://playwright.dev/docs/test-fixtures)，项目中需安装 `@playwright/test`，本仓库验证版本为 1.66.1。

### 以后照常验收

```sh
npm run test:e2e
```

1. 完整执行原套件。只观察标记任务里的点击、填写和选择。整套测试通过、结果唯一且控件可定位后，生成候选引导。
2. 临时嵌入页面，在新进程里重新运行标记的用例。检查实际加载的脚本内容，打开引导，按原测试操作，逐步核对高亮位置、顺序、完成状态和业务断言。
3. 复验通过后保留嵌入。失败时命令返回非零，恢复本次更新前的受管文件。访客打开「新手引导」后自行操作。引擎不替访客点击，不会提交或部署应用。

**自动触发点是接入的 npm 命令。** 仅安装包、直接运行原始 `playwright test` 或结束 Codex 对话都不会生成引导。引擎生成和访客播放均不调用模型。Codex 阅读源码、编写或调整测试仍消耗会话 Token。

## Python 和真实 MAOE 验证

Python 项目用 npm 脚本指向现有同步测试，例如 `"test:e2e": "python3 ../tools/workspace_smoke.py"`。显式运行 `npx a-igent init --script test:e2e`。由包装命令提供 Python 模块路径。用 `with guide(...)` 包住原测试片段，若综合脚本还有其他业务，用 `if not replaying():` 在第二轮跳过无关段落。两轮都要在独立会话中准备好相同的起点。

```python
from aigent import guide, replaying

# page 已打开本地网页，下面的操作和断言沿用产品测试
with guide(page, title="新建项目", success="#project-created"):
    create_project("示例项目")
    assert project_title() == "示例项目"
```

[MAOE 测试](./test/maoe.mjs) 在隔离副本中直接执行[上游 Python 原用例](https://github.com/zhongxiaomi06-sudo/maoe/blob/8734838ea8362d0ec5ba737e62b0764d444ce05d/tools/workspace_smoke.py)的新建项目段。适配测试地址和静态资源白名单，保留业务操作与断言。桌面按四步操作，窄屏还需先打开项目栏。额外的访客测试用另一组数据检查刷新后内容是否保留，独立于引导生成。

```sh
# 在 a-igent 已打包并准备好 Python Playwright 和 Chrome 后
npm run test:playwright
npm run test:maoe
```

默认获取固定的公开快照。也可用 `MAOE_SOURCE` 指向含该提交的本地 Git 仓库，仅导出指定版本的文件。[验收记录与限制](./specs/005-playwright-acceptance/evidence.md)

## 接入边界

- 原命令支持 `playwright test`（可带 `--workers=正整数`），或 `python`、`python3` 加单个相对路径脚本。使用没有前后钩子的独立脚本，预留两轮运行时间。无合适脚本时先让 Codex 补齐项目的正常浏览器测试。0.3 的 `tests/acceptance.mjs` 和 `a-igent accept` 保留兼容，仅检查新访客首步。迁移用 `init --script`。
- 每次一个可重复的单页任务，支持一个或两个不同宽度。窄屏可多一次最前面的展开点击。用唯一控件名或稳定的 `data-guide-id`。静态 HTML 在入口旁生成 `a-igent.js`，标准 Vite、Create React App、Next.js App Router 使用 `public/a-igent.js`。宿主须允许同源脚本并在复验时提供新文件。
- 仅用于可信的本机 HTTP(S) 测试和合成数据。任务会执行两次，宿主负责重置数据、隔离网络请求及管理测试日志和 trace。禁止真实交易、外发、生产写入和使用真实密钥。引擎不保存表单值、页面 HTML 或 URL 查询。标题、控件名、定位信息和成功条件会公开，使用固定、无敏感信息的标记。
- 整页跳转、多窗口、跨域框架、封闭 Shadow DOM、Canvas 内部控件和原生 App 超出当前范围。移动宽度为浏览器模拟。收起的入口在挂载、改变视口和收起时尝试避开底部按钮，仍需检查动态布局。

## 文件、维护和退出

| 命令 | 作用 |
| --- | --- |
| `a-igent status` | 查看入口、播放器位置、步骤数和待润色项 |
| `a-igent brief` / `apply reply.txt` | 仅导出未缓存的动作名，校验并应用文案，支持 `--json` |
| `a-igent build` | 用现有源稿重建，不执行浏览器验收 |
| `a-igent detach` | 解除项目自动验收设置，保留网页上的引导和验收用例 |
| `a-igent remove` | 移除页面上的引导，保留源稿。若仍接入验收，下次成功时会重建 |
| `a-igent record <本机网址>` | 兼容旧版人工演示。重录需显式传 `--replace` |

`detach` 不改业务测试。彻底移除时由 Codex 撤下标记，恢复原测试导入，Python 还需去掉 `replaying()` 分支，再卸载依赖。

命令默认使用当前目录，或传 `--root 路径`。保存 `.a-igent/setup.json` 和 `.a-igent/install.json` 用于识别受管改动，勿手动覆盖生成文件。`.a-igent/guide.json` 是 v1 教程。路径更新前保留一份 `guide.previous.json`，相同验收重跑不会挤掉备份。手工编辑会在下一次验收时重新生成，推荐把改动放到用例或通过 `apply` 更新文案缓存。标题、步骤、控件名和定位信息会公开给访客，请避免把个人信息放入标记或路径。

支持单文档内一条主路径，可跨弹窗和局部更新。整页跳转、多窗口、跨域框架、封闭 Shadow DOM、Canvas 内部控件和原生 App 超出当前范围。静态 HTML 在入口旁生成 `a-igent.js`。标准 Vite、Create React App、Next.js App Router 使用 `public/a-igent.js`。自定义基址、白名单和缓存需在宿主验证。

## 自定义入口和开发验证

已有帮助按钮时可从 `a-igent` 导入 `play`、`validate`，或单独复制 [浏览器 SDK](./dist/a-igent-sdk.js)。在按钮回调执行 `play(guide)`。SDK 不包含录制器或测试驱动。开发侧兼容从 `a-igent/recorder` 导入 `record`。

`npm run check` 运行打包、单测、体积和 Token 基准。`npm run verify` 另跑已安装包、MAOE、浏览器 SDK 以及历史产品回归。需要 Python 3、Python Playwright 1.60.0、Chrome 和访问公开源码与依赖的网络。测试代码和宿主示例不随安装包分发。
