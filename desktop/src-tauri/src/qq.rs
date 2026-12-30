use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

/// 一处 QQ 安装版本。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QqInstall {
    /// QQ 安装根目录，含 versions/ 子目录
    pub root: PathBuf,
    /// 版本目录名，形如 9.9.38-55812
    pub version: String,
    /// versions/<版本>/resources
    pub resources: PathBuf,
}

fn env(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|s| !s.trim().is_empty())
}

/// 注册表里记录的安装目录。
///
/// QQ 9.9.x 起把安装信息写在这些位置，不同安装方式（在线/离线/商店版）落点不同。
/// 直接读注册表而不是解析 reg.exe 的输出，避免 OEM 代码页（中文系统为 GBK）
/// 导致的乱码——旧版 Node 脚本正是踩了这个坑。
#[cfg(windows)]
fn registry_install_dirs() -> Vec<PathBuf> {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY};
    use winreg::RegKey;

    // (根键, 路径)；32 位视图对应 Node 脚本里的 WOW6432Node
    let lookups: [(isize, &str, bool); 4] = [
        (0, r"SOFTWARE\Tencent\QQNT", true),
        (1, r"SOFTWARE\Tencent\QQNT", false),
        (0, r"SOFTWARE\Tencent\QQ", true),
        (1, r"SOFTWARE\Tencent\QQ", false),
    ];

    let mut out = Vec::new();
    for (hive, sub, wow64) in lookups {
        let root = match hive {
            0 => RegKey::predef(HKEY_CURRENT_USER),
            _ => RegKey::predef(HKEY_LOCAL_MACHINE),
        };
        let mut flags = KEY_READ;
        if wow64 {
            flags |= KEY_WOW64_32KEY;
        }
        let Ok(key) = root.open_subkey_with_flags(sub, flags) else {
            continue;
        };
        let Ok(value) = key.get_value::<String, _>("InstallDir") else {
            continue;
        };
        let trimmed = value.trim().trim_end_matches('\\');
        if !trimmed.is_empty() {
            out.push(PathBuf::from(trimmed));
        }
    }
    out
}

#[cfg(not(windows))]
fn registry_install_dirs() -> Vec<PathBuf> {
    Vec::new()
}

/// 所有候选安装根目录，按优先级排列并去重。
///
/// 用户显式指定的 LITELOADERQQNT_QQ_ROOT 优先级最高；一旦设置，
/// [`detect`] 只在该目录下找，绝不回落到注册表或常见路径。
pub fn candidate_roots() -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();

    if let Some(explicit) = env("LITELOADERQQNT_QQ_ROOT") {
        roots.push(PathBuf::from(explicit));
    }
    roots.extend(registry_install_dirs());

    for var in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
        if let Some(base) = env(var) {
            roots.push(Path::new(&base).join("Tencent").join("QQNT"));
        }
    }

    let mut seen = HashSet::new();
    roots.retain(|p| seen.insert(p.to_string_lossy().to_lowercase()));
    roots
}

fn read_current_version(versions_dir: &Path) -> Option<String> {
    let cfg = versions_dir.join("config.json");
    let text = fs::read_to_string(cfg).ok()?;
    let json: serde_json::Value = serde_json::from_str(&text).ok()?;
    for key in ["curVersion", "readyVersion", "baseVersion"] {
        if let Some(v) = json.get(key).and_then(|v| v.as_str()) {
            if !v.is_empty() && v != "0" {
                return Some(v.to_string());
            }
        }
    }
    None
}

fn list_version_dirs(versions_dir: &Path) -> Vec<String> {
    let Ok(entries) = fs::read_dir(versions_dir) else {
        return Vec::new();
    };
    let mut dirs: Vec<String> = entries
        .flatten()
        .filter(|e| e.path().is_dir())
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|name| {
            // 版本目录形如 9.9.38-55812：数字开头且含点
            name.starts_with(|c: char| c.is_ascii_digit()) && name.contains('.')
        })
        .collect();
    dirs.sort();
    dirs
}

/// 版本目录下是否有可用的 QQ 应用（以 app/package.json 存在为判据）。
fn version_resources(root: &Path, version: &str) -> Option<PathBuf> {
    let resources = root.join("versions").join(version).join("resources");
    if resources.join("app").join("package.json").is_file() {
        Some(resources)
    } else {
        None
    }
}

fn find_resources(root: &Path) -> Option<QqInstall> {
    let versions_dir = root.join("versions");
    if !versions_dir.is_dir() {
        return None;
    }
    let dirs = list_version_dirs(&versions_dir);
    if dirs.is_empty() {
        return None;
    }

    // 优先当前版本，其余按名字排序兜底
    let mut ordered: Vec<String> = Vec::with_capacity(dirs.len());
    if let Some(current) = read_current_version(&versions_dir) {
        if dirs.contains(&current) {
            ordered.push(current);
        }
    }
    let rest: Vec<String> = dirs
        .into_iter()
        .filter(|d| !ordered.contains(d))
        .collect();
    ordered.extend(rest);

    ordered.into_iter().find_map(|version| {
        version_resources(root, &version).map(|resources| QqInstall {
            root: root.to_path_buf(),
            version,
            resources,
        })
    })
}

