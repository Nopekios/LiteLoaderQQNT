# 更新日志

本文件记录本 fork（[Nopekios/LiteLoaderQQNT](https://github.com/Nopekios/LiteLoaderQQNT)）相对上游 `LiteLoaderQQNT/LiteLoaderQQNT` 的所有改动。

上游已于 2026-05-17 归档为只读，此后所有变更均在本仓库进行。

版本号规则：`<上游版本>-fix.<修订序号>`。上游版本部分保持不变，表示仍基于同一份上游代码。

## [Unreleased]

### 修复

- **批处理脚本无法执行**：三个 `.bat` 原先以 LF 换行存入仓库，Windows 的 `cmd.exe` 会在代码页生效前按字节切分命令行，导致整段脚本被当成一行执行，出现 `'%P' 不是内部或外部命令` 之类的报错、脚本主体从未运行。现全部改为 CRLF + 纯 ASCII，中文提示统一由 Node 脚本输出，并新增 `.gitattributes` 强制换行符，避免跨平台 checkout 后复发。
- **安装时写入非原子**：直接用 `copyFileSync` 覆盖 `resources\app.asar` 会先截断目标文件。若中途被杀毒软件拦截、断电或磁盘写满，会留下半个 asar；由于 Electron 优先加载 `app.asar`，这会直接导致 QQ 无法启动。现改为「临时文件 + rename」原子替换。
- **卸载在包损坏时拒绝工作（死锁）**：原实现只通过读取包内 `package.json` 判断归属，包被写坏时读不出内容便判定为「不是本工具生成」而拒绝删除，用户既不能用也卸不掉。现增加安装状态文件作为首要依据，并区分「不可读但确曾安装」的情况。
- **卸载可能改错版本目录**：原实现只按 `config.json` 的 `curVersion` 定位。QQ 升级会新建版本目录，影子包残留在旧目录里，卸载会误报「已经是干净状态」。现改为依据安装记录定位，并在未设置显式路径时才回退到当前版本。
- **显式指定路径却回落到其他目录**：设置 `LITELOADERQQNT_QQ_ROOT` 后，原先仅在候选列表末尾追加，找不到时仍会继续扫描注册表与常见路径，可能改动非目标目录。现改为严格限定范围内查找。
- **`install-theme.js` 对新用户必然失败**：脚本依赖一个从未纳入版本管理、也没有任何代码生成的 `backup/_theme_dl/tree.json`，干净环境下运行会直接报「缺少文件清单」。现改为运行时从 GitHub API 拉取文件清单，并加入超时、路径穿越防护、下载完整性与安装后逐文件校验。
- **影子包硬编码项目绝对路径**：原入口脚本把安装时的项目路径写死进 asar，项目目录一旦改名或移动，加载器会静默失效（QQ 仍能启动，但所有插件消失）。现改为写入独立的 `path.txt`，并支持 `LITELOADERQQNT_ROOT` 环境变量覆盖。
- **插件扫描崩溃导致加载器整体失效**：单个插件 `manifest.json` 缺少 `platform` 字段、`dependencies` 不是数组或 JSON 语法错误，都会让 `loadAllPlugins()` 抛错并一路传到入口，导致 LiteLoader 完全失效、所有插件消失。现改为逐插件隔离。
- **默认配置永不落盘**：`store.js` 调用了自身并不存在的 `exports.setConfig`（实际导出名为 `setPluginConfig`），`TypeError` 被外层空 `catch` 吞掉。
- **插件管理开关状态错乱**：主进程写入 `deleting_plugins[slug]` 的字段是 `{self, data}`，渲染层却读取 `data_path`，导致「删除插件数据」开关初始状态恒为关；两个删除开关互相覆盖。
- **图形界面安装插件 100% 失败**：渲染层读取 `File.path`，该属性在 Electron 32 起已被移除（本项目运行在 Electron 40 上）。
- **`local://` 协议可读取任意本地文件**：协议处理器未对 host 与路径做任何约束，`local:///C:/Windows/win.ini` 等构造可越过项目目录。
- **设置页更新检查永远误报「已是最新」**：请求地址拼接自 `package.json` 的 `repository.url`，原先指向已归档的上游仓库。
- **移除第三方内容拉取**：设置页原会每 10 秒向 `v1.hitokoto.cn` 请求「一言」，并在搜索框触发彩蛋时打开外部随机图片接口。前者在无网络时每 10 秒产生一条未处理拒绝，且会在用户打开设置页时向第三方暴露 IP 与 UA；两者均已移除，行为与「本项目不收集数据」的定位保持一致。

### 新增

- `launcher/doctor.js` 自检脚本：核对 QQ 安装位置、签名文件清单、Electron fuse 状态、影子包完整性、本体路径是否因目录移动而失效、插件 manifest 合法性。fuse 状态直接从 `QQNT.dll` / `QQ.exe` 二进制中解析。
- `launcher/install.bat`、`restore.bat`、`install-theme.bat`：替换原中文文件名脚本，内容纯 ASCII。原 `安装.bat` 等文件已删除。
- 安装状态文件 `logs/install-state.json`：记录安装路径、QQ 版本、本体位置，供卸载与自检使用。
- 环境变量 `LITELOADERQQNT_ROOT`（指定本体位置）、`LITELOADERQQNT_QQ_ROOT`（指定 QQ 安装位置）、`LITELOADERQQNT_DISABLE=1`（临时禁用加载器）。
- `.gitattributes`：强制 `.bat` 使用 CRLF、源码使用 LF，避免换行符导致的跨平台故障。
- CI 新增跨平台冒烟测试与批处理脚本卫生检查。

### 变更

- `package.json` 的 `repository`、`bugs`、`homepage` 指向本 fork，不再指向上游归档仓库。
- README 重写：补充前置要求、自检、排障、精确到 build 的兼容性矩阵、联网行为披露。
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
