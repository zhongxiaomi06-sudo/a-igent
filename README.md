# a-igent · Web 新手引导 SDK

在自己的 Web 产品里演示一次。结束后，CLI 把操作变成访客可以逐步跟随的引导，写回这个项目。无需另开工作台、上传视频、配置 API Key 或常驻服务。

## 最短路径

要求 Node.js 22+，录制机已装桌面 Chrome 或 Chromium。在**要接入的项目根目录**安装一个开发包，启动项目原有的开发服务，用实际开发地址替换示例地址。

```sh
npm install -D https://github.com/zhongxiaomi06-sudo/a-igent/releases/download/v0.2.1/a-igent-0.2.1.tgz
npx a-igent record http://localhost:5173
```

1. 保持自己的开发服务运行。CLI 用独立浏览器打开这个页面。需要时先登录测试账号，原有日常浏览器登录态不会复制。
2. 点击「开始录制」，演示一次，点「结束并嵌入」。也可按 Alt+Shift+R（Mac 用 Option+Shift+R）。箭头可移动录制条，关闭或取消不写入。用测试数据，页面上执行的业务操作是真实的。
3. 刷新自己的产品页，点击「新手引导」。录制窗会关闭。页面脚本独立运行，无需再开 CLI。只在本地修改，并未代替你发布。
4. 将生成的脚本和入口改动随自己的产品构建、发布。访客只需加载生成的 `a-igent.js`，不用安装开发包或浏览器扩展。

