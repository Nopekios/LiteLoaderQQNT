const fs = require("fs");
const path = require("path");

const PROJECT_ROOT = path.dirname(__dirname);
const LOG_DIR = path.join(PROJECT_ROOT, "logs");
const LOG_FILE = path.join(LOG_DIR, "app.log");
const QQ_RESOURCES = "C:\\Program Files\\Tencent\\QQNT\\versions\\9.9.38-55812\\resources";
const TARGET_ASAR = path.join(QQ_RESOURCES, "app.asar");
const BACKUP_ASAR = path.join(PROJECT_ROOT, "backup", "shadow-probe.asar");

function log(level, module, message) {
    const ts = new Date().toLocaleString("sv-SE").replace("T", " ");
    const line = `[${ts}] [${level}] [${module}] [${message}]`;
    try {
        fs.mkdirSync(LOG_DIR, { recursive: true });
        fs.appendFileSync(LOG_FILE, line + "\r\n", "utf8");
    } catch (e) { /* 日志失败不阻断还原 */ }
    console.log(line);
}

function fatal(what, safe, next) {
    log("ERROR", "还原影子", what);
    console.error("\n========================================");
    console.error(`出错了：${what}`);
    console.error(`数据安全：${safe}`);
    console.error(`下一步：${next}`);
    console.error("========================================\n");
    process.exit(1);
}

function isQQRunning() {
    try {
        const out = require("child_process").execFileSync(
            "tasklist", ["/FI", "IMAGENAME eq QQ.exe", "/NH"],
            { encoding: "latin1", windowsHide: true }
        );
        return out.toLowerCase().includes("qq.exe");
    } catch (e) { /* 探测失败不阻断 */ }
    return false;
}

function main() {
    log("INFO", "还原影子", "开始移除影子 asar");

    if (isQQRunning()) {
        fatal("QQ 正在运行，文件被占用，现在删除会失败。",
            "QQ 没有被这次操作改动。",
            "请完全退出 QQ（托盘图标右键 → 退出），然后重新双击 还原影子.bat。");
    }

    if (!fs.existsSync(TARGET_ASAR)) {
        log("WARN", "还原影子", "app.asar 不存在，已经是干净状态");
        console.log("\n已经是干净状态，没有需要删除的东西。\n");
        return;
    }

    // 只删自己放进去的那个：以包内是否含本工具的探针标记为准，不做大小假设
    const backupExists = fs.existsSync(BACKUP_ASAR);
    let isOurs = false;
    try {
        const asar = require("@electron/asar");
        const pkg = asar.extractFile(TARGET_ASAR, "package.json").toString("utf8");
        isOurs = pkg.includes("ll-shadow-probe");
    } catch (e) {
        isOurs = false;
    }
    if (!isOurs) {
        fatal("当前的 app.asar 不是本工具生成的（包内没有探针标记），为安全起见不删除。",
            "QQ 没有被这次操作改动，文件仍在原处。",
            `请手动确认 ${TARGET_ASAR} 的来源后再决定。`);
    }
    log("INFO", "还原影子", "已确认为本工具生成的影子包，可以安全删除");

    const ts = new Date().toLocaleString("sv-SE").replace(/[-: ]/g, "").replace("T", "-").slice(0, 15);
    const preDir = path.join(PROJECT_ROOT, "backup", `${ts}-shadow-removed`);
    fs.mkdirSync(preDir, { recursive: true });
    fs.copyFileSync(TARGET_ASAR, path.join(preDir, "app.asar.removed"));
    log("INFO", "还原影子", `删除前的副本已存到 backup/${ts}-shadow-removed/`);

    fs.unlinkSync(TARGET_ASAR);
    log("INFO", "还原影子", "已删除 resources/app.asar");

    if (fs.existsSync(TARGET_ASAR)) {
        fatal("删除后复查发现文件仍存在。",
            "QQ 没有被这次操作改动。", "请把这条发给 AI。");
    }

    log("INFO", "还原影子", "还原完成，resources 目录已恢复干净");
    console.log("\n========================================");
    console.log("已清理干净，QQ 恢复到实验前的状态。");
    console.log("");
    console.log("请你打开 QQ 确认能正常使用。");
    console.log("========================================\n");
}

main();