/// 探测当前应操作的 QQ 安装。找不到返回 None。
pub fn detect() -> Option<QqInstall> {
    if let Some(explicit) = env("LITELOADERQQNT_QQ_ROOT") {
        let root = PathBuf::from(explicit);
        if !root.exists() {
            return None;
        }
        return find_resources(&root);
    }

    candidate_roots().into_iter().find_map(|root| {
        if !root.exists() {
            return None;
        }
        find_resources(&root)
    })
}

/// 所有装了 QQ 的版本目录（含旧版本）。
///
/// 还原场景需要它：QQ 升级后会新建版本目录，影子包可能残留在旧目录里，
/// 只按 curVersion 找会漏掉，导致"以为卸干净了其实还装着"。
pub fn detect_all() -> Vec<QqInstall> {
    let roots = match env("LITELOADERQQNT_QQ_ROOT") {
        Some(explicit) => vec![PathBuf::from(explicit)],
        None => candidate_roots(),
    };

    let mut found = Vec::new();
    for root in roots {
        if !root.is_dir() {
            continue;
        }
        let versions_dir = root.join("versions");
        for version in list_version_dirs(&versions_dir) {
            if let Some(resources) = version_resources(&root, &version) {
                found.push(QqInstall {
                    root: root.clone(),
                    version,
                    resources,
                });
            }
        }
    }
    found
}

/// QQ 是否正在运行。
///
/// 用 Toolhelp32 快照直接枚举进程名，不解析 tasklist 输出——
/// 后者在中文系统下是 GBK，按 UTF-8 解码会碎成乱码导致漏判。
#[cfg(windows)]
pub fn is_qq_running() -> bool {
    use std::mem::{size_of, zeroed};
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
    };

    const TARGETS: [&str; 3] = ["qq.exe", "qqnt.exe", "qqsclauncher.exe"];

    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return false;
        }

        let mut entry: PROCESSENTRY32W = zeroed();
        entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;

        let mut running = false;
        if Process32FirstW(snapshot, &mut entry) != 0 {
            loop {
                let raw = &entry.szExeFile;
                let len = raw.iter().position(|&c| c == 0).unwrap_or(raw.len());
                let name = String::from_utf16_lossy(&raw[..len]).to_lowercase();
                if TARGETS.contains(&name.as_str()) {
                    running = true;
                    break;
                }
                if Process32NextW(snapshot, &mut entry) == 0 {
                    break;
                }
            }
        }

        CloseHandle(snapshot);
        running
    }
}

#[cfg(not(windows))]
pub fn is_qq_running() -> bool {
    false
}

/// 目标文件是否被占用：能独占读写打开就说明没被锁。
/// 比查进程更可靠——QQ 改进程名、或有别的程序占用时也能发现。
pub fn is_file_locked(path: &Path) -> bool {
    if !path.exists() {
        return false;
    }
    match fs::OpenOptions::new().read(true).write(true).open(path) {
        Ok(_) => false,
        Err(e) => matches!(
            e.kind(),
            std::io::ErrorKind::PermissionDenied | std::io::ErrorKind::Other
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_dir_filter_accepts_real_names() {
        // 真实版本目录名必须通过
        for name in ["9.9.38-55812", "9.9.39-56063"] {
            assert!(
                name.starts_with(|c: char| c.is_ascii_digit()) && name.contains('.'),
                "{name} 应被识别为版本目录"
            );
        }
        // 非版本目录不能被误判
        for name in ["config.json", "node_modules", ".tmp"] {
            assert!(
                !(name.starts_with(|c: char| c.is_ascii_digit()) && name.contains('.')),
                "{name} 不应被识别为版本目录"
            );
        }
    }

    #[test]
    fn version_resources_requires_app_package_json() {
        let base = std::env::temp_dir().join("ll-rs-test-version-resources");
        let _ = fs::remove_dir_all(&base);
        let resources = base.join("versions").join("9.9.38-55812").join("resources");
        fs::create_dir_all(resources.join("app")).unwrap();
        fs::write(resources.join("app").join("package.json"), "{}").unwrap();

        assert!(version_resources(&base, "9.9.38-55812").is_some());
        assert!(version_resources(&base, "9.9.99-00000").is_none());

        // 只有 resources 目录但缺 app/package.json，不能算可用
        let partial = base.join("versions").join("9.9.37-54395").join("resources");
        fs::create_dir_all(&partial).unwrap();
        assert!(version_resources(&base, "9.9.37-54395").is_none());

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn is_file_locked_false_for_missing_file() {
        assert!(!is_file_locked(Path::new(
            r"C:\this\path\should\not\exist\app.asar"
        )));
    }
}
