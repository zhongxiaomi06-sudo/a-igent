# 复用选择

[Playwright fixtures](https://playwright.dev/docs/test-fixtures) 能在同一用例前后运行检查。执行整套测试的进程退出后再接入，覆盖测试失败和清理失败。使用 Playwright 自带的选测能力复验目标用例，避免再次执行其他任务。保留宿主 reporter，避免采集 trace 或自行实现浏览器驱动。

[MAOE 原用例](https://github.com/zhongxiaomi06-sudo/maoe/blob/8734838ea8362d0ec5ba737e62b0764d444ce05d/tools/workspace_smoke.py) 用 Python 管理独立上下文。仅为原验收段增加作用域，复验跳过不相关操作。继续使用现有轻量播放器，避免本次变更影响访客。
