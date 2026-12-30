# LiteLoaderQQNT

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![QQNT](https://img.shields.io/badge/QQNT-9.9.38--55812-blue)](https://github.com/Nopekios/LiteLoaderQQNT/releases)
[![Platform](https://img.shields.io/badge/platform-Windows-lightgrey)](#兼容性)

> 轻量 · 简洁 · 开源 · 福瑞

LiteLoaderQQNT 是 QQNT 的插件加载器，一般在 QQNT 的环境内简称为 LiteLoader。它让你可以为 QQNT 添加各种插件，实现美化主题、增加功能等。

> [!IMPORTANT]
> **本仓库是社区维护的 fork，不是上游官方版本。**
> 上游 `LiteLoaderQQNT/LiteLoaderQQNT` 已于 2026-05-17 归档（只读）。
> 本 fork 接手适配新版 QQ，当前已在 **QQ 9.9.38-55812（Windows）** 上完成实测。
> 下载与问题反馈请使用[本仓库的 Release 与 Issues](https://github.com/Nopekios/LiteLoaderQQNT)。

> [!CAUTION]
> QQ 安全中心可能会将 LiteLoaderQQNT 当作“非法外挂工具”并下线您的设备，还有可能封禁您的账号。**请谨慎使用 LiteLoaderQQNT。**
> 本项目不会收集、上传或读取你的聊天记录与账号数据，但第三方插件运行在 QQ 进程内、权限等同于本机程序，安装前请自行审查来源。

## 目录

- [安装](#安装)
- [卸载](#卸载)
- [使用](#使用)
- [遇到问题](#遇到问题)
- [兼容性](#兼容性)
- [联网行为说明](#联网行为说明)
- [原理](#原理)
- [开发](#开发)
- [许可证](#许可证)

## 安装

> [!NOTE]
> **安装方式已随 QQ 的签名校验机制变更。**
> 旧版 README 的“修改 `resources\app\package.json` 的 `main`”方案在 QQ 9.9.38 上会**直接触发“文件已损坏，请重新安装 QQ”**，已废弃。
> 当前版本改用**影子 ASAR** 方案，不修改任何被签名的文件（原理见[下文](#原理)）。

### 前置要求

- Windows 版 QQNT（已在 `9.9.38-55812` 实测）
- [Node.js](https://nodejs.org) LTS（安装脚本用它生成影子包；脚本会自动在 PATH 与常见安装位置查找）
- 从源码 Clone 的话，还需在 `launcher` 目录执行一次 `npm install`

> Release 包已内置依赖，解压即用，无需 `npm install`。

### 步骤

**第一步：完全退出 QQ**（托盘图标右键 → 退出，不是点窗口的 ×）

**第二步：双击运行安装脚本**

```bat
launcher\install.bat
```

脚本会自动完成：

1. 从注册表与常见路径**探测 QQ 安装位置**（无需手填，适配任意版本号）
2. 确认 QQ 已退出（运行中会拒绝安装）
3. 在临时目录生成影子 `app.asar`，校验入口内容完整
4. **原子写入**到 `resources\`（先写临时文件再改名，避免中途失败留下半个包）
5. 记录安装状态到 `logs\install-state.json`，供卸载与自检使用

安装完成后启动 QQ，在 设置 → LiteLoaderQQNT 确认。

### 检查安装结果

```bat
node launcher\doctor.js
```

这个自检脚本会核对：QQ 安装位置、签名文件清单、Electron fuse 状态、影子包完整性、本体路径是否因目录移动而失效、插件 manifest 合法性。**出问题时先跑它。**

## 卸载

```bat
launcher\restore.bat
```

- 只删除本工具生成的 `app.asar`（通过安装记录与包内标记双重确认）
- 删除前会把副本存入 `backup\<时间戳>-shadow-removed\`
- **即使影子包已被写坏也能正常清理**（这是早期版本的死锁点，已修复）
- 全程不修改 `QQNT.dll`，不修改 `application.json` 中签名的任何文件

## 使用

### 安装插件

在设置界面点「选择文件」，选 `.zip` 或插件目录内的 `manifest.json`。
也可以手动把插件目录放进 `plugins\`，重启 QQ 后生效。

### 插件数据目录

插件数据默认在 `data\` 下。可以用环境变量 `LITELOADERQQNT_PROFILE` 指定到别处
（本体目录无写权限时需要）：

| 环境变量 | 作用 |
|---|---|
| `LITELOADERQQNT_PROFILE` | 指定 `data` 与 `plugins` 的存放位置 |
| `LITELOADERQQNT_QQ_ROOT` | 指定 QQ 安装根目录（非标准安装位置时使用） |
| `LITELOADERQQNT_DISABLE=1` | 临时禁用加载器，让 QQ 回到原版启动（排查用） |

## 遇到问题

### QQ 起不来

完全退出 QQ，删除 `resources\app.asar` 即可恢复原版。或用 `launcher\restore.bat`。

影子入口带有兜底逻辑：即使 LiteLoader 本体加载失败，也会直接加载 QQ 原启动器，
保证 QQ 至少能启动（此时所有插件不生效）。

### 设置里没有 LiteLoaderQQNT

1. 跑 `node launcher\doctor.js` 看自检结论
2. 看 `logs\liteloader.log` 最后 20 行，里面记录了入口启动、路径映射、加载成功或失败
3. 常见原因：项目目录被移动或改名（影子包记录了安装时的路径）→ 重新运行安装脚本即可

### 插件不显示

- 确认 `plugins\<插件名>\manifest.json` 存在且是合法 JSON
- `manifest.json` 的 `platform` 必须是数组且包含 `win32`
- 空 `plugins` 目录会掩盖插件扫描类问题，验证时至少装一个插件

## 兼容性

| 组件 | 本 fork 实测版本 |
|---|---|
| QQNT | 9.9.38-55812（Windows） |
| Electron | 40.0.0 |
| Chromium | 144.0.7559.60 |
| Node.js（QQ 内置） | 24.11.1 |
| LiteLoader | 1.4.1 |

> [!WARNING]
> **QQ 版本号必须精确到 build**。同一个 `9.9.38` 存在多个 build（55173 / 55398 / 55723 / 55812 等），
> 内部结构与 Electron fuse 状态可能不同。本仓库只在 `55812` 上做过完整验证。
> 换 build 或换版本前，请先跑 `node launcher\doctor.js` 确认 fuse 与签名文件清单未变。

### Node 24 适配说明

QQ 9.9.38 的运行时已升级到 **Node 24**。Node 21.0 起废弃、Node 24 移除的 `Dirent.path` 会让上游原版的插件扫描直接抛错：

```
TypeError [ERR_INVALID_ARG_TYPE]: The "path" argument must be of type string. Received undefined
    at store.js:104
```

本 fork 已修复：改用已知的父目录变量替代 `dirent.path`。

> [!WARNING]
> 这个 bug 具有**潜伏性**。当 `plugins` 目录为空时 `readdirSync().map()` 不会执行，问题不会暴露；
> 一旦安装第一个插件，LiteLoader 就会静默走兜底、插件列表恒为 `0 个`。
> 因此验证插件系统是否正常，**必须实际安装至少一个插件**。

### 已知未适配

- 移动端、macOS、Linux：本 fork 只做 Windows
- 9.9.39 及更高版本：**尚未验证**。升级前请先跑自检脚本

## 联网行为说明

本项目**主体逻辑不联网**，但以下行为会产生网络请求，使用前请知悉：

| 位置 | 请求目标 | 触发时机 | 可否关闭 |
|---|---|---|---|
| 设置页「检查更新」 | `github.com` | 打开设置页时 | 不点即可 |
| 设置页插件仓库链接 | `github.com` | 点击链接时（交给系统浏览器） | 不点即可 |
| `launcher\install-theme.bat` | `raw.githubusercontent.com`、`api.github.com` | 仅在你主动运行该脚本时 | 不运行即可 |
| 第三方插件 | 由插件自行决定 | 由插件决定 | 逐个审查 |

**本项目不收集任何遥测数据，不上传任何本地文件，不读取聊天记录。**
设置页不再内置任何第三方内容拉取（旧版本曾有「一言」与随机图片外链，已移除）。

## 原理

### 为什么改用影子 ASAR

QQ 9.9.38 会对 `resources\app\` 下的四个文件做数字签名校验（记录在 `application.json`）：

```
application.asar     wrapper.node     major.node     package.json
```

只要改动其中任何一个，QQ 启动时就会拒绝运行。因此本项目**完全不碰这些文件**，改为利用 Electron 自身的入口查找顺序：

1. `app.asar`
2. `app`
3. `default_app.asar`

我们在 `resources\` 下**新增**一个 `app.asar`。Electron 会优先加载它，从而领先于 `resources\app\package.json` 生效，绕开签名校验。

这个方案能成立，前提是 QQ 的两个 Electron fuse 处于如下状态（`node launcher\doctor.js` 会实时校验）：

| fuse | 需要状态 | 含义 |
|---|---|---|
| `OnlyLoadAppFromAsar` | 关闭 | 允许 `app.asar` 优先于 `app` 目录 |
| `EnableEmbeddedAsarIntegrityValidation` | 关闭 | 不校验 asar 内容 |

### 装载流程

影子 `app.asar` 内只有一个入口脚本，按以下顺序执行：

1. **读取本体路径**。安装时把项目位置写入包内 `path.txt`，运行时读取；也可用 `LITELOADERQQNT_ROOT` 环境变量覆盖。项目目录改名或移动后，重跑安装脚本即可修正。
2. **安装路径映射钩子**。QQ 的启动器按标准 Electron 布局推算路径，会得到 `resources\app.asar\application\X`，而真实文件在 `resources\app\application.asar\X`。钩子通过 `Module._resolveFilename` 做两级映射修正：
   ```
   resources\app.asar\application\X  →  resources\app\application.asar\X
   resources\app.asar\X              →  resources\app\X
   ```
3. **加载 LiteLoader 本体**，由它安装 hook、扫描并载入插件。
4. LiteLoader 内部再加载 QQ 原启动器 `application.asar/app_launcher/index.js`，QQ 界面正常启动。
5. 若 LiteLoader 加载失败，入口会**兜底直接加载 QQ 原启动器**，保证 QQ 至少能启动。

## 开发

### 目录结构

```
src/
  main/          主进程：hook、插件加载、配置存储、local:// 协议
  preload/       preload 注入与模块加载器
  renderer/      渲染进程：设置页（Web Components）、触发器、组件库
launcher/
  install.js     生成并安装影子 asar
  restore.js     清理影子 asar
  doctor.js      自检
  detect-qq.js   QQ 安装位置探测
manifest.schema.json   插件 manifest 规范
```

### CI

每次 push 与 PR 会执行：

- 逐文件语法检查（含 `.js` 扩展的 ESM 文件）
- 批处理脚本卫生检查（必须是纯 ASCII + CRLF）
- 跨平台冒烟测试（探测逻辑在 Linux 上应返回 null 而非抛错）

## 许可证

LiteLoaderQQNT 采用 [MIT 许可证](./LICENSE) 进行开源。

本项目包含上游 LiteLoaderQQNT 的代码（Copyright (c) 2023-2025 LiteLoaderQQNT），
以及本 fork 的修改（Copyright (c) 2026 Nopekios）。
