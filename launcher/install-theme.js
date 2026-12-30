const fs = require("fs");
const path = require("path");
const os = require("os");
const https = require("https");

const PROJECT_ROOT = path.dirname(__dirname);
const LOG_DIR = path.join(PROJECT_ROOT, "logs");
const LOG_FILE = path.join(LOG_DIR, "app.log");

// 下载缓存放系统临时目录，不要放 backup/。
// backup/ 是用户的还原资产目录，塞入下载缓存会让"备份"含义失真，
// 也会在失败后留下无法辨认的残留文件。
const WORK = path.join(os.tmpdir(), "liteloader-theme-cache");

const REPO = "LilycleHeart/qqnt-liuli-theme";
const BRANCH = "liteloader";
const SLUG = "liuli-dsh-theme";
const TARGET = path.join(PROJECT_ROOT, "plugins", SLUG);

const RAW_BASE = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/`;
const TREE_API = `https://api.github.com/repos/${REPO}/git/trees/${BRANCH}?recursive=1`;
const TIMEOUT_MS = 30000;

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
    console.error("出错了：" + what);
    console.error("数据安全：" + safe);
    console.error("下一步：" + next);
    console.error("========================================\n");
    process.exit(1);
}

/** 带超时与重定向跟随的 GET，返回 Buffer */
function httpGet(url, depth = 0) {
    return new Promise((resolve, reject) => {
        if (depth > 5) return reject(new Error("重定向次数过多"));
        const req = https.get(url, {
            headers: {
                "User-Agent": "LiteLoaderQQNT-fork-installer",
                "Accept": "application/vnd.github+json",
            },
        }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                res.resume();
                return resolve(httpGet(res.headers.location, depth + 1));
            }
            if (res.statusCode === 403) {
                res.resume();
                return reject(new Error("GitHub 拒绝访问（可能是请求过于频繁），请稍后重试"));
            }
            if (res.statusCode !== 200) {
                res.resume();
                return reject(new Error("HTTP " + res.statusCode));
            }
            const chunks = [];
            let received = 0;
            res.on("data", (c) => {
                received += c.length;
                if (received > 50 * 1024 * 1024) {
                    req.destroy(new Error("响应体积异常，已中止"));
                }
                chunks.push(c);
            });
            res.on("end", () => resolve(Buffer.concat(chunks)));
            res.on("error", reject);
        });
        req.setTimeout(TIMEOUT_MS, () => req.destroy(new Error("请求超时（" + TIMEOUT_MS / 1000 + " 秒）")));
        req.on("error", reject);
    });
}

function download(url, dest) {
    return httpGet(url).then((buf) => {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, buf);
        return buf.length;
    });
}

async function fetchTree() {
    log("INFO", "装主题", "从 GitHub 获取文件清单");
    const raw = await httpGet(TREE_API);
    const json = JSON.parse(raw.toString("utf8"));
    if (!Array.isArray(json.tree)) throw new Error("GitHub 返回的文件清单格式异常");
    return json.tree.filter((t) => t.type === "blob");
}

/** 防止仓库里的路径穿越到缓存目录之外 */
function safeJoin(base, rel) {
    const resolved = path.resolve(base, rel);
    const baseResolved = path.resolve(base);
    if (resolved !== baseResolved && !resolved.startsWith(baseResolved + path.sep)) {
        throw new Error("文件清单中包含非法路径：" + rel);
    }
    return resolved;
}

