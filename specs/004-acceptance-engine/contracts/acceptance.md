# 验收契约

独立会话必须真正加载当前版本并启动首步。可选 narrow 指定 320 至 1024 像素的额外验收宽度。启用时测试须可重复，允许窄屏在同一路径前多一次展开点击，其他差异阻止发布。默认桌面 1440 像素。

在受信项目根目录运行 a-igent init。具有 package.json 的项目使用 npm run acceptance，其他项目直接运行 a-igent accept。读取 tests/acceptance.mjs 的 url（AIGENT_URL 优先）、可选 title、唯一结果 success 和默认导出的异步测试函数。参数是已载入的 Playwright Page。只接收本机 HTTP(S) 地址。测试失败应抛出错误。引擎在独立会话检查页面入口。任何失败均应令进程非零退出。remove 移除页面入口，detach 解除自动验收配置。
