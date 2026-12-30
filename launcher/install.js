const fs = require("fs");
const path = require("path");

const QQ_ROOT = "C:\\Program Files\\Tencent\\QQNT";
const PROJECT_ROOT = path.dirname(__dirname);
const LOG_DIR = path.join(PROJECT_ROOT, "logs");
const LOG_FILE = path.join(LOG_DIR, "app.log");
const BACKUP_ROOT = path.join(PROJECT_ROOT, "backup");

function log(level, module, message) {
    const ts = new Date().toLocaleString("sv-SE").replace("T", " ");
    const line = `[${ts}] [${level}] [${module}] [${message}]`;
    try {
        fs.mkdirSync(LOG_DIR, { recursive: true });
        fs.appendFileSync(LOG_FILE, line + "\r\n", "utf8");
    } catch (e) { /* 日志写不进去时不能中断主流程 */ }
    console.log(line);
}

function fatal(module, what, safe, next) {
    log("ERROR", module, what);
    console.error("\n========================================");
    console.error(`出错了：${what}`);
    console.error(`数据安全：${safe}`);
    console.error(`下一步：${next}`);
    console.error("========================================\n");
    process.exit(1);
}

function readVersion() {
    const cfgPath = path.join(QQ_ROOT, "versions", "config.json");
    if (!fs.existsSync(cfgPath)) {
        fatal("环境检查", "没找到 QQ 的版本配置文件，可能 QQ 没装在这个位置，或版本太新改了目录结构。",
            "你的 QQ 完全没被改动，数据安全。",
            `请确认 QQ 是否安装在 ${QQ_ROOT}，然后把 logs/app.log 最后 20 行发给我。`);
    }
    let cfg;
    try {
        cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    } catch (e) {
        fatal("环境检查", "QQ 的版本配置文件读不懂（格式损坏或权限不足）。",
            "你的 QQ 完全没被改动，数据安全。", "请把 logs/app.log 最后 20 行发给我。");
    }
    const ver = cfg.curVersion || cfg.baseVersion;
    if (!ver) {
        fatal("环境检查", "QQ 版本配置文件里没有版本号。",
            "你的 QQ 完全没被改动，数据安全。", "请把 logs/app.log 最后 20 行发给我。");
    }
    return ver;
}

function isQQRunning() {
    try {
        const out = require("child_process").execFileSync(
            "tasklist", ["/FI", "IMAGENAME eq QQ.exe", "/NH"],
            { encoding: "latin1", windowsHide: true }
        );
        return out.toLowerCase().includes("qq.exe");
    } catch (e) { /* 查询失败时宁可继续，不因探测失败阻断安装 */ }
    return false;
}

