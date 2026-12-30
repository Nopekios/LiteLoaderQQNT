const fs = require("fs");
const path = require("path");
const asar = require("@electron/asar");
const detect = require("./detect-qq.js");

const PROJECT_ROOT = path.dirname(__dirname);
const STATE_FILE = path.join(PROJECT_ROOT, "logs", "install-state.json");
const SHADOW_MARKER = "liteloader-shadow";

// Electron fuse 以 sentinel 字符串内嵌在可执行文件里，
// 后接 1 字节版本、1 字节长度、然后用 '0'/'1' 字符表示的开关位。
const FUSE_SENTINEL = "dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX";
// 顺序必须与 Electron 源码中的 fuse 枚举一致，否则会把开关含义读错位。
// Electron 40 实测 wire 长度为 8，对应下列 8 项。
const FUSE_NAMES = [
    "RunAsNode",
    "EnableCookieEncryption",
    "EnableNodeOptionsEnvironmentVariable",
    "EnableNodeCliInspectArguments",
    "EnableEmbeddedAsarIntegrityValidation",
    "OnlyLoadAppFromAsar",
    "LoadBrowserProcessSpecificV8Snapshot",
    "GrantFileProtocolExtraPrivileges",
];

// 影子 ASAR 方案成立的前提：这两项必须为关闭状态
const REQUIRED_OFF = ["EnableEmbeddedAsarIntegrityValidation", "OnlyLoadAppFromAsar"];

function readFuses(file) {
    if (!fs.existsSync(file)) return null;
    let buf;
    try {
        buf = fs.readFileSync(file);
    } catch (e) {
        return null;
    }
    const idx = buf.indexOf(FUSE_SENTINEL);
    if (idx < 0) return null;
    const length = buf[idx + FUSE_SENTINEL.length + 1];
    if (!length || length > 32) return null;
    const wire = buf.slice(idx + FUSE_SENTINEL.length + 2, idx + FUSE_SENTINEL.length + 2 + length).toString("latin1");
    if (!/^[01]+$/.test(wire)) return null;
    const result = {};
    FUSE_NAMES.forEach((name, i) => {
        if (i < wire.length) result[name] = wire[i] === "1";
    });
    return { wire, fuses: result };
}

function readState() {
    try {
        if (!fs.existsSync(STATE_FILE)) return null;
        return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    } catch (e) {
        return null;
    }
}

function checkSignedFiles(resources) {
    const manifest = path.join(resources, "app", "application.json");
    const expected = ["application.asar", "wrapper.node", "major.node", "package.json"];
    if (!fs.existsSync(manifest)) {
        return { ok: false, reason: "找不到 application.json，无法判断签名校验范围" };
    }
    let keys;
    try {
        keys = Object.keys(JSON.parse(fs.readFileSync(manifest, "utf8")));
    } catch (e) {
        return { ok: false, reason: "application.json 无法解析" };
    }
    const missing = expected.filter((k) => !keys.includes(k));
    if (missing.length > 0) {
        return {
            ok: false,
            reason: "签名文件清单与预期不符，缺少：" + missing.join(" / ") + "（实际：" + keys.join(" / ") + "）",
        };
    }
    return { ok: true, keys };
}

function section(title) {
    console.log("\n=== " + title + " ===");
}

