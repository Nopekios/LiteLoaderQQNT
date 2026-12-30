
const fs = require("fs");
const path = require("path");
const Module = require("module");

function appendLog(line) {
    try {
        const root = resolveRoot();
        if (!root) return;
        const dir = path.join(root, "logs");
        fs.mkdirSync(dir, { recursive: true });
        const stamp = new Date().toLocaleString("sv-SE");
        fs.appendFileSync(path.join(dir, "liteloader.log"), "[" + stamp + "] " + line + "\r\n", "utf8");
    } catch (e) {}
}

// LiteLoader 本体位置：优先读安装时写入的 path.txt，其次读环境变量
function resolveRoot() {
    const candidates = [];
    try {
        const p = path.join(__dirname, "path.txt");
        if (fs.existsSync(p)) candidates.push(fs.readFileSync(p, "utf8").trim());
    } catch (e) {}
    if (process.env.LITELOADERQQNT_ROOT) candidates.push(process.env.LITELOADERQQNT_ROOT);
    for (const c of candidates) {
        if (!c) continue;
        try {
            if (fs.existsSync(path.join(c, "src", "main.js"))) return c;
        } catch (e) {}
    }
    return candidates[0] || null;
}

appendLog("========== LiteLoader 入口启动 ==========");

// QQ 启动器按标准 Electron 布局推算路径，得到 resources\app.asar\application\X，
// 而真实文件在 resources\app\application.asar\X。用解析钩子做两级映射修正。
const resourcesPath = process.resourcesPath;
const appDir = path.join(resourcesPath, "app");
const qqAsarPath = path.join(appDir, "application.asar");
const APP_ASAR_PREFIX = path.join(resourcesPath, "app.asar");
const APP_ASAR_APP_PREFIX = path.join(APP_ASAR_PREFIX, "application");

const origResolve = Module._resolveFilename;
let rewriteCount = 0;

function remap(request) {
    if (typeof request !== "string") return null;
    if (!request.startsWith(APP_ASAR_PREFIX)) return null;
    const rel = request.slice(APP_ASAR_PREFIX.length);

    // 规则一：app.asar\application\X -> app\application.asar\X
    if (request.startsWith(APP_ASAR_APP_PREFIX)) {
        const inner = request.slice(APP_ASAR_APP_PREFIX.length);
        const candidate = path.join(qqAsarPath, inner);
        if (fs.existsSync(candidate)) return candidate;
    }
    // 规则二：app.asar\X -> app\X（原生模块与静态资源）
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

appendLog("路径钩子已安装 | resources=" + resourcesPath);

const qqEntry = path.join(qqAsarPath, "app_launcher", "index.js");

// 兜底：至少让 QQ 能启动。这个函数在 LiteLoader 加载失败时调用。
function loadQQEntry(reason) {
    appendLog("尝试直接加载 QQ 原启动器作为兜底 | 原因=" + reason);
    try {
        require(qqEntry);
        appendLog("兜底加载成功，QQ 可正常启动（LiteLoader 未生效）");
        return true;
    } catch (e) {
        appendLog("!!! 兜底也失败: " + (e && e.message));
        return false;
    }
}

const llRoot = resolveRoot();
if (!llRoot) {
    appendLog("!!! 找不到 LiteLoader 本体路径（path.txt 与环境变量均无效）");
    loadQQEntry("未找到本体路径");
    throw new Error("LiteLoader 本体路径未知，请重新运行安装脚本");
}

appendLog("LiteLoader 本体 = " + llRoot);

const llMain = path.join(llRoot, "src", "main.js");
if (!fs.existsSync(llMain)) {
    appendLog("!!! 本体缺失: " + llMain);
    loadQQEntry("本体文件不存在");
    throw new Error("LiteLoader 本体缺失：" + llMain);
}

// 禁用开关：便于排查问题时快速绕过加载器而不必卸载
if (process.env.LITELOADERQQNT_DISABLE === "1") {
    appendLog("检测到 LITELOADERQQNT_DISABLE=1，跳过 LiteLoader");
    loadQQEntry("环境变量禁用");
} else {
    try {
        require(llMain);
        appendLog("LiteLoader 已加载（其内部会接管 QQ 原启动器）");
    } catch (e) {
        if (e && e.stack) {
            appendLog("!!! STACK: " + String(e.stack).split("\n").slice(0, 12).join(" || "));
        }
        appendLog("!!! LiteLoader 加载失败: " + (e && e.message));
        loadQQEntry("LiteLoader 抛错");
    }
}

appendLog("路径修正次数 = " + rewriteCount);
appendLog("========== 入口执行完毕 ==========");
