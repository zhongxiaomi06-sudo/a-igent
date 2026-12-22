# 005 任务

- [x] T001 核对宪章、旧包、MAOE 实际上游验收与复用依赖。
- [x] T002 [US1] src/setup.mjs 和 test/setup.test.mjs 接入原 npm 入口、迁移并安全还原。
- [x] T003 [P] [US2] src/playwright.mjs 和 Python 同步入口复用用例，src/browser/observe.js 检查每一步。
- [x] T004 [US2] src/runner.mjs、src/workflow.mjs 和 bin/a-igent.mjs 统一整套通过后发布，失败回滚。
- [x] T005 [P] [US2] test/playwright.mjs 验证安装包、主套件失败和后续步骤错位。
- [x] T006 [P] [US3] test/maoe.mjs 保留 Python 原操作和断言，去除重复 JavaScript 脚本。
- [x] T007 更新 README.md、项目技能、打包清单和 .github/workflows/verify.yml。
- [x] T008 复核与完整测试，记录 evidence.md，并配置同仓库 PR 运行完整验收。

FR1 对应 T002，FR2/3 对应 T003–T005，FR4 对应 T003/T007，FR5 对应 T005/T006，FR6 对应 T008。无未分配需求。T005/T006 可并行准备，最终复验依赖 T002–T004。

交付门禁由 GitHub 记录。仅当 PR 最终提交通过完整云端验收且无冲突时合并，合并后再次检查主分支。