function main() {
    let problems = 0;
    let warnings = 0;
    const fail = (msg, hint) => {
        problems++;
        console.log("[不通过] " + msg);
        if (hint) console.log("         -> " + hint);
    };
    const warn = (msg, hint) => {
        warnings++;
        console.log("[注意]   " + msg);
        if (hint) console.log("         -> " + hint);
    };
    const ok = (msg) => console.log("[通过]   " + msg);

    console.log("LiteLoaderQQNT 自检");
    console.log("项目目录：" + PROJECT_ROOT);

    section("1. QQ 安装位置");
    const found = detect.detect();
    if (!found) {
        fail("没有找到 QQ 安装目录", "确认已安装 Windows 版 QQNT，或设置 LITELOADERQQNT_QQ_ROOT");
        summarize(problems, warnings);
        return;
    }
    ok("QQ 版本 " + found.version);
    console.log("         resources: " + found.resources);

    section("2. 签名校验（决定影子方案是否可用）");
    const sig = checkSignedFiles(found.resources);
    if (!sig.ok) fail(sig.reason, "QQ 结构可能已变更，影子方案需要重新评估");
    else ok("签名文件清单符合预期：" + sig.keys.join(" / "));

    section("3. Electron fuse 状态");
    const versionDir = path.join(found.root, "versions", found.version);
    let fuseChecked = false;
    for (const file of [path.join(versionDir, "QQNT.dll"), path.join(found.root, "QQ.exe")]) {
        const info = readFuses(file);
        if (!info) continue;
        fuseChecked = true;
        console.log("         来源：" + path.basename(file) + "  wire=" + info.wire);
        for (const name of REQUIRED_OFF) {
            if (info.fuses[name] === true) {
                fail(name + " 为开启状态，影子 ASAR 方案不可用",
                    "该 fuse 开启时 Electron 会校验或限制应用加载顺序，本项目装载方式会失效");
            } else if (info.fuses[name] === false) {
                ok(name + " = 关闭（符合要求）");
            } else {
                warn(name + " 状态未知（fuse 列表长度不足）");
            }
        }
        break;
    }
    if (!fuseChecked) {
        warn("未能从二进制中读出 fuse 状态", "可能是 QQ 版本变更了内嵌格式，需人工确认");
    }

    section("4. 当前安装状态");
    const state = readState();
    const targetAsar = path.join(found.resources, "app.asar");
    const asarExists = fs.existsSync(targetAsar);
    if (state && state.asarPath && path.resolve(state.asarPath) === path.resolve(targetAsar)) {
        ok("状态文件记录已安装（" + state.installedAt + "）");
    } else if (state && state.asarPath && path.resolve(state.asarPath) !== path.resolve(targetAsar)) {
        warn("安装记录指向另一个版本目录：" + state.asarPath,
            "QQ 可能升级过，影子包残留在旧目录，建议运行还原脚本清理后重新安装");
    }
    if (asarExists) {
        let byMarker = false;
        try {
            const pkg = asar.extractFile(targetAsar, "package.json").toString("utf8");
            byMarker = pkg.includes(SHADOW_MARKER);
        } catch (e) {
            fail("app.asar 无法读取，可能已损坏", "运行还原脚本清理，然后重新安装");
        }
        if (byMarker) {
            ok("影子包完整且为本工具生成：" + targetAsar);
            // 影子包内记录的是安装时的项目路径。项目目录被改名或移动后，
            // 加载器会静默失效（QQ 仍能启动，但所有插件消失），必须显式提示。
            try {
                const recorded = asar.extractFile(targetAsar, "path.txt").toString("utf8").trim();
                const current = path.resolve(PROJECT_ROOT);
                if (recorded && path.resolve(recorded) !== current) {
                    fail("影子包记录的本体路径与当前项目位置不一致",
                        "记录值：" + recorded + "\n" +
                        "         当前值：" + current + "\n" +
                        "         项目目录被移动或改名了。重新运行安装脚本即可修正，否则加载器不会生效");
                } else if (recorded) {
                    ok("本体路径记录与当前项目位置一致");
                }
            } catch (e) {
                warn("影子包内缺少 path.txt，无法核对本体路径",
                    "重新运行安装脚本可修正");
            }
        } else if (!problems) {
            warn("app.asar 存在但不是本工具生成的", "可能是其他加载器，请勿混用");
        }
    } else {
        console.log("[信息]   当前未安装（" + targetAsar + " 不存在）");
    }

    section("5. 依赖与本体");
    const llMain = path.join(PROJECT_ROOT, "src", "main.js");
    if (fs.existsSync(llMain)) ok("LiteLoader 本体存在");
    else fail("缺少 src/main.js", "项目目录不完整，重新解压发行包");
    if (fs.existsSync(path.join(PROJECT_ROOT, "launcher", "node_modules", "@electron", "asar"))) {
        ok("asar 依赖已就绪");
    } else {
        fail("缺少 @electron/asar 依赖", "从源码 Clone 时需在 launcher 目录执行 npm install；Release 版应已内置");
    }

    section("6. 插件与数据目录");
    const pluginsDir = path.join(PROJECT_ROOT, "plugins");
    if (!fs.existsSync(pluginsDir)) {
        warn("plugins 目录不存在", "首次启动 QQ 时会自动创建；空目录会掩盖插件扫描类 bug");
    } else {
        const dirs = fs.readdirSync(pluginsDir, { withFileTypes: true }).filter((d) => d.isDirectory());
        if (dirs.length === 0) {
            warn("plugins 目录为空", "无法据此判断插件系统是否正常，建议先装一个插件再验证");
        } else {
            ok("已安装 " + dirs.length + " 个插件");
            for (const d of dirs) {
                const mf = path.join(pluginsDir, d.name, "manifest.json");
                if (!fs.existsSync(mf)) {
                    warn("插件 " + d.name + " 缺少 manifest.json，将被加载器跳过");
                    continue;
                }
                try {
                    const m = JSON.parse(fs.readFileSync(mf, "utf8"));
                    if (!Array.isArray(m.platform)) {
                        warn("插件 " + d.name + " 的 platform 字段不是数组，可能被跳过");
                    }
                } catch (e) {
                    warn("插件 " + d.name + " 的 manifest.json 不是合法 JSON，将被跳过");
                }
            }
        }
    }

    section("7. QQ 进程");
    console.log("[信息]   QQ 运行中：" + (detect.isQQRunning() ? "是（安装/还原前需完全退出）" : "否"));

    summarize(problems, warnings);
}

function summarize(problems, warnings) {
    section("结论");
    if (problems > 0) {
        console.log("发现 " + problems + " 个问题" + (warnings ? "、" + warnings + " 个提醒" : "") + "，需要处理。");
        console.log("把上面整段输出发给维护者可以快速定位。");
        process.exitCode = 1;
    } else if (warnings > 0) {
        console.log("基本可用，有 " + warnings + " 个提醒（不影响使用）。");
    } else {
        console.log("全部检查通过。");
    }
}

main();