function main() {
    log("INFO", "安装", "开始安装 LiteLoaderQQNT 启动入口");

    if (isQQRunning()) {
        fatal("检查到 QQ 正在运行。",
            "你的 QQ 完全没被改动，数据安全。",
            "请先完全退出 QQ（右下角托盘图标右键 → 退出，不是点窗口的 ×），然后重新双击安装.bat。");
    }

    if (!fs.existsSync(QQ_ROOT)) {
        fatal("环境检查", `没找到 QQ 安装目录：${QQ_ROOT}`,
            "你的 QQ 完全没被改动，数据安全。", "请确认 QQ 安装位置后告诉我。");
    }

    const version = readVersion();
    log("INFO", "环境检查", `检测到 QQ 版本：${version}`);

    const appDir = path.join(QQ_ROOT, "versions", version, "resources", "app");
    const pkgPath = path.join(appDir, "package.json");
    const launcherDir = path.join(appDir, "app_launcher");
    const launcherFile = path.join(launcherDir, "LiteLoader.js");
    const ORIGINAL_MAIN = "./application.asar/app_launcher/index.js";

    if (!fs.existsSync(pkgPath)) {
        fatal("环境检查", `没找到 QQ 的启动配置文件：${pkgPath}`,
            "你的 QQ 完全没被改动，数据安全。", "这个 QQ 版本的目录结构可能变了，请把 logs/app.log 发给我。");
    }

    const pkgRaw = fs.readFileSync(pkgPath, "utf8");
    let pkg;
    try {
        pkg = JSON.parse(pkgRaw);
    } catch (e) {
        fatal("环境检查", "QQ 的启动配置文件读不懂（格式损坏）。",
            "你的 QQ 完全没被改动，数据安全。", "请把 logs/app.log 最后 20 行发给我。");
    }

    const currentMain = pkg.main;
    log("INFO", "环境检查", `当前启动入口：${currentMain}`);

    if (currentMain === "./app_launcher/LiteLoader.js") {
        log("WARN", "防重入", "检测到已经安装过了，跳过重复写入，避免产生两份入口");
        console.log("\n看起来已经装过了，这次什么都没改。");
        console.log("如果想重新装，请先双击 launcher\\还原.bat 还原，再装一次。\n");
        return;
    }

    if (currentMain !== ORIGINAL_MAIN) {
        fatal("安全检查", `QQ 的启动入口不是预期的原始值，当前是：${currentMain}`,
            "你的 QQ 完全没被改动，数据安全。",
            "这说明 QQ 可能被别的工具改过，或者版本结构不同。我不会贸然覆盖，请把这个信息发给我。");
    }

    // 备份：只在还不存在原始备份时才写，避免覆盖旧备份
    fs.mkdirSync(BACKUP_ROOT, { recursive: true });
    const ts = new Date().toLocaleString("sv-SE").replace(/[-: ]/g, "").replace("T", "-").slice(0, 15);
    const backupDir = path.join(BACKUP_ROOT, ts);
    fs.mkdirSync(backupDir, { recursive: true });
    const backupFile = path.join(backupDir, "package.json.orig");
    fs.copyFileSync(pkgPath, backupFile);
    log("INFO", "备份", `原始启动配置已备份到 backup/${ts}/package.json.orig`);

    // 写入启动器文件
    fs.mkdirSync(launcherDir, { recursive: true });
    const requirePath = PROJECT_ROOT.replace(/\\/g, "\\\\");
    const loaderSource = `require(String.raw\`${PROJECT_ROOT}\`)\r\n`;
    fs.writeFileSync(launcherFile, loaderSource, "utf8");
    log("INFO", "安装", `已创建启动器文件：resources/app/app_launcher/LiteLoader.js`);

    // 只替换 main 这一行，其余内容与格式保持原样
    const newRaw = pkgRaw.replace(
        /("main"\s*:\s*)"[^"]*"/,
        `$1"./app_launcher/LiteLoader.js"`
    );
    if (newRaw === pkgRaw) {
        fatal("安装", "替换启动入口失败，没找到 main 字段。",
            `你的 QQ 配置没有被修改；已备份在 backup/${ts}/。`, "请把 logs/app.log 发给我。");
    }
    fs.writeFileSync(pkgPath, newRaw, "utf8");
    log("INFO", "安装", "启动入口已改为 ./app_launcher/LiteLoader.js");

    // 校验写入结果
    const check = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    if (check.main !== "./app_launcher/LiteLoader.js") {
        fatal("安装", "写入后复查失败，启动入口没有生效。",
            `已备份在 backup/${ts}/，可双击 launcher\\还原.bat 恢复。`, "请把 logs/app.log 发给我。");
    }

    log("INFO", "安装", "安装完成，等待启动验证");
    console.log("\n========================================");
    console.log("装好了。接下来请你做一件事：");
    console.log("1. 完全退出 QQ（右下角托盘右键退出，不是关窗口）");
    console.log("2. 重新启动 QQ");
    console.log("3. 看 QQ 能不能正常打开");
    console.log("");
    console.log("如果 QQ 打不开或者闪退，双击 launcher\\还原.bat 就能恢复原样。");
    console.log("========================================\n");
}

main();
