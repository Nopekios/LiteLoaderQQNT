const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

/**
 * 自动探测 QQNT 的安装位置。
 * QQ 可能装在 Program Files / Program Files (x86) / 用户目录，版本号会随更新变化，
 * 所以一律从注册表和常见路径现场探测，不写死任何版本号、用户名或盘符。
 */

/**
 * Windows 控制台命令（reg / tasklist / chcp）输出的是 OEM 代码页编码。
 * 中文系统为 GBK(936)。用 latin1 解码会把「软件」变成「Èí¼þ」，
 * 导致后续 existsSync 判定失败、探测不到安装目录。
 */
function decodeOEM(buffer) {
    if (typeof buffer === "string") return buffer;
    try {
        return new TextDecoder("gbk").decode(buffer);
    } catch (e) {
        // 极少数环境不带 GBK 解码表，退回 latin1 保证不抛错
        return buffer.toString("latin1");
    }
}

function runOEM(file, args) {
    return decodeOEM(execFileSync(file, args, {
        encoding: "buffer",
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
    }));
}

function readRegistryInstallPath() {
    // QQ 从 9.9.x 起把安装信息写在这些位置，不同安装方式（在线/离线/商店版）落点不同
    const keys = [
        ["HKLM\\SOFTWARE\\WOW6432Node\\Tencent\\QQNT", "InstallDir"],
        ["HKLM\\SOFTWARE\\Tencent\\QQNT", "InstallDir"],
        ["HKCU\\SOFTWARE\\Tencent\\QQNT", "InstallDir"],
        ["HKLM\\SOFTWARE\\WOW6432Node\\Tencent\\QQ", "InstallDir"],
    ];
    for (const [key, name] of keys) {
        try {
            const out = runOEM("reg", ["query", key, "/v", name]);
            const m = out.match(new RegExp(name + "\\s+REG_SZ\\s+(.+)", "i"));
            if (m && m[1]) return m[1].trim().replace(/\\+$/, "");
        } catch (e) { /* 该键不存在，继续试下一个 */ }
    }
    return null;
}

function candidateRoots() {
    const roots = [];
    const env = process.env;

    // 用户显式指定的路径优先级最高，用于非标准安装位置或自动化测试
    if (env["LITELOADERQQNT_QQ_ROOT"]) roots.push(env["LITELOADERQQNT_QQ_ROOT"]);

    const fromReg = readRegistryInstallPath();
    if (fromReg) roots.push(fromReg);

    for (const base of [env["ProgramFiles"], env["ProgramFiles(x86)"], env["LOCALAPPDATA"]]) {
        if (base) roots.push(path.join(base, "Tencent", "QQNT"));
    }

    return [...new Set(roots.filter(Boolean))];
}

function readCurrentVersion(versionsDir) {
    const cfgPath = path.join(versionsDir, "config.json");
    if (!fs.existsSync(cfgPath)) return null;
    try {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
        const ver = cfg.curVersion || cfg.readyVersion || cfg.baseVersion;
        return ver && ver !== "0" ? ver : null;
    } catch (e) {
        // 配置损坏时退回目录扫描，不阻断
        return null;
    }
}

function listVersionDirs(versionsDir) {
    try {
        return fs.readdirSync(versionsDir, { withFileTypes: true })
            .filter((d) => d.isDirectory() && /^\d+\./.test(d.name))
            .map((d) => d.name);
    } catch (e) {
        return [];
    }
}

/** 某个版本目录下是否有可用的 QQ 应用 */
function versionResources(root, ver) {
    const resources = path.join(root, "versions", ver, "resources");
    if (!fs.existsSync(path.join(resources, "app", "package.json"))) return null;
    return resources;
}

function findResources(root) {
    const versionsDir = path.join(root, "versions");
    if (!fs.existsSync(versionsDir)) return null;

    const dirs = listVersionDirs(versionsDir);
    if (dirs.length === 0) return null;

    const current = readCurrentVersion(versionsDir);
    const ordered = current && dirs.includes(current)
        ? [current, ...dirs.filter((d) => d !== current)]
        : dirs;

    for (const ver of ordered) {
        const resources = versionResources(root, ver);
        if (resources) return { root, version: ver, resources };
    }
    return null;
}

/**
 * 返回 { root, version, resources }，找不到返回 null。
 *
 * 若设置了 LITELOADERQQNT_QQ_ROOT，则只在该目录下找，找不到直接返回 null，
 * 绝不回落到注册表或常见安装路径。否则用户想操作 A 目录，脚本却可能改写 B 目录。
 */
