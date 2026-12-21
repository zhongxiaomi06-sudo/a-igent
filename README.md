# a-igent

让 Codex 验收 Web 功能时，顺手把通过的操作变成产品里的新手引导。

在项目里接入一次。之后你可以直接说「验收新建项目，检查输入的想法能不能保存」。Codex 读功能实现和已有测试，运行浏览器验收。a-igent 在通过后生成步骤，嵌入网页，再用全新会话检查新版本是否加载。访客点击 **新手引导**，在自己的页面上完成操作。

没有独立工作台、录屏上传或视频理解。开发者无需再演示一遍。引擎生成和访客播放均不调用模型。Codex 阅读代码和编写测试仍消耗会话 Token。

## 一次接入

使用 Node.js 22+ 和本机 Chrome 或 Chromium。可以设置 `AIGENT_CHROME` 指定浏览器。以下命令从当前源码构建 0.3.0 安装包，无需 npm 发布权限。

```sh
# 在 a-igent 仓库
npm ci
npm run pack:release
ENGINE="$PWD/releases/a-igent-0.3.0.tgz"

# 在你的 Web 应用根目录
cd /path/to/web-app
npm install --save-dev "$ENGINE"
npx a-igent init
```

`init` 写入项目级 `AGENTS.md` 的受管段、项目技能和验收命令。已有 `npm run acceptance` 时会保留原命令，尝试接入 `postacceptance`。冲突时会说明原因。无需全局设置或手动启动技能。当前会话若未读取新指令，让 Codex 重新读取该目录的 AGENTS.md 即可。

## 之后怎样验收

Codex 按项目约定维护一条最有价值的用户路径。已有浏览器测试可提取并复用其中的函数。缺少用例时由 Codex 从源码补出。启动本机服务后，运行 `npm run acceptance`。也可以直接运行 `npx a-igent accept`，这只执行引擎管理的用例。

**自动化的触发点是项目验收命令**。仅安装依赖、结束 Codex 对话、执行任意测试或在浏览器中随意操作，都不会改写页面。引擎不读取 Codex 的私有会话或观看屏幕。

下面展示 Codex 维护的 `tests/acceptance.mjs` 接口。页面已打开，代码只做产品操作和断言。无需声明教程步骤或使用录制 API。

```js
import assert from 'node:assert/strict'

export const url = 'http://127.0.0.1:5173/'
export const title = '创建项目'
export const success = '#project-created'

export default async function (page) {
  await page.getByRole('button', {name:'新建项目'}).click()
  await page.getByLabel('项目名称').fill('示例项目')
  await page.getByRole('button', {name:'创建', exact:true}).click()
  await page.locator(success).waitFor()
  assert.equal(await page.locator('h1').innerText(), '示例项目')
}
```

- `AIGENT_URL` 可覆盖 `url`，适用于动态端口。只允许本机 HTTP(S)，测试浏览器限制同源请求。只在可信项目运行，测试模块拥有本机 Node 代码权限。用合成数据，避开支付、发信、删除及线上服务。
- 若小屏会折叠主入口，Codex 可在用例中导出 `export const narrow = 390`，用可见性判断是否需要先展开菜单。这样会在独立浏览器会话中多跑一次业务测试，仅用于能安全重复的操作。引擎要求两条路径完全一致，或窄屏仅多一次开头的点击。访客跟随时按控件可见性决定是否提示展开。
- `success` 要匹配最后一步产生的唯一可见节点，例如新建后的详情区。执行最后一步前，该目标必须不存在或不可见。重绘已有的成功提示也会被拒绝。业务断言失败应抛错。测试函数限时 60 秒。
- 引擎根据实际点击、输入和选择生成步骤。同名控件有歧义时请使用稳定的 `data-guide-id`。可用 `data-guide-label` 指定固定说明。自动验收不采信填写表单后才创建的控件标记。输入值、密码、整页 HTML、查询串和截图不进入教程。涉及私密控件或 `data-guide-ignore` 的路径会被拒绝。请用可见按钮提交，避免键盘快捷键。
- 业务验收通过后才会尝试写入。新会话需加载与本次生成内容一致的播放器、打开引导并高亮首个控件。失败时撤销本次写入，保留原文件。不会自动提交、部署或代替访客点击。完整的访客业务流程仍需单独复验。
- 若通过 npm 的 `postacceptance` 衔接，请确保没有启用 `ignore-scripts`，并核对引擎的嵌入报告。跳过生命周期脚本时请在原验收通过后单独运行 `npx a-igent accept`。

