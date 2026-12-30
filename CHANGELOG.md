# 更新日志

本文件记录本 fork（[Nopekios/LiteLoaderQQNT](https://github.com/Nopekios/LiteLoaderQQNT)）相对上游 `LiteLoaderQQNT/LiteLoaderQQNT` 的所有改动。

上游已于 2026-05-17 归档为只读，此后所有变更均在本仓库进行。

版本号规则：`<上游版本>-fix.<修订序号>`。上游版本部分保持不变，表示仍基于同一份上游代码。

## [Unreleased]

### 新增

#### 桌面程序（`desktop/`）

Rust + Tauri 2 + Vue 3 写成的安装 / 还原 / 自检界面，替代原先「双击 `.bat` 黑框一闪」的交互方式。**不需要用户机器上装 Node.js。**

- **状态感知**：打开即显示 QQ 版本、安装位置、影子包状态、QQ 进程是否运行。程序自己判断当前处于「未安装 / 已生效 / 检测到未知加载器 / 找不到 QQ」哪种状态，不需要用户理解这些名词。
- **安装过程可见**：8 个步骤逐条展示（检查进程 → 探测 QQ → 确认归属 → 生成影子包 → 写入 → 校验 → 清理旧版本残留 → 记录状态），失败时停在出错那一步并说明数据是否安全。
- **还原**：删除前自动备份到 `backup\<时间戳>-shadow-removed\`，删除后复核文件确已消失，最后清除安装记录。
- **中文三要素报错**：所有失败信息都包含「发生了什么 / 数据安不安全 / 下一步怎么办」，不输出英文堆栈。
- **Rust 自研 asar 读写**：不再依赖 `@electron/asar`。生成的包与 Node 版结构一致，包内 `index.js` 载荷逐字节相同，两套实现可互相读取对方的包。
- **与旧脚本完全互通**：共用同一份 `logs/install-state.json`，字段名与格式一致，任一方安装的东西另一方都能识别和还原。
- **自动识别旧版本残留**：QQ 升级会新建版本目录，加载器会残留在旧目录里。安装到新版本时会自动清理旧目录中的影子包，且只清理确认由本工具生成的包。
- **损坏容忍**：影子包被写坏、读不出内容时，仍能靠安装记录认领并正常还原，不会形成「既不能用也卸不掉」的死锁。

#### 自检与诊断

- `launcher/doctor.js`：核对 QQ 安装位置、签名文件清单、Electron fuse 状态、影子包完整性、本体路径是否因目录移动而失效、插件 manifest 合法性。fuse 状态直接从 `QQNT.dll` / `QQ.exe` 二进制中解析。
- `launcher/detect-qq.js`：直接运行可作诊断工具，输出候选根目录、全部版本目录、QQ 是否运行中。
- `desktop/src-tauri/src/bin/detect_probe.rs`：命令行诊断，输出与 `launcher/detect-qq.js` 一致的探测结果，用于交叉验证两套实现。
- `desktop/src-tauri/src/bin/asar_probe.rs`：把影子包生成到临时目录供人工检查，便于确认包结构。

#### 脚本与配置

- `launcher/install.bat`、`restore.bat`、`install-theme.bat`：替换原中文文件名脚本，内容纯 ASCII。原 `安装.bat` 等文件已删除。
- 安装状态文件 `logs/install-state.json`：记录安装路径、QQ 版本、本体位置，供卸载与自检使用。桌面程序与命令行脚本共用此文件。
- 环境变量 `LITELOADERQQNT_ROOT`（指定本体位置）、`LITELOADERQQNT_QQ_ROOT`（指定 QQ 安装位置）、`LITELOADERQQNT_DISABLE=1`（临时禁用加载器）、`LITELOADERQQNT_SKIP_PROCESS_CHECK=1`（跳过进程检查，仅测试用）。
- `.gitattributes`：强制 `.bat` 使用 CRLF、源码使用 LF，避免换行符导致的跨平台故障。
- CI 新增跨平台冒烟测试与批处理脚本卫生检查。

### 修复

- **批处理脚本无法执行**：三个 `.bat` 原先以 LF 换行存入仓库，Windows 的 `cmd.exe` 会在代码页生效前按字节切分命令行，导致整段脚本被当成一行执行，出现 `'%P' 不是内部或外部命令` 之类的报错、脚本主体从未运行。现全部改为 CRLF + 纯 ASCII，中文提示统一由 Node 脚本输出，并新增 `.gitattributes` 强制换行符，避免跨平台 checkout 后复发。
- **安装时写入非原子**：直接用 `copyFileSync` 覆盖 `resources\app.asar` 会先截断目标文件。若中途被杀毒软件拦截、断电或磁盘写满，会留下半个 asar；由于 Electron 优先加载 `app.asar`，这会直接导致 QQ 无法启动。现改为「临时文件 + rename」原子替换。
- **卸载在包损坏时拒绝工作（死锁）**：原实现只通过读取包内 `package.json` 判断归属，包被写坏时读不出内容便判定为「不是本工具生成」而拒绝删除，用户既不能用也卸不掉。现增加安装状态文件作为首要依据，并区分「不可读但确曾安装」的情况。
- **卸载可能改错版本目录**：原实现只按 `config.json` 的 `curVersion` 定位。QQ 升级会新建版本目录，影子包残留在旧目录里，卸载会误报「已经是干净状态」。现改为依据安装记录定位，并在未设置显式路径时才回退到当前版本。
- **显式指定路径却回落到其他目录**：设置 `LITELOADERQQNT_QQ_ROOT` 后，原先仅在候选列表末尾追加，找不到时仍会继续扫描注册表与常见路径，可能改动非目标目录。现改为严格限定范围内查找。
- **`install-theme.js` 对新用户必然失败**：脚本依赖一个从未纳入版本管理、也没有任何代码生成的 `backup/_theme_dl/tree.json`，干净环境下运行会直接报「缺少文件清单」。现改为运行时从 GitHub API 拉取文件清单，并加入超时、路径穿越防护、下载完整性与安装后逐文件校验。
- **影子包硬编码项目绝对路径**：原入口脚本把安装时的项目路径写死进 asar，项目目录一旦改名或移动，加载器会静默失效（QQ 仍能启动，但所有插件消失）。现改为写入独立的 `path.txt`，并支持 `LITELOADERQQNT_ROOT` 环境变量覆盖。
- **单个插件清单损坏导致所有插件消失**：`scanPluginDirectory()` 对整个目录做 `map` + `JSON.parse`，任一插件的 `manifest.json` 是坏 JSON 就会整体抛错，上层 `loadAllPlugins()` 一挂，**所有插件一起消失**。现改为逐插件解析，坏清单跳过并在控制台记录路径，其余插件不受影响。
- **`platform` 字段异常导致加载中断**：`getPluginInstance()` 直接调用 `plugin.manifest.platform.includes(...)`，字段缺失或不是数组时抛 `TypeError`，后果同上。现改为先判断是否为数组，异常插件标记为「不兼容」正常列出，而不是让整次加载失败。
- **缺少 `slug` 的插件污染插件表**：原先会以 `undefined` 作为键写入插件对象。现改为跳过并记录路径。
- **`path.data` 异常时路径构造崩溃**：`getPluginInstance()` 直接用 `LiteLoader.path.data` 拼接数据目录，该字段异常缺失时 `path.join` 抛错并中断加载。现增加类型判断，缺失时退回插件目录。
- **默认配置永不落盘**：`store.js` 的 `getPluginConfig` 调用了自身并不存在的 `exports.setConfig`（实际导出名为 `setPluginConfig`），`TypeError` 被外层空 `catch` 吞掉，表现为插件默认配置永远不生成、下次读取又回到默认值。已修正调用名。
- **插件管理开关状态错乱**：主进程写入 `deleting_plugins[slug]` 的字段是 `{self, data}`，渲染层却读取 `data_path`，导致「删除插件数据」开关初始状态恒为关；两个删除开关互相覆盖。
- **图形界面安装插件 100% 失败**：渲染层读取 `File.path`，该属性在 Electron 32 起已被移除（本项目运行在 Electron 40 上）。现改用 `webUtils.getPathForFile`，在 preload 侧取真实路径。
- **设置页更新检查永远误报「已是最新」**：请求地址拼接自 `package.json` 的 `repository.url`，原先指向已归档的上游仓库。现指向本 fork。
- **移除第三方内容拉取**：设置页原会每 10 秒向 `v1.hitokoto.cn` 请求「一言」，并在搜索框触发彩蛋时打开外部随机图片接口。前者在无网络时每 10 秒产生一条未处理拒绝，且会在用户打开设置页时向第三方暴露 IP 与 UA。两处均已移除，行为与「本项目不收集数据」的定位保持一致。

### 已知问题

- **`local://` 协议可读取任意本地文件（刻意未收紧）**：协议处理器的 `default` 分支把 host 当作任意主机名拼成 `file://` 请求，形如 `local:///C:/Windows/win.ini` 的构造可越过项目目录。之所以不收紧：现有插件生态把它当作通用文件读取通道（壁纸、背景、媒体加载均依赖），加白名单会让这些插件直接失效；同时 QQ 自身的 `appimg://` 协议仍可读取任意绝对路径，只堵这一条既不消除风险、又会破坏生态。当前定位是「安装前静态审查 + 如实告知」，而非运行时拦截。

### 变更

- `package.json` 的 `repository`、`bugs`、`homepage` 指向本 fork，不再指向上游归档仓库。
- README 重写：补充风险提示与免责声明、会改动哪些文件、两种安装方式对比、自检、排障、精确到 build 的兼容性矩阵、联网行为披露。
- `LICENSE` 补充 fork 的版权声明（MIT 要求保留原声明）。

## [v1.4.1-fix.3]

### 修复

- 适配 QQ 9.9.38 的签名校验机制，改用影子 ASAR 方案装载，不再修改 `resources\app\package.json` 的 `main` 字段。
- 修复 Node 24 下 `Dirent.path` 被移除导致的插件扫描崩溃。
- 修复重新安装插件时 `deletePlugin` 参数类型错误。

### 新增

- 安装/还原脚本改为自动探测 QQ 安装路径，不再硬编码盘符与用户名。
- 新增 Release CI，发行包内置依赖，解压即用。

## [v1.4.1]

上游 LiteLoaderQQNT 的最后一个版本，本 fork 以此为基线。
