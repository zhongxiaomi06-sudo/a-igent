# Implementation Plan · a-igent CLI
## Summary
在开发者自己的目录运行单条录制命令。隔离浏览器打开本地应用，注入临时录制工具。用户结束时在本地生成可读教程并自动写入页面。生产端一个脚本即可独立唤起。
## Technical Context
Node 22+ CLI，开发侧 playwright-core 调用本机浏览器，esbuild 只用于构建分发文件。生产仅 DOM 无依赖。旧工作台源文件保留不打包。测试使用临时目录。
## Constitution Check
自有应用、显式开始、仅本机、无自动模型、无访客代点、受控改动可撤销。可选使用 Agent 文案建议仅靠作者主动提供的脱敏摘要。
## Project Structure
bin/ 终端，src/ 接入、摘要与流程，src/sdk/ 开发与播放模块，dist/ 生成物，skills/ 项目技能，test/ 新验收。
## Complexity Tracking
采用独立浏览器上下文而非手动嵌入录制脚本，开发时需要 Chrome/Chromium。发布端不含浏览器自动化依赖。