function detect() {
    const explicit = process.env.LITELOADERQQNT_QQ_ROOT;
    if (explicit) {
        try {
            if (!fs.existsSync(explicit)) return null;
            return findResources(explicit);
        } catch (e) {
            return null;
        }
    }

    for (const root of candidateRoots()) {
        try {
            if (!fs.existsSync(root)) continue;
            const found = findResources(root);
            if (found) return found;
        } catch (e) { /* 权限不足等，试下一个 */ }
    }
    return null;
}

/**
 * 列出所有装了 QQ 的版本目录（含旧版本）。
 * 用于还原场景：QQ 升级后会新建版本目录，影子 asar 可能残留在旧目录里，
 * 只按 curVersion 找会漏掉，导致「以为卸干净了其实还装着」。
 */
function detectAll() {
    const explicit = process.env.LITELOADERQQNT_QQ_ROOT;
    const roots = explicit ? [explicit] : candidateRoots();
    const found = [];
    for (const root of roots) {
        try {
            if (!fs.existsSync(root)) continue;
            for (const ver of listVersionDirs(path.join(root, "versions"))) {
                const resources = versionResources(root, ver);
                if (resources) found.push({ root, version: ver, resources });
            }
        } catch (e) { /* 忽略无权限的根目录 */ }
    }
    return found;
}

/** 探测失败时抛出带中文说明的错误 */
function detectOrThrow() {
    const found = detect();
    if (found) return found;

    const explicit = process.env.LITELOADERQQNT_QQ_ROOT;
    if (explicit) {
        const err = new Error(
            "在指定目录下没有找到 QQ：" + explicit + "\n" +
            "该目录下应存在 versions\\<版本号>\\resources\\app\\package.json。"
        );
        err.code = "QQ_NOT_FOUND";
        throw err;
    }

    const tried = candidateRoots().join("\n  ");
    const err = new Error(
        "没有找到 QQ 的安装目录。\n" +
        "已尝试以下位置：\n  " + (tried || "(无可用路径)") + "\n" +
        "如果 QQ 装在别处，请设置环境变量 LITELOADERQQNT_QQ_ROOT 指向 QQ 安装根目录后重试。"
    );
    err.code = "QQ_NOT_FOUND";
    throw err;
}

/** QQ 是否正在运行。用于判断目标文件是否被占用。 */
function isQQRunning() {
    const names = ["QQ.exe", "QQNT.exe", "QQScLauncher.exe"];
    for (const name of names) {
        try {
            const out = runOEM("tasklist", ["/FI", `IMAGENAME eq ${name}`, "/NH"]);
            if (out.toLowerCase().includes(name.toLowerCase())) return true;
        } catch (e) { /* tasklist 不可用时无法判断，交由后续文件占用探测兜底 */ }
    }
    return false;
}

/**
 * 直接探测目标文件是否被占用：能独占打开就说明没被锁。
 * 比 tasklist 更可靠——QQ 改进程名、或有其他程序占用时也能发现。
 */
function isFileLocked(file) {
    if (!fs.existsSync(file)) return false;
    try {
        const fd = fs.openSync(file, "r+");
        fs.closeSync(fd);
        return false;
    } catch (e) {
        return e.code === "EBUSY" || e.code === "EPERM" || e.code === "EACCES";
    }
}

module.exports = {
    detect,
    detectOrThrow,
    detectAll,
    candidateRoots,
    isQQRunning,
    isFileLocked,
    decodeOEM,
};

// 直接运行时作为诊断工具：打印探测到的位置
if (require.main === module) {
    console.log("=== QQ 安装位置探测 ===");
    console.log("候选根目录：");
    candidateRoots().forEach((r) => console.log("  " + r));

    const all = detectAll();
    if (all.length === 0) {
        console.log("\n未找到任何 QQ 安装。");
        process.exitCode = 1;
    } else {
        console.log("\n找到 " + all.length + " 个版本目录：");
        for (const item of all) {
            const asar = path.join(item.resources, "app.asar");
            const hasShadow = fs.existsSync(asar);
            console.log("  版本 " + item.version + (hasShadow ? "  [已装 LiteLoader]" : ""));
            console.log("    resources: " + item.resources);
        }
    }

    console.log("\nQQ 进程运行中：" + (isQQRunning() ? "是" : "否"));
}
