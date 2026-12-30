const fs = require("fs");
const path = require("path");
const asar = require("@electron/asar");
const detect = require("./detect-qq.js");

const PROJECT_ROOT = path.dirname(__dirname);
const LOG_DIR = path.join(PROJECT_ROOT, "logs");
const LOG_FILE = path.join(LOG_DIR, "app.log");
const STATE_FILE = path.join(LOG_DIR, "install-state.json");

const SHADOW_MARKER = "liteloader-shadow";

function log(level, module, message) {
    const ts = new Date().toLocaleString("sv-SE").replace("T", " ");
    const line = `[${ts}] [${level}] [${module}] [${message}]`;
    try {
        fs.mkdirSync(LOG_DIR, { recursive: true });
        fs.appendFileSync(LOG_FILE, line + "\r\n", "utf8");
    } catch (e) { /* 日志失败不阻断 */ }
    console.log(line);
}

function fatal(what, safe, next) {
    log("ERROR", "还原", what);
    console.error("\n========================================");
    console.error("出错了：" + what);
    console.error("数据安全：" + safe);
    console.error("下一步：" + next);
    console.error("========================================\n");
    process.exit(1);
}

function readState() {
    try {
        if (!fs.existsSync(STATE_FILE)) return null;
        return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    } catch (e) {
        return null;
    }
}

function clearState() {
    try { fs.rmSync(STATE_FILE, { force: true }); } catch (e) {}
}

/**
 * 判断目标 app.asar 是否由本工具生成。
 * 三道依据，任意一条成立即认领：
 *   1. 安装状态文件记录的路径与目标一致（最可靠，包写坏了也照样能认）
 *   2. 包内 package.json 带标记
 *   3. 包读不出来，但状态文件曾记录过同一路径（半包损坏场景）
 * 原实现只有第 2 条，导致包被写坏时读不出内容 -> 判定"不是我的" -> 拒绝删除，
 * 用户既用不了也卸不掉，只能手动去 Program Files 删文件。
 */
function ownershipCheck(target) {
    const state = readState();
    const resolvedTarget = path.resolve(target);

    if (state && state.asarPath && path.resolve(state.asarPath) === resolvedTarget) {
        return { ours: true, by: "状态文件" };
    }

    try {
        const pkg = asar.extractFile(target, "package.json").toString("utf8");
        if (pkg.includes(SHADOW_MARKER)) return { ours: true, by: "包内标记" };
        return { ours: false, by: "包内无标记" };
    } catch (e) {
        return { ours: false, by: "包无法读取（可能已损坏）", corrupt: true };
    }
}

function backupBeforeRemove(target) {
    const ts = new Date().toLocaleString("sv-SE").replace(/[-: ]/g, "").slice(0, 15);
    const dir = path.join(PROJECT_ROOT, "backup", ts + "-shadow-removed");
    try {
        fs.mkdirSync(dir, { recursive: true });
        fs.copyFileSync(target, path.join(dir, "app.asar.removed"));
        log("INFO", "还原", "删除前的副本已存到 " + path.relative(PROJECT_ROOT, dir));
        return dir;
    } catch (e) {
        log("WARN", "还原", "备份副本失败（不影响删除）：" + e.message);
        return null;
    }
}

/** 安全删除：确认存在、确认可写、删完复查 */
function removeAsar(target) {
    if (!fs.existsSync(target)) return true;
    try {
        fs.unlinkSync(target);
    } catch (e) {
        if (e.code === "EBUSY" || e.code === "EPERM" || e.code === "EACCES") {
            fatal("文件被占用，删除失败。",
                "文件仍在原处，QQ 没有被这次操作改动。",
                "在任务管理器确认没有 QQ.exe / QQNT.exe 后重试。");
        }
        fatal("删除失败：" + e.message,
            "文件可能仍在原处，请手动检查。",
            "手动删除 " + target);
    }
    if (fs.existsSync(target)) {
        fatal("删除后复查发现文件仍存在。", "文件仍在原处。", "手动删除 " + target);
    }
    return true;
}

