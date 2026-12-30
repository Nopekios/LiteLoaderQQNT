const fs = require("fs");
const path = require("path");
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
    log("ERROR", "方案A", what);
    console.error("\n========================================");
    console.error(`出错了：${what}`);
    console.error(`数据安全：${safe}`);
    console.error(`下一步：${next}`);
    console.error("========================================\n");
    process.exit(1);
}

// 方案 A：先记下自己是被影子加载的，再 require 原启动器，看能否接回 QQ 流程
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

function safeCall(label, fn) {
    try {
        const r = fn();
        write(label + " → 成功： " + String(r).slice(0, 300));
        return { ok: true, value: r };
    } catch (e) {
        write(label + " → 失败： " + (e && e.message ? e.message : String(e)));
        if (e && e.stack) write("    stack: " + String(e.stack).split("\\n").slice(0, 4).join(" | "));
        return { ok: false, error: e };
    }
}

write("========== 方案A：require 原启动器 ==========");
write("SHADOW-LOADED");
write("app.getAppPath = " + (() => { try { return require("electron").app.getAppPath(); } catch (e) { return "读取失败"; } })());

const resourcesPath = process.resourcesPath;
const origEntry = path.join(resourcesPath, "app", "application.asar", "app_launcher", "index.js");
write("原启动器路径 = " + origEntry);
write("原启动器存在 = " + fs.existsSync(origEntry));

// 关键实验：直接 require 加密 asar 内的启动器
const result = safeCall("require(原启动器)", () => require(origEntry) && "已返回");

if (!result.ok) {
    // 再试探：能否 require 整个 application.asar 的 package.json 拿 main
    safeCall("读取 application.asar 内 package.json", () => {
        const p = path.join(resourcesPath, "app", "application.asar", "package.json");
        return fs.readFileSync(p, "utf8").slice(0, 400);
    });
    // 试探：application.json 是否可被 require 解析
    safeCall("读取 application.json", () => {
        const p = path.join(resourcesPath, "app", "application.json");
        return Object.keys(JSON.parse(fs.readFileSync(p, "utf8"))).join(",");
    });
}

write("========== 探针结束 ==========");
`;

const PACKAGE_JSON = `{ "name": "ll-shadow-probe", "version": "1.0.0", "main": "index.js" }`;

function main() {
    log("INFO", "方案A", "开始生成方案 A 影子 asar");

    if (fs.existsSync(TARGET_ASAR)) {
        fatal("目标位置已存在 app.asar，本实验不覆盖任何已有文件。",
            "QQ 完全没被改动，数据安全。",
            `请先确认 ${TARGET_ASAR} 的来源。`);
    }

    if (!fs.existsSync(QQ_RESOURCES)) {
        fatal(`找不到 resources 目录：${QQ_RESOURCES}`, "QQ 完全没被改动。", "确认 QQ 版本号是否变化。");
    }

    const staging = path.join(PROJECT_ROOT, "backup", "_staging_a");
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(staging, { recursive: true });
    fs.writeFileSync(path.join(staging, "package.json"), PACKAGE_JSON, "utf8");
    fs.writeFileSync(path.join(staging, "index.js"), INDEX_JS, "utf8");

    const out = path.join(PROJECT_ROOT, "backup", "shadow-a.asar");
    try { fs.rmSync(out, { force: true }); } catch (e) { /* 被占用则忽略 */ }
    if (fs.existsSync(out)) {
        fatal("旧的 shadow-a.asar 被占用无法覆盖。", "QQ 完全没被改动。", "关闭 QQ 后重试。");
    }

    asar.createPackage(staging, out).then(() => {
        const size = fs.statSync(out).size;
        const expected = fs.statSync(path.join(staging, "index.js")).size;
        const extracted = asar.extractFile(out, "index.js");
        log("INFO", "方案A", `生成 ${out}（${size} 字节），index.js ${expected}/${extracted.length} 字节`);

        if (extracted.length !== expected || !extracted.toString("utf8").includes("SHADOW-LOADED")) {
            fatal("打包结果不完整或内容不一致。", "QQ 完全没被改动，数据安全。", "把这条发给 AI。");
        }

        fs.copyFileSync(out, TARGET_ASAR);
        const placed = fs.statSync(TARGET_ASAR).size;
        if (placed !== size) {
            fatal(`放置后大小不一致：${size} vs ${placed}`, "QQ 完全没被改动。", "把这条发给 AI。");
        }

        log("INFO", "方案A", `已放置到 ${TARGET_ASAR}，包内：${asar.listPackage(TARGET_ASAR).join(", ")}`);
        console.log("\n========================================");
        console.log("方案 A 影子 asar 已就位，并通过校验。");
        console.log("");
        console.log("请启动 QQ，观察：");
        console.log("1. QQ 主窗口是否正常出现（方案 A 成功）");
        console.log("2. 是否只有进程无窗口（require 失败）");
        console.log("3. 是否弹出报错窗口（加密模块拒绝加载）");
        console.log("");
        console.log("撤回：双击 launcher\\还原影子.bat");
        console.log("========================================\n");
    }).catch((error) => {
        fatal(`生成 asar 失败：${error.message}`, "QQ 完全没被改动。", "把这条发给 AI。");
    });
}

main();
