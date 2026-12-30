# LiteLoaderQQNT

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Follow on Telegram](https://img.shields.io/badge/Follow-Telegram-blue?logo=telegram)](https://t.me/LiteLoaderQQNT)

> 轻量 · 简洁 · 开源 · 福瑞

LiteLoaderQQNT 是 QQNT 的插件加载器，一般在 QQNT 的环境内简称为 LiteLoader。它可以让你自由地为 QQNT 添加各种插件，实现美化主题、增加功能等各种功能。详情查看 LiteLoaderQQNT 官网：<https://liteloaderqqnt.github.io>。

> [!IMPORTANT]
> **本仓库是社区维护的 fork。**
> 上游 `LiteLoaderQQNT/LiteLoaderQQNT` 已于 2026-05-17 归档（只读），不再接受更新。
> 本 fork 接手适配新版 QQ，当前已在 **QQ 9.9.38-55812（Windows）** 上完成实测。

> [!CAUTION]
> QQ 安全中心可能会将 LiteLoaderQQNT 当作“非法外挂工具”并下线您的设备，还有可能封禁您的账号。**请谨慎使用 LiteLoaderQQNT。**

## 安装

> [!NOTE]
> **安装方式已随 QQ 的签名校验机制变更。**
> 旧版 README 的“修改 `resources\app\package.json` 的 `main`”方案在 QQ 9.9.38 上会**直接触发“文件已损坏，请重新安装 QQ”**，已废弃。
> 当前版本改用 **影子 ASAR** 方案，无需修改任何被签名的文件（详见下节原理说明）。

### 原理：为什么改用影子 ASAR

QQ 9.9.38 会对 `resources\app\` 下的四个文件做数字签名校验（记录在 `application.json`）：

```
application.asar     wrapper.node     major.node     package.json
```

只要改动其中任何一个，QQ 启动时就会拒绝运行。因此本项目**完全不碰这些文件**，改为利用 Electron 自身的入口查找顺序：

1. `app.asar`
2. `app`
3. `default_app.asar`

我们在 `resources\` 下**新增**一个 `app.asar`。Electron 会优先加载它，从而领先于 `resources\app\package.json` 生效，绕开签名校验。

这个方案能成立，前提是 QQ 的两个 Electron fuse 处于如下状态（已从 `QQ.exe` 二进制实测确认）：

| fuse | 状态 | 含义 |
|---|---|---|
| `OnlyLoadAppFromAsar` | 禁用 | 允许 `app.asar` 优先于 `app` 目录 |
| `EmbeddedAsarIntegrityValidation` | 禁用 | 不校验 asar 内容 |

### 装载流程

影子 `app.asar` 内只有一个入口脚本，按以下顺序执行：

1. **安装路径映射钩子**。QQ 的启动器按标准 Electron 布局推算路径，会得到 `resources\app.asar\application\X`，而真实文件在 `resources\app\application.asar\X`。钩子通过 `Module._resolveFilename` 做两级映射修正：
   ```
   resources\app.asar\application\X  →  resources\app\application.asar\X
   resources\app.asar\X              →  resources\app\X
   ```
2. **加载 LiteLoader 本体**，由它安装 hook、扫描并载入插件。
3. LiteLoader 内部再加载 QQ 原启动器 `application.asar/app_launcher/index.js`，QQ 界面正常启动。
4. 若 LiteLoader 加载失败，入口会**兜底直接加载 QQ 原启动器**，保证 QQ 至少能启动。

### 下载 LiteLoaderQQNT 本体

- Release（推荐）：前往 [Release](../../releases) 页下载 `LiteLoaderQQNT-*.zip`，解压到任意位置。
- Clone（最新提交）：

    ```bash
    git clone --depth 1 <本仓库地址>
    ```

### 执行安装

> [!IMPORTANT]
> 安装脚本需要 **Node.js**（用于生成影子 asar 包）。
> 从 [nodejs.org](https://nodejs.org) 安装 LTS 版本即可；若系统已有 `node` 命令则无需额外操作。
> 脚本会自动在 `PATH`、`Program Files\nodejs`、`%LOCALAPPDATA%\Programs\nodejs` 中查找。

**第一步：完全退出 QQ**（托盘图标右键 → 退出，不是点窗口的 ×）

**第二步：双击运行安装脚本**

```bat
launcher\安装.bat
```

> [!NOTE]
> Release 版已内置所需依赖，解压即用，无需 `npm install`。
> 仅当你从源码 Clone 时，才需要先在 `launcher` 目录执行一次 `npm install`。

脚本会自动完成：

1. 从注册表与常见路径**探测 QQ 安装位置**（无需手填，适配任意版本号）
2. 确认 QQ 已退出（运行中会拒绝安装）
3. 生成影子 `app.asar` 并放入 `resources\`
4. 回读校验，确认包内容完整

安装完成后启动 QQ，在 设置 → LiteLoaderQQNT 确认。

### 卸载

```bat
launcher\还原.bat
```

> [!NOTE]
> 还原脚本只删除自己生成的那个 `app.asar`（通过包内标记校验），不会误删其他文件。
> 删除前会把副本存入 `backup\<时间戳>-shadow-removed\`。
> 全程不修改 `QQNT.dll`，不修改 `application.json` 中签名的任何文件。

### 安装主题 / 插件

```bat
launcher\安装主题.bat
```

或手动把插件目录放入 `plugins\`。

### 更改插件数据目录（可选）

支持设置 `LITELOADERQQNT_PROFILE` 环境变量指定 `data` `plugins` 存储位置，即可不在本体目录进行读写操作。当本体目录无写权限时（如 MacOS 与 Linux 平台 QQNT，以及类似于 flatpak 打包的 QQNT），请设定该变量到当前用户具有可读写权限的位置。

如果你想将本体与存储目录合并在一起需将 `LITELOADERQQNT_PROFILE` 环境变量删除，将 `data` `plugins` 移动回本体根目录下。

### 检查是否安装成功

- 运行 QQNT 并打开设置，查看左侧列表是否出现 `LiteLoaderQQNT` 选项
- 点开后能看到版本号（LiteLoader / QQNT / Electron / Chromium / Node.js）
- 进入「扩展」或「主题」分类，应能看到已安装的插件

如果以上都正常，即安装成功。

## 兼容性

### 已实测环境

| 组件 | 版本 |
|---|---|
| QQNT | 9.9.38-55812（Windows） |
| Electron | 40.0.0 |
| Chromium | 144.0.7559.60 |
| Node.js | 24.11.1 |
| LiteLoader | 1.4.1 |

### Node 24 适配说明

QQ 9.9.38 的运行时已升级到 **Node 24**。Node 21.0 起废弃、Node 24 移除的 `Dirent.path` 会让上游原版的插件扫描直接抛错：

```
TypeError [ERR_INVALID_ARG_TYPE]: The "path" argument must be of type string. Received undefined
    at store.js:104
```

本 fork 已修复：改用已知的父目录变量替代 `dirent.path`。

> [!WARNING]
> 这个 bug 具有**潜伏性**。当 `plugins` 目录为空时，`readdirSync().map()` 不会执行，问题不会暴露；一旦安装第一个插件，LiteLoader 就会静默走兜底、插件列表恒为 `0 个`。
> 因此验证插件系统是否正常，**必须实际安装至少一个插件**。

## 插件

### 正常操作

在设置界面即可看到安装/卸载插件功能；也可以使用社区开发的插件市场类插件（例如 [plugin-list-viewer](https://github.com/ltxhhz/LL-plugin-list-viewer)），在其中进行操作。

### 手动操作

将插件目录移动到 `LiteLoaderQQNT/plugins` 文件夹内以安装，在 `plugins` 目录中删除对应目录以卸载（插件数据在 `data` 目录下对应目录）。

### 寻找

可以通过以下方式寻找插件：

- 官网首页
- 第三方插件市场
- GitHub 搜索

官方维护着一份插件列表，收录了已知的大部分插件，可在官网首页中查看详情。此外，还有一份 [JSON 格式的插件列表](https://github.com/LiteLoaderQQNT/Plugin-List/blob/v4/plugins.json)。

## 开发

详见[官方文档](https://liteloaderqqnt.github.io/docs/introduction.html)。

## 许可证

LiteLoaderQQNT 采用 [MIT 许可证](./LICENSE) 进行开源。
