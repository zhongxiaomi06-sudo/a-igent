---
name: a-igent
description: Web 项目功能验收时从通过的浏览器用例生成并检查新手引导。
---

1. 读 AGENTS.md、改动的功能和现有验收。选一条新用户能完成的真实任务。在 tests/acceptance.mjs 复用或补全浏览器测试，导出 url、title、success 和默认异步函数 (page)。页面已打开。用合成数据执行操作并断言业务结果。success 是最后操作后新出现的唯一可见结果 CSS。
2. 窄屏需多点一次展开且操作可重复时，导出 narrow 指定宽度并按可见性展开。启动本机产品，运行 npm run acceptance。没有 package.json 时运行 a-igent accept。缺少稳定目标时检查控件名或加 data-guide-id。遇到静态资源白名单仅允许生成的 a-igent.js。失败应修正并重验，不得跳过断言、手写步骤或让用户录制。
3. 用独立会话从“新手引导”走完，换数据复查成果。报告用例、实际结果和限制。禁止真交易、外发、部署和使用真实密钥。
