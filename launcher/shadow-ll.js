const fs = require("fs");
const path = require("path");
const asar = require("@electron/asar");

const PROJECT_ROOT = path.dirname(__dirname);
const LOG_DIR = path.join(PROJECT_ROOT, "logs");
const LOG_FILE = path.join(LOG_DIR, "app.log");
const LL_LOG = path.join(LOG_DIR, "liteloader.log");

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
    log("ERROR", "装LiteLoader", what);
    console.error("\n========================================");
    console.error(`出错了：${what}`);
    console.error(`数据安全：${safe}`);
    console.error(`下一步：${next}`);
    console.error("========================================\n");
    process.exit(1);
}

// LiteLoader 入口：装好路径钩子 → 拉起 LiteLoader → 由 LiteLoader 加载 QQ 原启动器
const INDEX_JS = `
const fs = require("fs");
const path = require("path");
const Module = require("module");

const llRoot = ${JSON.stringify(PROJECT_ROOT)};
const llLog = ${JSON.stringify(LL_LOG)};

function write(msg) {
    try {
        const stamp = new Date().toLocaleString("sv-SE");
        fs.mkdirSync(path.dirname(llLog), { recursive: true });
        fs.appendFileSync(llLog, "[" + stamp + "] " + msg + "\\r\\n", "utf8");
    } catch (e) {}
}

write("========== LiteLoader 入口启动 ==========");

// ---------- 路径修正钩子（已验证有效，保持原样） ----------
const resourcesPath = process.resourcesPath;
const appDir = path.join(resourcesPath, "app");
const asarPath = path.join(appDir, "application.asar");
const APP_ASAR_PREFIX = path.join(resourcesPath, "app.asar");
const APP_ASAR_APP_PREFIX = path.join(APP_ASAR_PREFIX, "application");

const origResolve = Module._resolveFilename;
let rewriteCount = 0;

function remap(request) {
    if (typeof request !== "string") return null;
    if (!request.startsWith(APP_ASAR_PREFIX)) return null;
    const rel = request.slice(APP_ASAR_PREFIX.length);

    if (request.startsWith(APP_ASAR_APP_PREFIX)) {
        const inner = request.slice(APP_ASAR_APP_PREFIX.length);
        const candidate = path.join(asarPath, inner);
        if (fs.existsSync(candidate)) return candidate;
    }
    const plain = path.join(appDir, rel);
    if (fs.existsSync(plain)) return plain;
    return null;
}

Module._resolveFilename = function (request, parent, isMain, options) {
    const fixed = remap(request);
    if (fixed) {
        try {
            const r = origResolve.call(this, fixed, parent, isMain, options);
            rewriteCount++;
            return r;
        } catch (e) { /* 交给下面的正常流程报错 */ }
    }
    return origResolve.call(this, request, parent, isMain, options);
};

write("路径钩子已安装");

// ---------- 把 LiteLoader 的全局依赖补上 ----------
// LiteLoader 的 store.js 会用 process.resourcesPath 找 major.node，
// 这个在 QQ 环境下天然存在，无需改动。
write("resourcesPath = " + resourcesPath);

// ---------- 拉起 LiteLoader ----------
const llMain = path.join(llRoot, "src", "main.js");
write("LiteLoader 入口 = " + llMain);
write("入口存在 = " + fs.existsSync(llMain));

try {
    require(llMain);
    write("LiteLoader 已加载（其内部会接管 QQ 原启动器）");
} catch (e) {
    write("!!! LiteLoader 加载失败: " + (e && e.message));
    if (e && e.stack) {
        write("!!! STACK: " + String(e.stack).split("\\n").slice(0, 12).join(" || "));
    }
    // 失败时兜底：至少让 QQ 能起来
    try {
        write("尝试直接加载 QQ 原启动器作为兜底");
        require(path.join(asarPath, "app_launcher", "index.js"));
        write("兜底加载成功");
    } catch (e2) {
        write("!!! 兜底也失败: " + (e2 && e2.message));
    }
}

write("路径修正次数 = " + rewriteCount);
write("========== 入口执行完毕 ==========");
`;

const PACKAGE_JSON = `{ "name": "liteloader-shadow", "version": "1.0.0", "main": "index.js" }`;

function main() {
    log("INFO", "装LiteLoader", "开始生成 LiteLoader 影子 asar");

    if (!fs.existsSync(QQ_RESOURCES)) {
        fatal(`找不到 resources 目录：${QQ_RESOURCES}`, "QQ 完全没被改动。", "确认 QQ 版本号。");
    }

    // 安全检查：目标位置若是我们的包则允许替换，否则拒绝
    if (fs.existsSync(TARGET_ASAR)) {
        let isOurs = false;
        try {
            const pkg = asar.extractFile(TARGET_ASAR, "package.json").toString("utf8");
            isOurs = pkg.includes("ll-shadow-probe") || pkg.includes("liteloader-shadow");
        } catch (e) { isOurs = false; }
        if (!isOurs) {
            fatal("目标位置已存在 app.asar，且不是本工具生成的。",
                "QQ 完全没被改动。", `请先确认 ${TARGET_ASAR} 的来源。`);
        }
        log("INFO", "装LiteLoader", "检测到本工具的影子包，将替换为 LiteLoader 版本");
    }

    // 确认 LiteLoader 本体完整
    const llMain = path.join(PROJECT_ROOT, "src", "main.js");
    if (!fs.existsSync(llMain)) {
        fatal("找不到 LiteLoader 本体 src/main.js。", "QQ 完全没被改动。", "确认项目目录是否完整。");
    }

    const staging = path.join(PROJECT_ROOT, "backup", "_staging_ll");
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(staging, { recursive: true });
    fs.writeFileSync(path.join(staging, "package.json"), PACKAGE_JSON, "utf8");
    fs.writeFileSync(path.join(staging, "index.js"), INDEX_JS, "utf8");

    const out = path.join(PROJECT_ROOT, "backup", "shadow-ll.asar");
    try { fs.rmSync(out, { force: true }); } catch (e) { /* 占用则忽略 */ }
    if (fs.existsSync(out)) {
        fatal("shadow-ll.asar 被占用。", "QQ 完全没被改动。", "关闭 QQ 后重试。");
    }

    asar.createPackage(staging, out).then(() => {
        const size = fs.statSync(out).size;
        const expected = fs.statSync(path.join(staging, "index.js")).size;
        const extracted = asar.extractFile(out, "index.js");
        log("INFO", "装LiteLoader", `生成 ${out}（${size} 字节），index.js ${expected}/${extracted.length} 字节`);

        if (extracted.length !== expected || !extracted.toString("utf8").includes("LiteLoader 入口启动")) {
            fatal("打包结果不完整。", "QQ 完全没被改动。", "把这条发给 AI。");
        }

        fs.copyFileSync(out, TARGET_ASAR);
        if (fs.statSync(TARGET_ASAR).size !== size) {
            fatal("放置后大小不一致。", "QQ 完全没被改动。", "把这条发给 AI。");
        }

        log("INFO", "装LiteLoader", `已放置到 ${TARGET_ASAR}`);
        console.log("\n========================================");
        console.log("LiteLoader 影子包已就位。");
        console.log("");
        console.log("请启动 QQ，观察：");
        console.log("1. QQ 能否正常打开并聊天");
        console.log("2. 设置里左侧是否出现 LiteLoaderQQNT 选项");
        console.log("");
        console.log("撤回：双击 launcher\\还原影子.bat");
        console.log("========================================\n");
    }).catch((error) => {
        fatal(`生成 asar 失败：${error.message}`, "QQ 完全没被改动。", "把这条发给 AI。");
    });
}

main();
