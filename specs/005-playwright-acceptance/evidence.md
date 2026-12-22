# v0.4.0 验收记录

## 接入和复验

以 [MAOE 8734838](https://github.com/zhongxiaomi06-sudo/maoe/tree/8734838ea8362d0ec5ba737e62b0764d444ce05d) 的 web 目录和 [workspace_smoke.py](https://github.com/zhongxiaomi06-sudo/maoe/blob/8734838ea8362d0ec5ba737e62b0764d444ce05d/tools/workspace_smoke.py) 为输入。使用临时目录和本机测试数据。测试代码、打包文件、公开仓库三者分开检查。

[接入测试](../../test/maoe.mjs) 安装由当前源码生成的 0.4.0 包，给已有 Python 命令添加 npm 入口。将上游的页面地址从文件改为本机 HTTP 服务，沿用 MAOE 的处理器和 /maoe/ 前缀，仅开放测试所需的本地 GET 和同源 a-igent.js。原新建项目操作与断言保持一份。插入 guide 作用域并在复验时跳过前后不相关的任务。原仓库和实际用户数据均未改动。

运行一次 npm run test:e2e 触发两阶段。完整套件成功之后才暂存新引导。新进程重新执行原任务，打开真实入口，验证脚本摘要、各步高亮位置和次序、最后一步新出现的结果、播放器完成状态与原业务断言。主套件失败不会更新，复验失败恢复受管文件。不会回滚宿主测试的业务操作，任务必须能在隔离数据上重复。

## 覆盖范围

| 检查 | 通过标准 |
| --- | --- |
| [脚本接入](../../test/setup.test.mjs) | 自动识别、显式指定、迁移、重复安装、撤销和防止覆盖宿主修改 |
| [Playwright Test](../../test/playwright.mjs) | 真实包安装，原命令保留，复验只选目标测试，完整套件报告保留，三步变四步自动更新 |
| 阻止错误更新 | 未标记、跳过、密码、查询参数出现在标题里、其他测试失败、末步按钮改名、业务断言错误、服务缓存旧脚本 |
| MAOE 1440 × 900 | 新建项目、填写项目名、填写想法、开始梳理，共四步 |
| MAOE 390 × 844 | 多一步打开项目栏。收起的引导入口不拦截原产品操作 |
| 独立访客 | 用不同输入跟随所有高亮，刷新后检查标题和正文。空白想法保持表单可见，不能显示完成 |
| MAOE 失败和撤销 | 连续生成两次内容稳定。整套末尾异常阻止写入，复验末尾异常恢复旧文件，撤销和移除还原原入口及命令 |

## 复现和边界

本机 npm run verify 通过，51 项单测均通过。安装包、旧版兼容、上述 Playwright Test 与 MAOE 场景、SDK 浏览器测试、静态与 Vite 产品回归均完成。独立安装包通过 TypeScript 5.9.3 的 NodeNext 严格类型检查。额外验证两个命名项目、两个并发 worker 和同一行声明的参数化用例。第一轮运行四项，复验只运行目标任务的两个宽度。

使用 Node 22+、Chrome、Python 3 和 Python Playwright 1.60.0。执行 npm ci 和 npm run verify。只复现 MAOE 可先运行 npm run pack:release，再执行 npm run test:maoe。仓库测试使用 @playwright/test 1.66.1。该依赖只用于开发，未带入生产播放器。

本机独立 SDK gzip 5,903 B，标准四步样例 7,089 B，MAOE 含折叠入口和业务结果条件 7,231 B。引擎和播放器的模型调用均为零。宿主测试的日志、报告及可选 trace 由项目管理，验收应使用合成数据。

模拟触控不等于手机真机测试。本轮覆盖单页、一个任务、最多两个宽度。入口只在挂载、视口变化和收起时检测下方控件，无法保证避让后续所有动态浮层。成功条件和公开标题需要在原验收里明确指定。Codex 不运行已接入命令时不会触发生成。

[同仓库 PR 检查](https://github.com/zhongxiaomi06-sudo/a-igent/actions/workflows/verify.yml?query=branch%3A005-playwright-acceptance) 运行完整 verify。实际提交、云端结果和合并记录以 GitHub 对应 PR 为准。