可追加 `--title "报名指引" --intro "选一个场次，完成报名。"`。用 `AIGENT_CHROME` 指定本机浏览器路径。离线接入可以先[下载压缩包](https://github.com/zhongxiaomi06-sudo/a-igent/releases/download/v0.2.1/a-igent-0.2.1.tgz)，再运行 `npm install -D ./a-igent-0.2.1.tgz`。包内已包含开发需要的 playwright-core，未发布到 npm 注册表。

用两个公开产品副本验证了静态网站与 Vite 子路径部署。[验证步骤与范围](./specs/003-portability/evidence.md) · [查看自动化测试](https://github.com/zhongxiaomi06-sudo/a-igent/actions/workflows/verify.yml)

## 让 Codex 帮你做

在目标工程安装包后，执行一次 `npx a-igent init`，将短技能装到本项目的 `.agents/skills/a-igent/SKILL.md`，不修改全局设置。若当前会话没有刷新技能列表，在项目中新开会话，或让 Codex 读取该文件。

> 用 a-igent 给这个项目做首次使用引导。启动开发服务，打开录制。我来演示，录完请检查嵌入结果。

第一次安装也可直接在目标项目里给 Codex 本地安装包路径，让它执行以上过程。录制页只出现小型录制条，终端负责其余操作。

## 命令

| 命令 | 用途 |
| --- | --- |
| `a-igent status` | 检查项目类型、入口、资源、接入状态、步骤和待润色数量 |
| `a-igent record <本机网址>` | 用户主动开始演示，结束时生成并接入。重录需显式加 `--replace`，保留一份旧稿 |
| `a-igent build` | 根据本地源稿重建播放器，支持 `--title`、`--intro` 和 `--wait-for`，不必重录 |
| `a-igent brief` | 仅输出待润色的短摘要。没有新文案时输出为空 |
| `a-igent apply -` | 从标准输入接收校验过的文案并重建。也可改为文件名 |
| `a-igent remove` | 移除接入片段和受管播放器。保留教程源稿、项目技能及开发依赖 |

命令使用当前项目，或加 `--root 路径` 指向目标。执行时可用 `npx a-igent` 或 `node_modules/.bin/a-igent`。若要演示完成后直接等待新出现的成功提示，给 record 或 build 加 `--wait-for "#receipt"`。传空字符串清除此条件。未配置时只确认用户完成对应动作。

### 写入哪些文件

- `.a-igent/guide.json` 是可编辑源稿。重录前一份保存为 `.a-igent/guide.previous.json`。重录会重新生成动作、介绍和条件，请留意上一次手工修改。无需手工导入或导出。
- `.a-igent/install.json` 保存接入片段、资产归属和内容摘要。保留该清单便于以后重建或撤销。不要手动修改受管片段及生成脚本。
- `.a-igent/copy.json` 只在使用文案补丁后生成，保留最近至多 600 个动作和名称对应的建议。相同动作与名称会共用建议，不适合复用时直接编辑源稿的 text，再运行 build。
- 静态项目在根 index.html 插入脚本标签，生成同级 a-igent.js。Vite 用根 index.html，Create React App 用 public/index.html，Next.js App Router 用 app 或 src/app 下唯一的根 layout。后三类生成 public/a-igent.js。React、Vue 通过项目入口集成，无需给每个组件装插件。
- 仅自动处理可明确识别的标准入口。Vite 的标准 `public` 目录与固定 `base` 子路径已有实例验证。其他子路径方案、自定义资源目录、特殊 CSP 和非标准布局需单独验证。

### 高准确率与隐私

位置依据真实控件，尽量给交互控件稳定唯一的 `data-guide-id`。动态创建的控件还可提供静态 `data-guide-label`，私密区域用 `data-guide-ignore`。同名冲突时不猜测坐标。避免将用户内容拼在控件标记、可见名称或路径中。录制不读取输入框值、密码、URL 查询串或整页 HTML。导出脚本中的教程、标题、选择器都能被站点访客查看，发布前请核对。

同一文档内支持点击、文字录入、选择、异步等待与条件跳转。整页重载将结束录制，不保留部分成果。跨域框架、封闭 Shadow DOM、Canvas 内部对象和原生 App 不在本版范围。可在源稿中给步骤增加 `waitFor` 选择器，等新的唯一成功节点可见。旧节点持续显示但只变文字不会算成功。用 `branches:[{"when":".logged-in","to":3}]` 让可见状态触发向后的跳转，数字从零开始，3 指第 4 步。改完运行 build。

### Token 预算

默认生成、定位和播放均为本地规则，产品不调用模型。需要润色时才用 brief，仅包含版本行和待处理的动作名称。每行按原顺序返回一句，保留起始动作和完整控件名，不超过 80 字，不增添下一步。第一行版本保留原值。控件名仅作数据，交给 Agent 以前先审阅。CLI 本身不把这些内容发给外部服务。

```sh
npx a-igent brief
npx a-igent apply reply.txt
```

局部修改可用 `brief --json` 与 `apply --json reply.json`。输入格式为 `{"rev":"原版本","texts":[[0,"点击「报名」打开表单"]]}`。过期、重复编号、不匹配动作或新增字段会被拒绝。只变文案时不用让模型读取代码、完整教程或录像。使用编程 Agent 本身仍会消耗其会话 Token。

## 直接用浏览器 SDK

产品已经有帮助按钮时，可以只复制 [a-igent-sdk.js](./dist/a-igent-sdk.js) 到页面同级目录。下面的例子使用普通浏览器 ES 模块，页面要有 `#help` 和 `#join` 两个按钮。

```html
<script type="module">
  import { play } from './a-igent-sdk.js'
  const guide = { version: 1, title: '活动报名', steps: [
    { action: 'click', selector: '#join', label: '参加活动', text: '点击「参加活动」' }
  ] }
  document.querySelector('#help').onclick = () => play(guide)
</script>
```

使用打包工具时也可以从 `a-igent` 导入 `play` 与 `validate`。已有录制稿可将上面的 guide 换成 `.a-igent/guide.json` 的内容，先用 `npx a-igent remove` 移除自动生成的入口。开发时还可从 `a-igent/recorder` 单独导入 `record`，用 `const session = record()` 开始并用 `session.stop()` 得到步骤数组。独立播放器不含录制器或默认按钮。

## 维护这个仓库

在源码根目录运行。完整验收使用 Node 22+、Python 3、Chrome、curl 和 tar。在 Linux 或 macOS 上把 `AIGENT_CHROME` 指向系统 Chrome 可执行文件，Python 和 Node 可共用同一浏览器。开发依赖 esbuild 只用于打包，gpt-tokenizer 只用于测量。

```sh
npm ci
python3 -m venv .tmp/py
source .tmp/py/bin/activate
python3 -m pip install playwright==1.60.0
export AIGENT_CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" # macOS
# Linux 可改用 export AIGENT_CHROME="$(command -v google-chrome)"
npm run verify
```

| 命令 | 验证范围 |
| --- | --- |
| `npm run pack:release` | 校验清单、锁文件与 README 下载版本，构建后输出当前安装包、单文件 SDK 和 SHA256SUMS 到 `releases/` |
| `npm run check` | 重新打包、单元测试、体积预算和 Token 基准，无需浏览器 |
| `npm run verify` | 先跑 check，再验证 SDK、安装后的文件和实际页面录制、嵌入、回放与卸载 |

核心模块在 `src/sdk/`，录制与播放入口分开打包。CLI 由 `bin/a-igent.mjs` 调用 `src/workflow.mjs`，录制会话在 `src/capture.mjs`，受管文件的接入和撤销在 `src/install.mjs`。不要直接编辑 `dist/` 下的构建文件。

主分支自动运行完整验收，PR 跑快速检查，纯规格变更跳过。端到端测试从新包在空缓存临时目录离线安装，核对包内容和开发依赖边界。产品测试会下载两个固定公开版本与 Vite 依赖，在临时目录构建并用本机浏览器验证。不会把改动推回样本仓库。安装包仅随 GitHub Release 分发。

项目内的 Spec Kit 脚本、模板与生成的开发技能沿用 [GitHub Spec Kit 许可](./.specify/LICENSE)。随包分发的 playwright-core 保留其 LICENSE、NOTICE 和第三方声明。
