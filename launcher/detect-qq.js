const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

/**
 * 自动探测 QQNT 的 resources 目录。
 * QQ 可能装在 Program Files / Program Files (x86) / 用户目录，且版本号会随更新变化，
 * 所以一律从注册表和常见路径现场探测，不写死任何版本号或用户名。
 */

function readRegistryInstallPath() {
    const keys = [
        ["HKLM\\SOFTWARE\\WOW6432Node\\Tencent\\QQNT", "InstallDir"],
        ["HKLM\\SOFTWARE\\Tencent\\QQNT", "InstallDir"],
        ["HKCU\\SOFTWARE\\Tencent\\QQNT", "InstallDir"],
    ];
    for (const [key, name] of keys) {
        try {
            const out = execFileSync("reg", ["query", key, "/v", name], {
                encoding: "latin1", windowsHide: true, stdio: ["ignore", "pipe", "ignore"],
            });
            const m = out.match(new RegExp(name + "\\s+REG_SZ\\s+(.+)", "i"));
            if (m && m[1]) return m[1].trim().replace(/\\+$/, "");
        } catch (e) { /* 该键不存在，继续试下一个 */ }
    }
    return null;
}

function candidateRoots() {
    const roots = [];
    const fromReg = readRegistryInstallPath();
    if (fromReg) roots.push(fromReg);

    const env = process.env;
    for (const base of [env["ProgramFiles"], env["ProgramFiles(x86)"], env["LOCALAPPDATA"]]) {
        if (base) roots.push(path.join(base, "Tencent", "QQNT"));
    }
    return [...new Set(roots)];
}

function findResources(root) {
    const versionsDir = path.join(root, "versions");
    if (!fs.existsSync(versionsDir)) return null;

    let current = null;
    const cfgPath = path.join(versionsDir, "config.json");
    if (fs.existsSync(cfgPath)) {
        try {
            const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
            current = cfg.curVersion || cfg.baseVersion || null;
        } catch (e) { /* 配置损坏时退回目录扫描 */ }
    }

    const dirs = fs.readdirSync(versionsDir, { withFileTypes: true })
        .filter(d => d.isDirectory() && /^\d+\./.test(d.name))
        .map(d => d.name);

    const ordered = current && dirs.includes(current)
        ? [current, ...dirs.filter(d => d !== current)]
        : dirs;

    for (const ver of ordered) {
        const resources = path.join(versionsDir, ver, "resources");
        const appPkg = path.join(resources, "app", "package.json");
        if (fs.existsSync(appPkg)) return { root, version: ver, resources };
    }
    return null;
}

/** 返回 { root, version, resources }，找不到返回 null */
function detect() {
    for (const root of candidateRoots()) {
        try {
            if (!fs.existsSync(root)) continue;
            const found = findResources(root);
            if (found) return found;
        } catch (e) { /* 权限不足等，试下一个 */ }
    }
    return null;
}

/** 探测失败时抛出带中文说明的错误 */
function detectOrThrow() {
    const found = detect();
    if (found) return found;

    const tried = candidateRoots().join("\n  ");
    const err = new Error(
        "没有找到 QQ 的安装目录。\n" +
        "已尝试以下位置：\n  " + (tried || "(无可用路径)") + "\n" +
        "请确认已安装 Windows 版 QQNT，或手动指定路径。"
    );
    err.code = "QQ_NOT_FOUND";
    throw err;
}

module.exports = { detect, detectOrThrow, candidateRoots };

// 直接运行时作为诊断工具：打印探测到的位置
if (require.main === module) {
    const found = detect();
    if (found) {
        console.log("已找到 QQ：");
        console.log("  安装根目录：" + found.root);
        console.log("  版本号：" + found.version);
        console.log("  resources：" + found.resources);
    } else {
        console.log("未找到 QQ 安装目录。");
        console.log("已尝试以下位置：");
        candidateRoots().forEach(r => console.log("  " + r));
        process.exitCode = 1;
    }
}
