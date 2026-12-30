const fs = require("fs");
const path = require("path");

const QQ_ROOT = "C:\\Program Files\\Tencent\\QQNT";
const PROJECT_ROOT = path.dirname(__dirname);
const LOG_DIR = path.join(PROJECT_ROOT, "logs");
const LOG_FILE = path.join(LOG_DIR, "app.log");
const BACKUP_ROOT = path.join(PROJECT_ROOT, "backup");
const ORIGINAL_MAIN = "./application.asar/app_launcher/index.js";

function log(level, module, message) {
    const ts = new Date().toLocaleString("sv-SE").replace("T", " ");
    const line = `[${ts}] [${level}] [${module}] [${message}]`;
    try {
        fs.mkdirSync(LOG_DIR, { recursive: true });
        fs.appendFileSync(LOG_FILE, line + "\r\n", "utf8");
    } catch (e) { /* 日志写不进去时不能中断还原 */ }
    console.log(line);
}

function fatal(what, safe, next) {
    log("ERROR", "还原", what);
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
        fatal("没找到 QQ 的版本配置文件。", "你的 QQ 没有被这次操作改动。", `确认 QQ 是否装在 ${QQ_ROOT}`);
    }
    const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    const ver = cfg.curVersion || cfg.baseVersion;
    if (!ver) fatal("版本文件里没有版本号。", "你的 QQ 没有被这次操作改动。", "把 logs/app.log 发给我。");
    return ver;
}

function findBackups() {
    if (!fs.existsSync(BACKUP_ROOT)) return [];
    return fs.readdirSync(BACKUP_ROOT)
        .filter(name => {
            const f = path.join(BACKUP_ROOT, name, "package.json.orig");
            return fs.existsSync(f);
        })
        .sort()
        .reverse();
}

function main() {
    log("INFO", "还原", "开始还原 QQ 原始启动配置");

    if (!fs.existsSync(QQ_ROOT)) {
        fatal(`没找到 QQ 安装目录：${QQ_ROOT}`, "你的 QQ 没有被这次操作改动。", "确认 QQ 安装位置。");
    }

    const version = readVersion();
    const appDir = path.join(QQ_ROOT, "versions", version, "resources", "app");
    const pkgPath = path.join(appDir, "package.json");
    const launcherDir = path.join(appDir, "app_launcher");
    const launcherFile = path.join(launcherDir, "LiteLoader.js");

    const backups = findBackups();
    if (backups.length === 0) {
        fatal("没有找到任何备份文件，无法还原。",
            "你的 QQ 没有被这次操作改动，仍然是当前状态。",
            "如果你的 QQ 现在打不开，请把 logs/app.log 和 backup 文件夹截图发给我，我来手工处理。");
    }

    const latest = backups[0];
    const backupFile = path.join(BACKUP_ROOT, latest, "package.json.orig");
    log("INFO", "还原", `使用备份：backup/${latest}/package.json.orig`);

    const origRaw = fs.readFileSync(backupFile, "utf8");
    let orig;
    try {
        orig = JSON.parse(origRaw);
    } catch (e) {
        fatal("备份文件损坏，读不出来。", "你的 QQ 没有被这次操作改动。", "把 backup 文件夹截图发给我。");
    }
    if (orig.main !== ORIGINAL_MAIN) {
        fatal(`备份里的启动入口值不是预期原文：${orig.main}`, "你的 QQ 没有被这次操作改动。", "把备份文件内容发给我。");
    }

    if (!fs.existsSync(pkgPath)) {
        fatal(`没找到 QQ 的启动配置文件：${pkgPath}`, "你的 QQ 没有被这次操作改动。", "这个 QQ 版本目录可能变了，把 logs/app.log 发给我。");
    }

    // 还原前，先把当前（被改过的）配置再存一份，防止误丢
    const ts = new Date().toLocaleString("sv-SE").replace(/[-: ]/g, "").replace("T", "-").slice(0, 15);
    const preRestoreDir = path.join(BACKUP_ROOT, `${ts}-before-restore`);
    fs.mkdirSync(preRestoreDir, { recursive: true });
    fs.copyFileSync(pkgPath, path.join(preRestoreDir, "package.json.modified"));
    log("INFO", "还原", `还原前的配置已另存到 backup/${ts}-before-restore/`);

    // 用备份原文整体覆盖回去，保证格式完全一致
    fs.writeFileSync(pkgPath, origRaw, "utf8");

    const check = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    if (check.main !== ORIGINAL_MAIN) {
        fatal("还原后复查失败，启动入口没有恢复。", "已把修改前的状态另存了一份。", "把 logs/app.log 发给我，我手工处理。");
    }
    log("INFO", "还原", `启动入口已恢复为：${ORIGINAL_MAIN}`);

    // 移除安装时创建的启动器文件（仅当它确实是本工具创建的那个）
    if (fs.existsSync(launcherFile)) {
        const content = fs.readFileSync(launcherFile, "utf8");
        if (content.includes("String.raw") && content.includes(PROJECT_ROOT)) {
            fs.unlinkSync(launcherFile);
            log("INFO", "还原", "已移除安装时创建的 LiteLoader.js");
        } else {
            log("WARN", "还原", "LiteLoader.js 内容不是本工具创建的，保留未删");
        }
    }
    try {
        if (fs.existsSync(launcherDir) && fs.readdirSync(launcherDir).length === 0) {
            fs.rmdirSync(launcherDir);
            log("INFO", "还原", "已移除空的 app_launcher 目录");
        }
    } catch (e) { /* 目录删不掉不影响还原结果 */ }

    log("INFO", "还原", "还原完成");
    console.log("\n========================================");
    console.log("还原好了，QQ 已经回到安装前的状态。");
    console.log("");
    console.log("请你做一件事确认一下：完全退出 QQ 再重新打开，应该和以前一样正常。");
    console.log("========================================\n");
}

main();
