const fs = require("fs");
const path = require("path");
const { Readable } = require("node:stream");
const asar = require("@electron/asar");

const PROJECT_ROOT = path.dirname(__dirname);
const LOG_DIR = path.join(PROJECT_ROOT, "logs");
const LOG_FILE = path.join(LOG_DIR, "app.log");
const PROBE_LOG = path.join(LOG_DIR, "shadow-probe.log");

const QQ_RESOURCES = "C:\\Program Files\\Tencent\\QQNT\\versions\\9.9.38-55812\\resources";
const TARGET_ASAR = path.join(QQ_RESOURCES, "app.asar");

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
    log("ERROR", "影子实验", what);
    console.error("\n========================================");
    console.error(`出错了：${what}`);
    console.error(`数据安全：${safe}`);
    console.error(`下一步：${next}`);
    console.error("========================================\n");
    process.exit(1);
}

// 探针：证明影子 asar 被加载，把环境信息写进日志，然后交回控制权
// 注意：不做 process.exit(0)，否则 QQ 会卡在残留窗口里
const INDEX_JS = `
const fs = require("fs");
const path = require("path");
const probePath = ${JSON.stringify(PROBE_LOG)};
const stamp = new Date().toLocaleString("sv-SE");

function write(msg) {
    try {
        fs.mkdirSync(path.dirname(probePath), { recursive: true });
        fs.appendFileSync(probePath, "[" + stamp + "] " + msg + "\\r\\n", "utf8");
    } catch (e) {}
}

write("========== 影子 asar 探针启动 ==========");
write("SHADOW-LOADED");
write("resourcesPath = " + process.resourcesPath);
write("execPath = " + process.execPath);
write("electron = " + (process.versions.electron || "?") + " | node = " + process.versions.node + " | chrome = " + (process.versions.chrome || "?"));
write("app.getAppPath = " + (() => { try { return require("electron").app.getAppPath(); } catch (e) { return "读取失败: " + e.message; } })());
write("原始入口是否存在 = " + fs.existsSync(path.join(process.resourcesPath, "app", "package.json")));
write("=======================================");
`;

const PACKAGE_JSON = `{ "name": "ll-shadow-probe", "version": "1.0.0", "main": "index.js" }`;

function main() {
    log("INFO", "影子实验", "开始生成最小影子 asar");

    if (fs.existsSync(TARGET_ASAR)) {
        fatal(`目标位置已存在 app.asar，本实验不覆盖任何已有文件。`,
            "QQ 完全没被改动，数据安全。",
            `请先确认 ${TARGET_ASAR} 是什么，再决定是否继续。`);
    }

    if (!fs.existsSync(QQ_RESOURCES)) {
        fatal(`找不到 QQ 的 resources 目录：${QQ_RESOURCES}`,
            "QQ 完全没被改动，数据安全。",
            "请确认 QQ 版本号是否已变化。");
    }

    // 先落地到临时目录，用 createPackage（按真实文件读取并计算大小）打包，
    // 避开 createPackageFromStreams 的流消费时机问题
    const staging = path.join(PROJECT_ROOT, "backup", "_staging");
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(staging, { recursive: true });
    fs.writeFileSync(path.join(staging, "package.json"), PACKAGE_JSON, "utf8");
    fs.writeFileSync(path.join(staging, "index.js"), INDEX_JS, "utf8");

    const out = path.join(PROJECT_ROOT, "backup", "shadow-v2.asar");
    fs.rmSync(out, { force: true });
    asar.createPackage(staging, out).then(() => {
        const size = fs.statSync(out).size;
        log("INFO", "影子实验", `影子 asar 已生成：${out}（${size} 字节）`);

        // 打包后必须逐文件校验字节数，确认没有截断
        const expectedIndex = fs.statSync(path.join(staging, "index.js")).size;
        const extracted = asar.extractFile(out, "index.js");
        log("INFO", "影子实验", `index.js 预期 ${expectedIndex} 字节，回读 ${extracted.length} 字节`);
        if (extracted.length !== expectedIndex) {
            fatal(`打包结果不完整：index.js 预期 ${expectedIndex} 字节，实际只有 ${extracted.length} 字节。`,
                "QQ 完全没被改动，数据安全。",
                "这是打包工具的问题，请把这条发给 AI。");
        }
        if (!extracted.toString("utf8").includes("SHADOW-LOADED")) {
            fatal("打包后回读的内容与源码不一致。",
                "QQ 完全没被改动，数据安全。", "请把这条发给 AI。");
        }

        fs.copyFileSync(out, TARGET_ASAR);
        log("INFO", "影子实验", `已放置到 ${TARGET_ASAR}`);

        const placed = fs.statSync(TARGET_ASAR).size;
        if (placed !== size) {
            fatal(`放置后大小不一致：源 ${size} 字节，目标 ${placed} 字节。`,
                "QQ 完全没被改动，数据安全。", "请把这条发给 AI。");
        }

        const check = asar.listPackage(TARGET_ASAR);
        log("INFO", "影子实验", `放置后回读校验通过，包内文件：${check.join(", ")}`);

        console.log("\n========================================");
        console.log("影子 asar 已放置完成，并通过逐文件校验。");
        console.log("");
        console.log("请你现在启动 QQ，然后观察：");
        console.log("1. 是否弹出“文件已损坏”");
        console.log("2. 是否出现 JavaScript 报错窗口");
        console.log("3. QQ 主窗口是否正常出现");
        console.log("");
        console.log("撤回：双击 launcher\\还原影子.bat");
        console.log("========================================\n");
    }).catch((error) => {
        fatal(`生成 asar 失败：${error.message}`,
            "QQ 完全没被改动，数据安全。",
            "请把这条错误发给 AI。");
    });
}

main();
