const fs = require("fs");
const path = require("path");

const QQ_DLL = "C:\\Program Files\\Tencent\\QQNT\\versions\\9.9.38-55812\\QQNT.dll";
const PROJECT_ROOT = path.dirname(__dirname);
const BACKUP_DIR = path.join(PROJECT_ROOT, "backup", "20261230-113440");
const BACKUP_DLL = path.join(BACKUP_DIR, "QQNT.dll.orig");
const LOG_DIR = path.join(PROJECT_ROOT, "logs");
const LOG_FILE = path.join(LOG_DIR, "app.log");

const ORIGINAL_SHA256 = "8D082EEBCAE5744062F111C29A6BA1B9EF039F66CC6257A0AE405DFEDBAEC456";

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
    log("ERROR", "还原DLL", what);
    console.error("\n========================================");
    console.error(`出错了：${what}`);
    console.error(`数据安全：${safe}`);
    console.error(`下一步：${next}`);
    console.error("========================================\n");
    process.exit(1);
}

function sha256(file) {
    return require("crypto").createHash("sha256").update(fs.readFileSync(file)).digest("hex").toUpperCase();
}

function isQQRunning() {
    try {
        const out = require("child_process").execFileSync(
            "tasklist", ["/FI", "IMAGENAME eq QQ.exe", "/NH"],
            { encoding: "latin1", windowsHide: true }
        );
        return out.toLowerCase().includes("qq.exe");
    } catch (e) { /* 探测失败不阻断，交由后续写入失败兜底 */ }
    return false;
}

function main() {
    log("INFO", "还原DLL", "开始还原 QQNT.dll");

    if (isQQRunning()) {
        fatal("QQ 正在运行，文件被占用，现在还原会失败。",
            "QQ 没有被这次操作改动，数据安全。",
            "请完全退出 QQ（托盘图标右键 → 退出），然后重新双击 还原DLL.bat。");
    }

    if (!fs.existsSync(BACKUP_DLL)) {
        fatal(`找不到备份文件：${BACKUP_DLL}`,
            "QQNT.dll 没有被这次操作改动，仍是当前状态。",
            "如果 QQ 打不开，请立刻联系 AI，不要自己重装或删除任何文件。");
    }

    const backupHash = sha256(BACKUP_DLL);
    if (backupHash !== ORIGINAL_SHA256) {
        fatal("备份文件已损坏，哈希与原版不符，不敢用它覆盖。",
            "QQNT.dll 没有被这次操作改动，仍是当前状态。",
            `请把这条信息发给 AI：备份哈希 ${backupHash}`);
    }
    log("INFO", "还原DLL", "备份文件哈希校验通过");

    if (fs.existsSync(QQ_DLL)) {
        const currentHash = sha256(QQ_DLL);
        if (currentHash === ORIGINAL_SHA256) {
            log("WARN", "还原DLL", "QQNT.dll 已经是原始状态，无需还原");
            console.log("\n你的 QQNT.dll 本来就是原版，不用还原。\n");
            return;
        }
        log("INFO", "还原DLL", `当前 QQNT.dll 哈希：${currentHash}（已被改动，准备还原）`);
    }

    const ts = new Date().toLocaleString("sv-SE").replace(/[-: ]/g, "").replace("T", "-").slice(0, 15);
    const preDir = path.join(PROJECT_ROOT, "backup", `${ts}-before-dll-restore`);
    fs.mkdirSync(preDir, { recursive: true });
    if (fs.existsSync(QQ_DLL)) {
        fs.copyFileSync(QQ_DLL, path.join(preDir, "QQNT.dll.patched"));
        log("INFO", "还原DLL", `还原前的 DLL 已另存到 backup/${ts}-before-dll-restore/`);
    }

    fs.copyFileSync(BACKUP_DLL, QQ_DLL);
    log("INFO", "还原DLL", "已用备份覆盖 QQNT.dll");

    const resultHash = sha256(QQ_DLL);
    if (resultHash !== ORIGINAL_SHA256) {
        fatal("还原后哈希校验失败，文件和原版仍然不一致。",
            "已把还原前的版本另存了一份，但当前 QQNT.dll 状态不确定。",
            `请立刻把这条发给 AI：还原后哈希 ${resultHash}。不要自己重装 QQ。`);
    }

    log("INFO", "还原DLL", "QQNT.dll 已恢复原版，哈希校验通过");
    console.log("\n========================================");
    console.log("还原好了，QQNT.dll 已回到原始状态，哈希校验通过。");
    console.log("");
    console.log("请你打开 QQ 确认能正常使用。");
    console.log("========================================\n");
}

main();
