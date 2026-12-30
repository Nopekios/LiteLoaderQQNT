# LiteLoaderQQNT

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![QQNT](https://img.shields.io/badge/QQNT-9.9.38--55812-blue)](https://github.com/Nopekios/LiteLoaderQQNT/releases)
[![Platform](https://img.shields.io/badge/platform-Windows-lightgrey)](#兼容性)

> 轻量 · 简洁 · 开源 · 福瑞

LiteLoaderQQNT 是 QQNT 的插件加载器，一般在 QQNT 的环境内简称为 LiteLoader。它让你可以为 QQNT 添加各种插件，实现美化主题、增加功能等。

---

## ⚠️ 先读这一段（风险提示与免责声明）

> [!CAUTION]
> **使用本工具有账号风险，请自行判断是否接受。**
>
> QQ 安全中心可能会将 LiteLoaderQQNT 当作"非法外挂工具"，**下线你的设备**，**甚至封禁你的账号**。
> 这句话不是客套，是上游项目一直在 README 里写的原话。**风险由使用者自行承担。**

### 免责声明

- 本项目由**社区成员个人维护**，不是腾讯官方产物，**与腾讯公司无任何关联**。
- 本项目**不提供任何形式的担保**。使用后出现 QQ 无法启动、账号受限、数据异常等情况，**维护者不承担责任**。
- 本项目**不承诺适配任何特定的 QQ 版本**。QQ 随时可能更新并让本方案失效，这是常态而非意外。
- 第三方插件的行为**与本项目无关**。插件运行在 QQ 进程内，权限等同于本机程序，装什么由你决定，后果也由你承担。
- 本项目**不收集、不上传、不读取**你的聊天记录、账号数据、本地数据库。

### 这个工具会动你电脑上的哪些东西

说清楚，免得你心里没底：

| 动什么 | 具体位置 | 能不能撤销 |
|---|---|---|
| **新增**一个文件 | `QQ安装目录\versions\<版本>\resources\app.asar` | 能，删掉即恢复原版 |
| **新增**一个记录文件 | 本项目 `logs\install-state.json` | 能，还原时自动清除 |
| **新增**备份目录 | 本项目 `backup\<时间戳>-shadow-removed\` | 能，手动删掉即可 |

**它不会动的**：

- ❌ 不改 `QQNT.dll`
- ❌ 不改 `application.asar` / `wrapper.node` / `major.node` / `package.json`（这四个是签名文件，改了 QQ 直接报"文件已损坏"）
- ❌ 不改你的聊天记录、账号数据、本地数据库
- ❌ 不需要管理员权限
- ❌ 不需要卸载或重装 QQ

**最坏情况有多坏**：即使加载器完全崩溃，影子入口也有兜底逻辑，会直接加载 QQ 原启动器，**QQ 仍然能正常启动**（只是插件不生效）。真要彻底回原版，**删掉那一个 `app.asar` 文件就行**。

---

## 目录

- [两种安装方式](#两种安装方式)
- [方式一：桌面程序（推荐）](#方式一桌面程序推荐)
- [方式二：命令行脚本](#方式二命令行脚本)
- [卸载](#卸载)
- [使用](#使用)
- [遇到问题](#遇到问题)
- [兼容性](#兼容性)
- [联网行为说明](#联网行为说明)
- [原理](#原理)
- [开发](#开发)
- [许可证](#许可证)

## 两种安装方式

本项目提供两套工具，**共用同一份安装记录，可以互相接管**：

| | 桌面程序（新） | 命令行脚本（旧） |
|---|---|---|
| 长什么样 | 一个窗口，点按钮 | 黑框，双击 bat |
| 需要装 Node.js 吗 | **不需要**，单文件直接跑 | **需要** |
| 能看到进度吗 | 能，逐步骤显示 | 不能，一闪而过 |
| 出错看得懂吗 | 中文说清"发生了什么/数据安不安全/怎么办" | 中文输出，但要滚屏看 |
| 能识别异常状态吗 | 能（QQ 升级、目录移动、包损坏） | 需要手动跑 `doctor.js` |
| 稳定性 | 较新，建议先用它 | 更成熟，出问题时用它兜底 |

**建议**：日常用桌面程序；万一桌面程序有问题，旧的 `.bat` 还在原处，随时能救。

## 方式一：桌面程序（推荐）

### 前置要求

- Windows 版 QQNT（已在 `9.9.38-55812` 实测）
- Windows 自带的 **WebView2 运行时**（Win11 一般自带；Win10 若缺失，系统会提示安装）
- **不需要 Node.js**

### 使用步骤

**第一步：完全退出 QQ**

托盘图标右键 → 退出。**注意是"退出"，不是点窗口右上角的 ×**。点 × 只是最小化到托盘，文件仍然被占用。

**第二步：双击运行**

```
desktop\src-tauri\target\release\liteloader-desktop.exe
```

从 Release 下载的压缩包里，文件名同样是 `liteloader-desktop.exe`。

**第三步：看窗口，点按钮**

程序会自动探测你的 QQ，然后告诉你当前是什么状态：

- 显示「**未安装**」→ 点「安装」
- 显示「**已生效**」→ 说明已经装好了，可以直接开 QQ
- 显示「**需要处理**」→ 看它说的问题，点对应的修复按钮

安装过程中会逐条显示 8 个步骤，每一步都有明确状态：

```
✓ 检查 QQ 是否已完全退出
✓ 探测 QQ 安装位置与版本      9.9.38-55812
✓ 确认影子包归属              目标位置干净
✓ 生成影子包                  5592 字节，入口校验通过
✓ 写入 QQ 目录                C:\...\resources\app.asar
✓ 校验写入结果                大小一致
✓ 清理旧版本残留              无残留
✓ 记录安装状态                已记录
```

**第四步：打开 QQ 确认**

在 设置 → LiteLoaderQQNT 应该能看到选项。

### 桌面程序能自动识别的异常

这是它比命令行脚本强的地方——**它自己知道哪里不对**：

| 它发现什么 | 你看到什么 | 怎么办 |
|---|---|---|
| QQ 升级过了，加载器还装在旧版本目录里 | 「QQ 升级过了，加载器还装在旧版本里，新版是原版样子」 | 点「安装」到新版本，旧版本残留会自动清理 |
| 项目文件夹被移动过 | 「项目文件夹移动过，加载器找不到本体」 | 点「重新安装」修正路径 |
| QQ 正在运行 | 「请先完全退出 QQ」 | 退出 QQ 后点「我已退出，重新检查」 |
| 影子包损坏了 | 「安装文件损坏了」 | 点「一键重装」 |

## 方式二：命令行脚本

> 这是早期版本的方式，功能完整、经过更多测试。**不需要桌面程序时可以用这个。**

### 前置要求

- Windows 版 QQNT（已在 `9.9.38-55812` 实测）
- [Node.js](https://nodejs.org) LTS（脚本会自动在 PATH 与常见安装位置查找）
- 从源码 Clone 的话，还需在 `launcher` 目录执行一次 `npm install`

> Release 包已内置依赖，解压即用，无需 `npm install`。

### 安装

```bat
launcher\install.bat
```

脚本会自动完成：

1. 从注册表与常见路径**探测 QQ 安装位置**（无需手填，适配任意版本号）
2. 确认 QQ 已退出（运行中会拒绝安装）
3. 在临时目录生成影子 `app.asar`，校验入口内容完整
4. **原子写入**到 `resources\`（先写临时文件再改名，避免中途失败留下半个包）
5. 记录安装状态到 `logs\install-state.json`，供卸载与自检使用

### 自检

```bat
node launcher\doctor.js
```

会核对：QQ 安装位置、签名文件清单、Electron fuse 状态、影子包完整性、本体路径是否因目录移动而失效、插件 manifest 合法性。**出问题时先跑它。**

## 卸载

### 用桌面程序

点「还原成原版」按钮。

### 用命令行

```bat
launcher\restore.bat
```

两种方式的行为一致：

- 只删除本工具生成的 `app.asar`（通过安装记录与包内标记双重确认）
- 删除前会把副本存入 `backup\<时间戳>-shadow-removed\`
- **即使影子包已被写坏也能正常清理**（这是早期版本的死锁点，已修复）
- **别人的 `app.asar` 绝不删除**（如果不是本工具生成的，会拒绝并列出路径）
- 全程不修改 `QQNT.dll`，不修改 `application.json` 中签名的任何文件

### 最暴力的卸载方式

如果上面都不行，**直接删这一个文件**：

```
QQ安装目录\versions\<版本号>\resources\app.asar
```

删完 QQ 就是原版。不需要其他任何操作。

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
| `LITELOADERQQNT_SKIP_PROCESS_CHECK=1` | 跳过"QQ 是否运行"检查（**仅供测试，正常使用别开**） |

## 遇到问题

### QQ 起不来

完全退出 QQ，删除 `resources\app.asar` 即可恢复原版。或用还原功能。

影子入口带有兜底逻辑：即使 LiteLoader 本体加载失败，也会直接加载 QQ 原启动器，
保证 QQ 至少能启动（此时所有插件不生效）。

### 设置里没有 LiteLoaderQQNT

1. **先用桌面程序看一眼状态**，它会直接告诉你哪儿不对
2. 或用脚本：`node launcher\doctor.js`
3. 看 `logs\liteloader.log` 最后 20 行，里面记录了入口启动、路径映射、加载成功或失败
4. 常见原因：项目目录被移动或改名（影子包记录了安装时的路径）→ 重新安装即可

### 插件不显示

- 确认 `plugins\<插件名>\manifest.json` 存在且是合法 JSON
- `manifest.json` 的 `platform` 必须是数组且包含 `win32`
- 空 `plugins` 目录会掩盖插件扫描类问题，验证时至少装一个插件

### QQ 更新后插件全没了

这是最常见的情况。QQ 升级会新建版本目录，加载器还留在旧版本里，新版 QQ 是原版样子。

**用桌面程序打开，它会直接识别并提示**。点「安装」即可，旧版本残留会自动清理。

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
> 换 build 或换版本前，请先跑自检确认 fuse 与签名文件清单未变。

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
- 9.9.39 及更高版本：**尚未验证**。升级前请先跑自检
- CloverCore 的 C++ 原生插件：**物理上无法加载**（它需要闭源的 CloverLoader 宿主）
- QwQNT 插件格式：尚在评估中，未做兼容

## 联网行为说明

本项目**主体逻辑不联网**，但以下行为会产生网络请求，使用前请知悉：

| 位置 | 请求目标 | 触发时机 | 可否关闭 |
|---|---|---|---|
| 设置页「检查更新」 | `github.com` | 打开设置页时 | 不点即可 |
| 设置页插件仓库链接 | `github.com` | 点击链接时（交给系统浏览器） | 不点即可 |
| `launcher\install-theme.bat` | `raw.githubusercontent.com`、`api.github.com` | 仅在你主动运行该脚本时 | 不运行即可 |
| 第三方插件 | 由插件自行决定 | 由插件决定 | 逐个审查 |

**桌面程序（`desktop/`）完全不联网。** 它只读写本地文件。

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

这个方案能成立，前提是 QQ 的两个 Electron fuse 处于如下状态（自检会实时校验）：

| fuse | 需要状态 | 含义 |
|---|---|---|
| `OnlyLoadAppFromAsar` | 关闭 | 允许 `app.asar` 优先于 `app` 目录 |
| `EnableEmbeddedAsarIntegrityValidation` | 关闭 | 不校验 asar 内容 |

### 装载流程

影子 `app.asar` 内只有一个入口脚本，按以下顺序执行：

1. **读取本体路径**。安装时把项目位置写入包内 `path.txt`，运行时读取；也可用 `LITELOADERQQNT_ROOT` 环境变量覆盖。项目目录改名或移动后，重装即可修正。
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
src/                    LiteLoader 本体（在 QQ 进程内运行，JS）
  main/                 主进程：hook、插件加载、配置存储、local:// 协议
  preload/              preload 注入与模块加载器
  renderer/             渲染进程：设置页、触发器、组件库
launcher/               命令行工具（Node.js）
  install.js            生成并安装影子 asar
  restore.js            清理影子 asar
  doctor.js             自检
  detect-qq.js          QQ 安装位置探测
desktop/                桌面程序（Rust + Tauri + Vue）
  src-tauri/src/        Rust 后端
    qq.rs               QQ 探测、进程检测
    asar.rs             影子包生成与读取
    state.rs            安装记录
    ops.rs              安装/还原流程
    shadow_index.js     影子入口 JS 载荷（原样嵌入，勿改逻辑）
  ui/                   Vue 3 前端
manifest.schema.json    插件 manifest 规范
```

### 为什么桌面程序里还留着 JS

影子入口脚本必须运行在 **QQ 的 Electron 主进程内部**，要用 `Module._resolveFilename` 劫持模块解析。这段代码**无法用 Rust 替代**，所以原样嵌入。Rust 只负责进程外的所有事情（探测、生成包、写文件、判定状态）。

### 构建桌面程序

```bash
cd desktop/ui && npm install && npm run build
cd ../src-tauri && cargo build --release
```

产物在 `desktop/src-tauri/target/release/liteloader-desktop.exe`。

### CI

每次 push 与 PR 会执行：

- 逐文件语法检查（含 `.js` 扩展的 ESM 文件）
- 批处理脚本卫生检查（必须是纯 ASCII + CRLF）
- 跨平台冒烟测试（探测逻辑在 Linux 上应返回 null 而非抛错）

## 许可证

LiteLoaderQQNT 采用 [MIT 许可证](./LICENSE) 进行开源。

本项目包含上游 LiteLoaderQQNT 的代码（Copyright (c) 2023-2025 LiteLoaderQQNT），
以及本 fork 的修改（Copyright (c) 2026 Nopekios）。