function main() {
    log("INFO", "还原", "开始移除 LiteLoader 影子 asar");

    if (process.env.LITELOADERQQNT_SKIP_PROCESS_CHECK === "1") {
        log("WARN", "还原", "已通过 LITELOADERQQNT_SKIP_PROCESS_CHECK 跳过进程检测，请自行确认 QQ 已完全退出");
    } else if (detect.isQQRunning()) {
        fatal("QQ 正在运行，文件被占用，现在删除会失败。",
            "QQ 没有被这次操作改动。",
            "请完全退出 QQ（托盘图标右键 → 退出），然后重新运行还原.bat。");
    }

    // 还原范围必须严格受限，绝不遍历"所有可能装了 QQ 的地方"。
    // 曾经踩过的坑：脚本扫描全部候选根目录后，把沙箱外的真实 QQ 目录也纳入删除计划，
    // 只因 QQ 正在运行、文件被锁才没有造成实际破坏。
    // 现在的规则：只处理状态文件明确记录过的路径；没有状态文件时，
    // 只处理环境变量显式指定的根目录，或当前探测到的那一个版本目录。
    const state = readState();
    const targets = [];

    if (state && state.asarPath) {
        const recorded = state.asarPath;
        if (fs.existsSync(recorded)) {
            targets.push({ target: recorded, version: state.qqVersion || "(记录)", resources: path.dirname(recorded) });
            log("INFO", "还原", "按安装记录定位：" + recorded);
        } else {
            log("INFO", "还原", "安装记录中的文件已不存在：" + recorded);
        }
    }

    if (targets.length === 0) {
        const explicitRoot = process.env.LITELOADERQQNT_QQ_ROOT;
        const scoped = explicitRoot
            ? detect.detectAll().filter((item) => path.resolve(item.root) === path.resolve(explicitRoot))
            : [detect.detect()].filter(Boolean);
        if (scoped.length === 0) {
            fatal("没有找到 QQ 安装目录。",
                "QQ 没有被这次操作改动。",
                "确认已安装 Windows 版 QQNT，或设置 LITELOADERQQNT_QQ_ROOT。");
        }
        for (const item of scoped) {
            const target = path.join(item.resources, "app.asar");
            if (fs.existsSync(target)) {
                targets.push({ target, version: item.version, resources: item.resources });
            }
        }
    }

    if (targets.length === 0) {
        log("INFO", "还原", "没有找到需要清理的影子包，已经是干净状态");
        clearState();
        console.log("\n已经是干净状态，没有需要删除的东西。\n");
        return;
    }

    log("INFO", "还原", "待处理 " + targets.length + " 个文件");

    // 先全部判定归属，再动手，避免删一半发现有个不是自己的
    const plan = [];
    const strangers = [];
    for (const item of targets) {
        const check = ownershipCheck(item.target);
        log("INFO", "还原", item.version + " -> " + check.by + (check.ours ? "（本工具生成）" : "（不是本工具生成）"));
        if (check.ours) plan.push(item);
        else strangers.push(item);
    }

    if (plan.length === 0) {
        clearState();
        fatal("找到的 app.asar 都不是本工具生成的，为安全起见不删除。",
            "文件仍在原处，QQ 没有被这次操作改动。",
            "请手动确认以下文件的来源：\n" + strangers.map((s) => "  " + s.target).join("\n"));
    }

    for (const item of plan) {
        backupBeforeRemove(item.target);
        removeAsar(item.target);
        log("INFO", "还原", "已删除 " + item.target);
    }

    clearState();

    console.log("\n========================================");
    console.log("已清理干净，QQ 恢复到安装前的状态。");
    if (plan.length > 1) {
        console.log("（清理了 " + plan.length + " 个版本目录下的影子包）");
    }
    if (strangers.length > 0) {
        console.log("");
        console.log("注意：以下文件不是本工具生成的，未删除：");
        strangers.forEach((s) => console.log("  " + s.target));
    }
    console.log("");
    console.log("请打开 QQ 确认能正常使用。");
    console.log("========================================\n");
}

main();
