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
    log("ERROR", "方案A2", what);
    console.error("\n========================================");
    console.error(`出错了：${what}`);
    console.error(`数据安全：${safe}`);
    console.error(`下一步：${next}`);
    console.error("========================================\n");
    process.exit(1);
}

// A2：安装模块解析钩子，记录所有失败请求，并尝试重定向到 application.asar
const INDEX_JS = `
const fs = require("fs");
const path = require("path");
const Module = require("module");

const probePath = ${JSON.stringify(PROBE_LOG)};
const stamp = new Date().toLocaleString("sv-SE");

function write(msg) {
    try {
        fs.mkdirSync(path.dirname(probePath), { recursive: true });
        fs.appendFileSync(probePath, "[" + stamp + "] " + msg + "\\r\\n", "utf8");
    } catch (e) {}
}

const resourcesPath = process.resourcesPath;
const appDir = path.join(resourcesPath, "app");
const asarPath = path.join(appDir, "application.asar");

write("========== A2：模块解析诊断 ==========");
write("appDir = " + appDir);
write("asarPath = " + asarPath);

// ---- 安装解析钩子 ----
const origResolve = Module._resolveFilename;
let resolveCount = 0;
let failCount = 0;
let rewriteCount = 0;

// QQ 的模块路径按标准 Electron 布局（resources/app.asar）推算，
// 但实际部署在 resources/app/。需要把错位路径映射回真实位置。
const APP_ASAR_PREFIX = path.join(resourcesPath, "app.asar");
const APP_ASAR_APP_PREFIX = path.join(APP_ASAR_PREFIX, "application");

function tryResolve(request, parent, isMain, options) {
    return origResolve.call(Module, request, parent, isMain, options);
}

// 返回修正后的路径，找不到则返回 null
function remap(request) {
    if (typeof request !== "string") return null;
    if (!request.startsWith(APP_ASAR_PREFIX)) return null;

    const rel = request.slice(APP_ASAR_PREFIX.length);

    // 规则 1：app.asar\application\X → app\application.asar\X
    if (request.startsWith(APP_ASAR_APP_PREFIX)) {
        const inner = request.slice(APP_ASAR_APP_PREFIX.length);
        const candidate = path.join(asarPath, inner);
        if (fs.existsSync(candidate)) return candidate;
    }

    // 规则 2：app.asar\X → app\X（原生模块、静态资源等）
    const plain = path.join(appDir, rel);
    if (fs.existsSync(plain)) return plain;

    return null;
}

Module._resolveFilename = function (request, parent, isMain, options) {
    resolveCount++;

    // 先尝试错位路径修正
    const fixed = remap(request);
    if (fixed) {
        try {
            const r = tryResolve(fixed, parent, isMain, options);
            rewriteCount++;
            write("RESOLVE-REWRITE " + request.replace(APP_ASAR_PREFIX, "") + " → 映射成功");
            return r;
        } catch (e) {
            write("RESOLVE-REWRITE 失败 " + request.replace(APP_ASAR_PREFIX, "") + " → " + e.message);
        }
    }

    try {
        return tryResolve(request, parent, isMain, options);
    } catch (err) {
        failCount++;
        const parentFile = parent && parent.filename ? parent.filename : "(无)";
        write("RESOLVE-FAIL[" + failCount + "] request=" + request);
        write("    parent=" + parentFile);
        write("    err=" + String(err.message).split("\\n")[0]);

        // 兜底：父模块在 asar 内，把相对请求拼到 asar 根
        if (parentFile.includes("application.asar") && !path.isAbsolute(request)) {
            const candidate = path.join(asarPath, request);
            try {
                const r = tryResolve(candidate, parent, isMain, options);
                write("    → 兜底重定向成功: " + candidate);
                return r;
            } catch (e2) {
                write("    → 兜底重定向失败: " + e2.message);
            }
        }

        throw err;
    }
};

process.on("uncaughtException", (err) => {
    write("!!! UNCAUGHT: " + (err && err.message));
    if (err && err.stack) {
        write("!!! STACK: " + String(err.stack).split("\\n").slice(0, 10).join(" || "));
    }
});

process.on("unhandledRejection", (reason) => {
    write("!!! UNHANDLED-REJECTION: " + String(reason).slice(0, 400));
});

// ---- 加载原启动器 ----
const origEntry = path.join(asarPath, "app_launcher", "index.js");
write("原启动器 = " + origEntry);
try {
    require(origEntry);
    write("require(原启动器) 调用完成");
} catch (e) {
    write("require(原启动器) 抛错: " + e.message);
    if (e.stack) write("     stack: " + String(e.stack).split("\\n").slice(0, 8).join(" || "));
}

write("已解析请求总数 = " + resolveCount + " | 路径修正 = " + rewriteCount + " | 失败数 = " + failCount);
write("========== 诊断结束（等着看后续异步错误）==========");
`;

