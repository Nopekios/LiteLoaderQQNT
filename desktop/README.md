# desktop —— LiteLoaderQQNT 桌面程序（Phase 4）

Rust + Tauri 2 + Vue 3 的安装/还原/自检前端，替代原 CMD 交互。

## 与旧脚本的关系

旧脚本 `launcher/*.bat` 与 `launcher/*.js` **全部保留**，可继续使用，作为本程序的兜底。

两者共用同一份安装记录 `logs/install-state.json`，格式完全一致，可互相接管。

## 边界

- 不修改 `src/`（LiteLoader 本体、插件系统、渲染层）
- 不修改 QQ 任何被 `application.json` 签名的文件
- 不修改影子入口 JS 载荷的逻辑，只原样嵌入

## 目录

- `src-tauri/` —— Rust 后端与 Tauri 配置
- `ui/` —— Vue 3 前端

## 开发

见 `HANDOFF.md` 的 Phase 4 章节。