## MAOE 实例

在 [MAOE 的固定版本](https://github.com/zhongxiaomi06-sudo/maoe/tree/8734838ea8362d0ec5ba737e62b0764d444ce05d) 复用新建项目的业务要求。隔离副本使用原 Web 界面和 HTTP 处理器，保留 `/maoe/` 前缀。服务器有静态资源白名单，需要允许 `/a-igent.js`。引擎不会放宽宿主的访问策略。该项目的 Python 综合测试由 Codex 提取为独立的 [浏览器用例](./test/fixtures/maoe.acceptance.mjs)。

```sh
# 在 a-igent 完成打包后运行
npm run test:maoe
```

可以用 `MAOE_SOURCE` 指向含指定提交的本地 Git 仓库。默认从公开仓库取固定快照。测试使用临时副本，不读取用户工作区里的未提交文件或密钥。参见[真实验收过程和已知限制](./specs/004-acceptance-engine/evidence.md)。

## 文件、维护和退出

| 命令 | 作用 |
| --- | --- |
| `a-igent status` | 查看入口、播放器位置、步骤数和待润色项 |
| `a-igent brief` / `apply reply.txt` | 仅导出未缓存的动作名，校验并应用文案，支持 `--json` |
| `a-igent build` | 用现有源稿重建，不执行浏览器验收 |
| `a-igent detach` | 解除项目自动验收设置，保留网页上的引导和验收用例 |
| `a-igent remove` | 移除页面上的引导，保留源稿。若仍接入验收，下次成功时会重建 |
| `a-igent record <本机网址>` | 兼容旧版人工演示。重录需显式传 `--replace` |

命令默认使用当前目录，或传 `--root 路径`。保存 `.a-igent/setup.json` 和 `.a-igent/install.json` 用于识别受管改动，勿手动覆盖生成文件。`.a-igent/guide.json` 是 v1 教程。路径更新前保留一份 `guide.previous.json`，相同验收重跑不会挤掉备份。手工编辑会在下一次验收时重新生成，推荐把改动放到用例或通过 `apply` 更新文案缓存。标题、步骤、控件名和定位信息会公开给访客，请避免把个人信息放入标记或路径。

支持单文档内一条主路径，可跨弹窗和局部更新。整页跳转、多窗口、跨域框架、封闭 Shadow DOM、Canvas 内部控件和原生 App 超出当前范围。静态 HTML 在入口旁生成 `a-igent.js`。标准 Vite、Create React App、Next.js App Router 使用 `public/a-igent.js`。自定义基址、白名单和缓存需在宿主验证。

## 自定义入口和开发验证

已有帮助按钮时可从 `a-igent` 导入 `play`、`validate`，或单独复制 [浏览器 SDK](./dist/a-igent-sdk.js)。在按钮回调执行 `play(guide)`。SDK 不包含录制器或测试驱动。开发侧兼容从 `a-igent/recorder` 导入 `record`。

`npm run check` 运行打包、单测、体积和 Token 基准。`npm run verify` 另跑已安装包、MAOE、浏览器 SDK 以及历史产品回归。需要 Python 3、Python Playwright 1.60.0、Chrome 和访问公开源码与依赖的网络。测试代码和宿主示例不随安装包分发。
