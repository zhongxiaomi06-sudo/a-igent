# API
record URL [--title 名称] [--intro 介绍] 启动演示；build 从 .a-igent/guide.json 重建；status 展示本地状态；remove 撤销受控输出；brief 和 apply 处理显式文案更新；init 安装本项目 Skill。
src/install.mjs 导出 inspect(root)、install(root, js)、uninstall(root)，均返回 {kind,entry,asset,installed}，路径相对本机项目。src/sdk/player.js 仅导出 play/validate，recorder.js 导出 record。src/copy.mjs 导出 makeBrief、applyCopy、reuseCopy。
