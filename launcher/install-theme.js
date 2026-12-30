const fs = require("fs");
const path = require("path");
const https = require("https");

const PROJECT_ROOT = path.dirname(__dirname);
const LOG_DIR = path.join(PROJECT_ROOT, "logs");
const LOG_FILE = path.join(LOG_DIR, "app.log");
const WORK = path.join(PROJECT_ROOT, "backup", "_theme_dl");
const TARGET = path.join(PROJECT_ROOT, "plugins", "liuli-dsh-theme");

const REPO = "LilycleHeart/qqnt-liuli-theme";
const BRANCH = "liteloader";
const RAW = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/`;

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
    log("ERROR", "装主题", what);
    console.error("\n========================================");
    console.error(`出错了：${what}`);
    console.error(`数据安全：${safe}`);
    console.error(`下一步：${next}`);
    console.error("========================================\n");
    process.exit(1);
}

function fetchTo(url, dest) {
    return new Promise((resolve, reject) => {
        const go = (u, depth) => {
            if (depth > 5) return reject(new Error("重定向过多"));
            https.get(u, { headers: { "User-Agent": "node" } }, (res) => {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    res.resume();
                    return go(res.headers.location, depth + 1);
                }
                if (res.statusCode !== 200) {
                    res.resume();
                    return reject(new Error(`HTTP ${res.statusCode}`));
                }
                fs.mkdirSync(path.dirname(dest), { recursive: true });
                const out = fs.createWriteStream(dest);
                res.pipe(out);
                out.on("finish", () => out.close(() => resolve()));
                out.on("error", reject);
            }).on("error", reject);
        };
        go(url, 0);
    });
}

async function main() {
    log("INFO", "装主题", "开始下载琉璃主题（liteloader 分支）");

    const treeFile = path.join(WORK, "tree.json");
    if (!fs.existsSync(treeFile)) {
        fatal("缺少文件清单。", "没有改动任何东西。", "先获取 tree.json 再重试。");
    }
    const tree = JSON.parse(fs.readFileSync(treeFile, "utf8"));
    const blobs = tree.tree.filter(t => t.type === "blob");

    // 不装截图，省空间也无必要
    const wanted = blobs.filter(b => !b.path.startsWith("assets/screenshots/") && b.path !== ".gitignore");
    log("INFO", "装主题", `需下载 ${wanted.length} 个文件（跳过截图）`);

    let ok = 0;
    for (const b of wanted) {
        const dest = path.join(WORK, b.path);
        if (fs.existsSync(dest) && fs.statSync(dest).size === b.size) { ok++; continue; }
        try {
            await fetchTo(RAW + b.path, dest);
            const got = fs.statSync(dest).size;
            if (got !== b.size) {
                fatal(`${b.path} 下载后大小不符：预期 ${b.size}，实际 ${got}`,
                    "QQ 未受影响，主题未安装。", "网络可能不稳定，重试一次。");
            }
            ok++;
        } catch (e) {
            fatal(`下载 ${b.path} 失败：${e.message}`, "QQ 未受影响，主题未安装。", "检查网络后重试。");
        }
    }
    log("INFO", "装主题", `全部下载完成：${ok}/${wanted.length}`);

    // 校验 manifest 关键字段
    const mf = JSON.parse(fs.readFileSync(path.join(WORK, "manifest.json"), "utf8"));
    log("INFO", "装主题", `manifest: slug=${mf.slug} version=${mf.version} type=${mf.type}`);
    for (const key of ["main", "preload", "renderer"]) {
        const p = mf.injects && mf.injects[key];
        if (!p) fatal(`manifest 缺少 injects.${key}`, "主题未安装。", "manifest 结构异常，请联系 AI。");
        const f = path.join(WORK, p.replace(/^\.\//, ""));
        if (!fs.existsSync(f)) fatal(`manifest 指向的 ${key} 文件不存在：${p}`, "主题未安装。", "文件不完整，重试。");
    }

    // 安装到 plugins
    if (fs.existsSync(TARGET)) {
        log("WARN", "装主题", "目标目录已存在，先备份再替换");
        const ts = new Date().toLocaleString("sv-SE").replace(/[-: ]/g, "").replace("T", "-").slice(0, 15);
        const bak = path.join(PROJECT_ROOT, "backup", `theme-${ts}`);
        fs.cpSync(TARGET, bak, { recursive: true });
        log("INFO", "装主题", `旧版本已备份到 backup/theme-${ts}/`);
        fs.rmSync(TARGET, { recursive: true, force: true });
    }

    fs.mkdirSync(TARGET, { recursive: true });
    for (const b of wanted) {
        const src = path.join(WORK, b.path);
        const dest = path.join(TARGET, b.path);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
    }

    // 装完逐文件核对
    let checked = 0;
    for (const b of wanted) {
        const dest = path.join(TARGET, b.path);
        if (!fs.existsSync(dest) || fs.statSync(dest).size !== b.size) {
            fatal(`${b.path} 安装后校验失败`, "主题目录已写入但内容不完整，建议删除重装。", "把这条发给 AI。");
        }
        checked++;
    }

    log("INFO", "装主题", `安装完成并逐文件校验通过：${checked} 个文件`);
    console.log("\n========================================");
    console.log("琉璃主题已安装到 plugins\\liuli-dsh-theme");
    console.log("");
    console.log("请完全退出 QQ 后重新启动（插件只在启动时加载）");
    console.log("然后在 设置 → LiteLoaderQQNT → 主题 里应能看到「琉璃」");
    console.log("========================================\n");
}

main().catch(e => fatal(`未预期错误：${e.message}`, "主题可能未完整安装。", "把这条发给 AI。"));
