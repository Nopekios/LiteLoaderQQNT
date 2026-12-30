//! 安装记录。格式与 launcher/install.js 完全一致，两套工具可互相接管。

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

/// 与 logs/install-state.json 的既有结构对齐，字段名不可改。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstallState {
    #[serde(rename = "installedAt")]
    pub installed_at: String,
    #[serde(rename = "asarPath")]
    pub asar_path: String,
    pub resources: String,
    #[serde(rename = "qqVersion")]
    pub qq_version: String,
    #[serde(rename = "projectRoot")]
    pub project_root: String,
    #[serde(default)]
    pub previous: Option<String>,
}

pub fn state_file(project_root: &Path) -> PathBuf {
    project_root.join("logs").join("install-state.json")
}

pub fn read(project_root: &Path) -> Option<InstallState> {
    let text = fs::read_to_string(state_file(project_root)).ok()?;
    serde_json::from_str(&text).ok()
}

/// 原子写入：临时文件 + rename，避免留下半个状态文件。
pub fn write(project_root: &Path, state: &InstallState) -> Result<(), String> {
    let target = state_file(project_root);
    let dir = target
        .parent()
        .ok_or_else(|| "状态文件路径无效".to_string())?;
    fs::create_dir_all(dir).map_err(|e| format!("创建日志目录失败：{e}"))?;

    let tmp = dir.join(format!(".install-state.json.tmp-{}", std::process::id()));
    let text = serde_json::to_string_pretty(state).map_err(|e| format!("序列化状态失败：{e}"))?;
    fs::write(&tmp, text).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("写入状态文件失败：{e}")
    })?;
    fs::rename(&tmp, &target).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("替换状态文件失败：{e}")
    })
}

pub fn clear(project_root: &Path) -> Result<(), String> {
    let target = state_file(project_root);
    if target.exists() {
        fs::remove_file(&target).map_err(|e| format!("删除状态文件失败：{e}"))?;
    }
    Ok(())
}

/// 当前 UTC 时间，格式与旧脚本写入的 ISO8601 一致。
pub fn now_iso8601() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    iso8601_from_unix(secs)
}

/// 不引入时间库，手工换算到 UTC 的 YYYY-MM-DDTHH:MM:SS.sssZ。
fn iso8601_from_unix(secs: u64) -> String {
    let days = secs / 86_400;
    let rem = secs % 86_400;
    let (h, mi, s) = (rem / 3600, (rem % 3600) / 60, rem % 60);

    // 从 1970-01-01 起算的民用日期换算
    let z = days as i64 + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };

    format!("{y:04}-{m:02}-{d:02}T{h:02}:{mi:02}:{s:02}.000Z")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn iso8601_matches_known_timestamps() {
        assert_eq!(iso8601_from_unix(0), "1970-01-01T00:00:00.000Z");
        // 下列期望值由 Node 的 Date 反算核对，避免手算错误
        assert_eq!(iso8601_from_unix(1_798_628_906), "2026-12-30T11:08:26.000Z");
        assert_eq!(iso8601_from_unix(1_798_682_400), "2026-12-31T02:00:00.000Z");
        assert_eq!(iso8601_from_unix(1_709_210_096), "2024-02-29T12:34:56.000Z");
        assert_eq!(iso8601_from_unix(1_767_225_600), "2026-01-01T00:00:00.000Z");
    }

    #[test]
    fn state_roundtrip_preserves_field_names() {
        let dir = std::env::temp_dir().join("ll-test-state");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let s = InstallState {
            installed_at: "2026-12-30T11:08:26.000Z".into(),
            asar_path: r"C:\QQ\app.asar".into(),
            resources: r"C:\QQ".into(),
            qq_version: "9.9.38-55812".into(),
            project_root: r"D:\proj".into(),
            previous: None,
        };
        write(&dir, &s).unwrap();

        // 必须是旧脚本能读懂的字段名
        let raw = fs::read_to_string(state_file(&dir)).unwrap();
        for key in ["installedAt", "asarPath", "resources", "qqVersion", "projectRoot"] {
            assert!(raw.contains(key), "缺少字段 {key}");
        }

        let back = read(&dir).unwrap();
        assert_eq!(back.qq_version, "9.9.38-55812");
        assert_eq!(back.asar_path, r"C:\QQ\app.asar");

        clear(&dir).unwrap();
        assert!(read(&dir).is_none());
        assert!(!state_file(&dir).exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn read_tolerates_corrupt_json() {
        let dir = std::env::temp_dir().join("ll-test-state-bad");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("logs")).unwrap();
        fs::write(state_file(&dir), b"{ not json").unwrap();
        assert!(read(&dir).is_none(), "损坏的状态文件应被当作不存在");
        let _ = fs::remove_dir_all(&dir);
    }
}
