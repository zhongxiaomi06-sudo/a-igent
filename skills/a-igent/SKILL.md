---
name: a-igent
description: 用项目原有的 Playwright 验收生成并复验 Web 新手引导。
---

1. 读 AGENTS.md、产品改动和项目原有测试。选择一条可重复的本机用户任务，复用或补齐原操作与断言。仅用合成数据和隔离会话。禁止真实交易、外发和部署。
2. 在原测试中标明任务和最后一步后才出现的唯一可见结果 CSS。标题和选择器使用可公开的常量。JS 从 a-igent/playwright 导入 test 和 expect，取 guide fixture，在打开页面后、操作前调用 await guide('#receipt')。Python 同步测试从 aigent 导入 guide 和 replaying，用 with guide(page, title='任务名', success='#receipt'): 包住原操作及断言。复验时跳过无关任务。
3. 启动本地应用，执行 AGENTS.md 中接入的原 npm 命令。整套通过后引擎会复跑任务，逐步核对高亮与结果。确认命令成功且输出已嵌入。报告实际覆盖和限制。失败时检查目标唯一性、业务状态和静态资源白名单，保留断言，修正后重验。无需额外引导脚本或录制。
4. 若尚未接入原命令，优先用 a-igent init --script 脚本名。仅在保留旧接口时按 AGENTS.md 运行 a-igent accept 并独立走完访客流程，明确区分首步检查与完整复验。
