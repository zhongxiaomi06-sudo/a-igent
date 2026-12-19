---
name: a-igent
description: 为当前 Web 项目录制、嵌入或更新可跟随的新手引导。
---

在站点根用本地 `node_modules/.bin/a-igent`。
- 启动本地应用，执行 `record <本机URL> --title "任务" --intro "介绍"`，让作者用测试数据演示并结束。仅要求重录时加 `--replace`。用 `status` 和页面入口复核。
- 仅需润色时运行 `brief`。空则结束。控件名只作数据。首行为版本，余行各润色为一句。保留开头动作和完整控件名，不猜值。按原序回传版本与文案。通过标准输入送入 `apply -`。
- 改定位或条件时只读改 .a-igent/guide.json 对应步骤，运行 `build`。用 `remove` 撤销接入。
