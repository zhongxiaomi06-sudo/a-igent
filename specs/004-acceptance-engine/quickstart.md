# 快速复验

在仓库运行 npm ci 和 npm run pack:release。执行 npm run test:acceptance 验证受管安装、更新和失败回滚。运行 npm run test:maoe 获取指定公开快照并验证 MAOE。使用 MAOE_SOURCE 指向含固定提交的本地 Git 仓库可避免获取源码。npm run verify 包含原版 SDK、打包、真实浏览器及产品回归。前提及完整用法见根目录 README。
