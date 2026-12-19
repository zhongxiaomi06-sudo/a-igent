# a-igent 跨项目验收

## 0.2.1 录制隐私和发布一致性

[v0.2.1](https://github.com/zhongxiaomi06-sudo/a-igent/releases/tag/v0.2.1) 对应 [受测提交](https://github.com/zhongxiaomi06-sudo/a-igent/commit/2c30067289665be8c00bd53c4fb8e43e0858b75a)。本地和云端都已通过。

| 验收入口 | 实测结果 |
| --- | --- |
| [主分支源码](https://github.com/zhongxiaomi06-sudo/a-igent/actions/runs/50475614705) | 27 项 Node 测试、Python 浏览器回归、打包、大小与分词基准、独立安装及下表的所有产品场景通过 |
| [公开下载包](https://github.com/zhongxiaomi06-sudo/a-igent/actions/runs/50475654249) | 从 Release 重新下载、核对两个文件的 SHA-256、比对 SDK 构建内容、空缓存安装、独立播放、录制及两款产品共 18 次高亮核对全部通过 |
| README 安装地址 | 在独立空项目中安装后，CLI 版本为 0.2.1，status、init 和已安装文件检查通过 |

macOS 发布包与 Linux 在相同提交上另行打包的 tgz 校验值不同，尚未验证跨平台逐字节可复现构建。单文件 SDK 两端完全一致。实际下载文件应比对 [Release 的 SHA256SUMS](https://github.com/zhongxiaomi06-sudo/a-igent/releases/download/v0.2.1/SHA256SUMS)，云端另行直接对该下载包验收。

| 公开文件 | SHA-256 |
| --- | --- |
| a-igent-0.2.1.tgz | `2a77cdc24c871c95ea2816e7eb378d842b20ca5fc37f8e5561c006022afeadfd` |
| a-igent-sdk.js | `48c4b1629a32f55d57e45354b19f00e2aa0de0d9c806c4e567557d45f19d62f1` |

修复前，忽略区域的 label 如果通过 for 指向外部输入框，合成私密标记会写入教程的 label、signature 和 text。修复后标签自身、祖先或其中一段文字被标为忽略时，三个回归样本都只得到「公开字段」，不含输入内容或私密标记。旧教程不会被自动改写，先前录制过这类表单的作者应检查已有稿件，必要时重新录制。

本地与主分支统一执行 `npm run verify`。版本来自 package.json。重新构建分发文件后，离线安装到空缓存目录，核对包版本、入口、依赖、源码与产物内容，随后再执行产品流程。将 0.2.0 压缩包交给 0.2.1 验收脚本，预期的版本不匹配错误在浏览器启动前发生。

## 0.2.0 历史发布记录

[公开版本 v0.2.0](https://github.com/zhongxiaomi06-sudo/a-igent/releases/tag/v0.2.0) 与 [GitHub Actions 运行记录](https://github.com/zhongxiaomi06-sudo/a-igent/actions/runs/50474342920) 指向同一份 [受测源码](https://github.com/zhongxiaomi06-sudo/a-igent/commit/d38e60d862fd18ce15c372a87e7fd7167b92e488)。Ubuntu 24.04、Node 22 和 Chrome 158.0.8127.88 环境中，27 项 Node 测试、Python 浏览器回归、体积与 Token 样本、离线安装、单文件播放器和下列两款产品的四组场景均通过。

发布后通过公开地址重新下载并逐字节比对。以下两份文件的 SHA-256 与 GitHub Actions 日志及 [校验文件](https://github.com/zhongxiaomi06-sudo/a-igent/releases/download/v0.2.0/SHA256SUMS) 一致。

| 发布物 | SHA-256 |
| --- | --- |
| a-igent-0.2.0.tgz | `603ff89c748a44590bcdb7fc1adb2b3a8c4db1669771cb9ffac362fdee33ecc9` |
| a-igent-sdk.js | `6a9b2cf419301078d0284b623709b435aa1ae9a59bdcd2dcd35aa1cd48c0c118` |

在另一个空项目中从公开 Release URL 直接安装，确认 `status` 能识别 HTML 入口，`init` 生成项目技能，`play`、`validate` 和 `record` 均能导入。重新下载的包另跑一遍离线安装、录制、嵌入、独立播放器、重录和撤销，全部通过。

## 可复现的验证范围

| 样本 | 操作 | 页面结果 |
| --- | --- | --- |
| [Y2K Loop Lab 固定提交](https://github.com/zhongxiaomi06-sudo/y2k-loop-lab/tree/d82c6386bd51e05626df86b4a4d93e55cb7cbb7a/build) | 选 Night drive，生成候选，选 Afterimage，保留，混音，保存 | 6 步后显示 Hard Reset、104 BPM 和 00:15 |
| [VibePPT 固定提交](https://github.com/zhongxiaomi06-sudo/vibe_ppt_zxm12138/tree/fb9441f42730986667506185574c35a5d5ffba0a) | 切换到文字创作，填主题，进入工作台 | 3 步后有「文字输入中」，标题与工作区均为访客主题 |
| 内置报名样本 | 打开表单，输入昵称，选择场次，确认 | 4 步后显示新的成功回执，误点不推进 |
| 单文件播放器 | 自定义入口启动，再点击业务按钮 | 完成回调触发，无默认入口，页面没有请求额外模块 |

本机 Chrome 已验证两个产品的桌面宽度 1366 和触屏模拟宽度 390，共 4 个完整流程、18 次目标核对。每一步使用独立于录制器的业务定位，比较高亮与控件的位置和大小，四项误差均小于 2 CSS 像素。播放使用新上下文。VibePPT 在录制与播放前各做一次 Vite 生产构建，验证子路径下的脚本地址、输入值不随录制稿导出和输入主题可更换。两个副本都只加载一份引导脚本，移除后入口与原文件逐字一致。

## 复现

使用 Node 22+、Chrome、Python Playwright 1.60.0。按 [README](../../README.md) 中的维护命令运行。工作流 [Browser acceptance](../../.github/workflows/verify.yml) 在主分支运行完整验收，PR 运行快速检查，纯规格更新跳过。Release 发布后直接下载验收。手动重跑时选中 published 可验证对应版本的下载包。任务使用标准 Ubuntu 24.04、只读权限和 7 分钟上限。跨项目验证仅下载两个固定提交和 Vite 的锁定依赖，使用合成数据。样本的浏览器网络限制在临时本地站点。

## 成本与限制

0.2.1 单文件浏览器模块为 12,595 B，gzip 5,754 B。固定四步引导含默认入口，gzip 6,833 B。播放和录制均无模型调用。分词对照和人工文案缓存范围见 [本地基准](../002-cli-guides/evidence.md)。

上述产品均为固定版本，结论仅覆盖列出的操作。触屏为 Chromium 模拟，未做 iOS、Android 真机、Safari 或真人新手可用性测试。VibePPT 验证到主题进入工作台，未验证实际生成幻灯片。未向样本仓库写入代码，未部署它们的线上站点。