const PACKAGE_JSON = `{ "name": "ll-shadow-probe", "version": "1.0.0", "main": "index.js" }`;

function main() {
    log("INFO", "方案A2", "开始生成 A2 诊断影子 asar");

    if (fs.existsSync(TARGET_ASAR)) {
        // 只在确认是自己上一版影子包时允许替换，绝不动来源不明的文件
        let isOurs = false;
        try {
            const pkg = asar.extractFile(TARGET_ASAR, "package.json").toString("utf8");
            isOurs = pkg.includes("ll-shadow-probe");
        } catch (e) { isOurs = false; }
        if (!isOurs) {
            fatal("目标位置已存在 app.asar，且不是本工具生成的。",
                "QQ 完全没被改动。", `请先确认 ${TARGET_ASAR} 的来源。`);
        }
        log("INFO", "方案A2", "检测到上一版影子包，将替换为新版本");
    }
    if (!fs.existsSync(QQ_RESOURCES)) {
        fatal(`找不到 resources 目录：${QQ_RESOURCES}`, "QQ 完全没被改动。", "确认 QQ 版本号。");
    }

    const staging = path.join(PROJECT_ROOT, "backup", "_staging_a2");
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(staging, { recursive: true });
    fs.writeFileSync(path.join(staging, "package.json"), PACKAGE_JSON, "utf8");
    fs.writeFileSync(path.join(staging, "index.js"), INDEX_JS, "utf8");

    const out = path.join(PROJECT_ROOT, "backup", "shadow-a2c.asar");
    try { fs.rmSync(out, { force: true }); } catch (e) { /* 占用则忽略 */ }
    if (fs.existsSync(out)) {
        fatal("旧的 shadow-a2.asar 被占用。", "QQ 完全没被改动。", "关闭 QQ 后重试。");
    }

    asar.createPackage(staging, out).then(() => {
        const size = fs.statSync(out).size;
        const expected = fs.statSync(path.join(staging, "index.js")).size;
        const extracted = asar.extractFile(out, "index.js");
        log("INFO", "方案A2", `生成 ${out}（${size} 字节），index.js ${expected}/${extracted.length} 字节`);

        if (extracted.length !== expected || !extracted.toString("utf8").includes("A2")) {
            fatal("打包结果不完整。", "QQ 完全没被改动。", "把这条发给 AI。");
        }

        fs.copyFileSync(out, TARGET_ASAR);
        if (fs.statSync(TARGET_ASAR).size !== size) {
            fatal("放置后大小不一致。", "QQ 完全没被改动。", "把这条发给 AI。");
        }

        log("INFO", "方案A2", `已放置到 ${TARGET_ASAR}`);
        console.log("\n========================================");
        console.log("A2 诊断版已就位。");
        console.log("");
        console.log("请启动 QQ，等出现报错窗口后关闭它，然后回来告诉我。");
        console.log("这次日志会记录：所有模块解析失败、完整错误栈、异步异常。");
        console.log("");
        console.log("撤回：双击 launcher\\还原影子.bat");
        console.log("========================================\n");
    }).catch((error) => {
        fatal(`生成 asar 失败：${error.message}`, "QQ 完全没被改动。", "把这条发给 AI。");
    });
}

main();
