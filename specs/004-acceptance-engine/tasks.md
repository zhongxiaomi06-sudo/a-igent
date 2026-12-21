# 004 执行与核对

- [x] T001 依据 .specify/memory/constitution.md 约束梳理 MAOE、SDK 和交付范围。
- [x] T002 [P] [US1] 在 src/setup.mjs、test/setup.test.mjs 补项目接入、冲突及撤销。
- [x] T003 [P] [US2] 在 test/acceptance.mjs 添加已安装包的成功、隐私及回滚测试。
- [x] T004 [US2] 实现 src/acceptance.mjs、src/browser/observe.js 和 scripts/build.mjs 的测试执行、语义观察和结果门禁。
- [x] T005 [US2] 在 src/workflow.mjs、src/install.mjs、src/files.mjs 复用发布与失败回滚。
- [x] T006 [US1] 连接 bin/a-igent.mjs 和 skills/a-igent/SKILL.md，说明首次接入和重复验收。
- [x] T007 [US3] 用 test/maoe.mjs 安装真实打包件并在 MAOE 验证新访客业务。
- [x] T008 在 README.md、package.json、scripts/ 和 test/installed.mjs 更新分发与回归。
- [x] T009 运行 npm run verify，在 evidence.md 核验每条需求，完成收敛。
- [x] T010 [US3] 首次窄屏验收发现项目栏折叠，增加两种宽度的路径对比和 src/sdk/overlay.js 条件展开提示，在 test/maoe.mjs 从默认首页验证。
- [x] T011 [US2] 将不支持的交互、私密影子树、输入后动态标记和地址参数回显加入 src/browser/observe.js 与 test/acceptance.mjs 的拒绝或过滤范围。
- [x] T012 [US2] PR 复查发现网址片段会回显到按钮，旧结果重绘也能通过自动验收。在 src/browser/observe.js 拦截并在 test/acceptance.mjs 验证失败不写入。保留手写 v1 教程的播放兼容性。

T002、T003 可并行。T004–T006 组成验收命令。T007 依赖打包和 CLI。T009 最后运行。

## 交叉分析

FR1 对应 T002/T006，FR2、FR3、FR4 对应 T003–T005，FR5 对应 T008/T009，FR6 对应 T007。无冲突。预期风险为宿主白名单、异步结果、旧包迁移和脚本冲突，需用真实加载、负例和升级测试检查。