async function main() {
    log("INFO", "装主题", "开始安装琉璃主题（" + REPO + " @ " + BRANCH + "）");

    if (fs.existsSync(TARGET)) {
        log("WARN", "装主题", "目标目录已存在，将先备份再替换");
    }

    let blobs;
    try {
        blobs = await fetchTree();
    } catch (e) {
        fatal("获取主题文件清单失败：" + e.message,
            "没有改动任何东西，QQ 与现有插件均未受影响。",
            "检查网络连接后重新运行。若持续失败，可手动从 " + REPO + " 下载后放入 plugins/" + SLUG + "。");
    }

    // 跳过截图与 git 元数据，减少下载量
    const wanted = blobs.filter((b) =>
        !b.path.startsWith("assets/screenshots/") && b.path !== ".gitignore"
    );
    if (wanted.length === 0) {
        fatal("文件清单为空。", "没有改动任何东西。", "上游分支可能已变更，请联系维护者。");
    }
    log("INFO", "装主题", "需下载 " + wanted.length + " 个文件");

    fs.rmSync(WORK, { recursive: true, force: true });
    fs.mkdirSync(WORK, { recursive: true });

    let done = 0;
    for (const b of wanted) {
        const dest = safeJoin(WORK, b.path);
        try {
            const got = await download(RAW_BASE + b.path, dest);
            if (got === 0) {
                fatal("下载 " + b.path + " 得到空文件。", "主题未安装，QQ 未受影响。", "检查网络后重试。");
            }
        } catch (e) {
            fatal("下载 " + b.path + " 失败：" + e.message,
                "主题未安装，QQ 与现有插件均未受影响。",
                "检查网络后重试。");
        }
        done++;
        if (done % 10 === 0) log("INFO", "装主题", "已下载 " + done + "/" + wanted.length);
    }
    log("INFO", "装主题", "下载完成：" + done + " 个文件");

    // 校验 manifest
    const manifestPath = path.join(WORK, "manifest.json");
    if (!fs.existsSync(manifestPath)) {
        fatal("主题包缺少 manifest.json。", "主题未安装。", "上游结构异常，请联系维护者。");
    }
    let mf;
    try {
        mf = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    } catch (e) {
        fatal("manifest.json 不是合法 JSON。", "主题未安装。", "上游结构异常，请联系维护者。");
    }
    log("INFO", "装主题", "manifest 校验：slug=" + mf.slug + " version=" + mf.version + " type=" + mf.type);

    for (const key of ["main", "preload", "renderer"]) {
        const p = mf.injects && mf.injects[key];
        if (!p) {
            fatal("manifest 缺少 injects." + key + "。", "主题未安装。", "上游 manifest 结构异常。");
        }
        const f = safeJoin(WORK, p.replace(/^\.\//, ""));
        if (!fs.existsSync(f)) {
            fatal("manifest 指向的 " + key + " 文件不存在：" + p, "主题未安装。", "下载不完整，重试一次。");
        }
    }

    // 先完整复制到插件目录下的临时名，全部就绪后再改名，
    // 避免中途失败留下半个插件被加载器读到。
    const stagingDir = path.join(PROJECT_ROOT, "plugins", "." + SLUG + ".installing");
    fs.rmSync(stagingDir, { recursive: true, force: true });
    fs.mkdirSync(stagingDir, { recursive: true });

    try {
        for (const b of wanted) {
            const src = safeJoin(WORK, b.path);
            const dest = safeJoin(stagingDir, b.path);
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.copyFileSync(src, dest);
        }

        // 逐个核对是否复制完整
        for (const b of wanted) {
            const dest = safeJoin(stagingDir, b.path);
            if (!fs.existsSync(dest) || fs.statSync(dest).size === 0) {
                fatal("复制后校验失败：" + b.path, "正在清理临时文件，现有插件未受影响。", "重试一次。");
            }
        }
    } catch (e) {
        fs.rmSync(stagingDir, { recursive: true, force: true });
        fatal("写入插件目录失败：" + e.message,
            "临时文件已清理，现有插件未受影响。",
            "确认 plugins 目录可写后重试。");
    }

    // 备份旧版本
    if (fs.existsSync(TARGET)) {
        const ts = new Date().toLocaleString("sv-SE").replace(/[-: ]/g, "").slice(0, 15);
        const bak = path.join(PROJECT_ROOT, "backup", "theme-" + ts);
        try {
            fs.cpSync(TARGET, bak, { recursive: true });
            log("INFO", "装主题", "旧版本已备份到 backup/theme-" + ts + "/");
        } catch (e) {
            fs.rmSync(stagingDir, { recursive: true, force: true });
            fatal("备份旧主题失败：" + e.message, "旧主题未改动。", "确认 backup 目录可写后重试。");
        }
        fs.rmSync(TARGET, { recursive: true, force: true });
    }

    fs.renameSync(stagingDir, TARGET);
    try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) {}

    log("INFO", "装主题", "安装完成：" + wanted.length + " 个文件 -> plugins/" + SLUG);
    console.log("\n========================================");
    console.log("琉璃主题已安装到 plugins\\" + SLUG);
    console.log("");
    console.log("请完全退出 QQ 后重新启动（插件只在启动时加载）");
    console.log("然后在 设置 → LiteLoaderQQNT → 扩展 里应能看到「琉璃」");
    console.log("========================================\n");
}

main().catch((e) => {
    fatal("未预期的错误：" + (e && e.message),
        "主题可能未完整安装，请检查 plugins 目录。",
        "把这条信息发给维护者：logs/app.log 最后 20 行。");
});
