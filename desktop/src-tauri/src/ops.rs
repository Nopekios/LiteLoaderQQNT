//! 安装与还原。
//!
//! 所有判定逻辑对齐 launcher/install.js 与 launcher/restore.js，
//! 包括那些踩出来的坑：原子替换、归属三重判定、严格限定还原范围、
//! 绝不遍历所有候选根目录做写操作。

use crate::asar;
use crate::qq::{self, QqInstall};
use crate::state::{self, InstallState};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

/// 安装 / 还原过程中的一步，用于界面展示进度。
#[derive(Debug, Clone, Serialize)]
pub struct Step {
    pub title: String,
    pub status: StepStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum StepStatus {
    Pending,
    Running,
    Ok,
    Failed,
    Skipped,
}

impl Step {
    pub fn new(title: &str) -> Self {
        Step {
            title: title.into(),
            status: StepStatus::Pending,
            detail: None,
        }
    }
}

/// 面向用户的失败结果：中文三要素。
#[derive(Debug, Clone, Serialize)]
pub struct Failure {
    /// 发生了什么
    pub what: String,
    /// 数据安不安全
    pub safe: String,
    /// 下一步怎么办
    pub next: String,
    /// 失败时已完成的步骤快照
    pub steps: Vec<Step>,
}

impl Failure {
    fn new(what: impl Into<String>, safe: impl Into<String>, next: impl Into<String>) -> Self {
        Failure {
            what: what.into(),
            safe: safe.into(),
            next: next.into(),
            steps: Vec::new(),
        }
    }

    fn with_steps(mut self, steps: Vec<Step>) -> Self {
        self.steps = steps;
        self
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct ActionResult {
    pub ok: bool,
    pub title: String,
    pub detail: String,
    pub steps: Vec<Step>,
}

fn mark(steps: &mut [Step], index: usize, status: StepStatus, detail: Option<String>) {
    if let Some(step) = steps.get_mut(index) {
        step.status = status;
        step.detail = detail;
    }
}

fn fail_at(mut steps: Vec<Step>, index: usize, f: Failure) -> Failure {
    mark(&mut steps, index, StepStatus::Failed, Some(f.what.clone()));
    f.with_steps(steps)
}

/// 目标 app.asar 是否由本工具生成。
///
/// 三道依据任一成立即认领：
///   1. 状态文件记录的路径与目标一致（包被写坏也认得出）
///   2. 包内 package.json 带标记
///   3. 都不成立则不是我们的
pub fn owns(resources: &Path, project_root: &Path) -> bool {
    let target = resources.join("app.asar");
    let recorded = state::read(project_root)
        .map(|s| same_path(Path::new(&s.asar_path), &target))
        .unwrap_or(false);
    if recorded {
        return true;
    }
    asar::is_ours(&target)
}

fn same_path(a: &Path, b: &Path) -> bool {
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(x), Ok(y)) => x == y,
        _ => a
            .to_string_lossy()
            .eq_ignore_ascii_case(&b.to_string_lossy()),
    }
}

/// 清理 QQ 升级后遗留在旧版本目录里的影子包。
///
/// 只删能确认是本工具生成的，绝不碰别人的 app.asar。
/// 任何异常都只记入 detail，不影响本次安装。
fn cleanup_stale(current: &QqInstall, project_root: &Path) -> Vec<String> {
    let mut removed = Vec::new();
    for item in qq::detect_all() {
        if same_path(&item.resources, &current.resources) {
            continue;
        }
        let stale = item.resources.join("app.asar");
        if !stale.exists() {
            continue;
        }
        if !asar::is_ours(&stale) {
            continue;
        }
        if fs::remove_file(&stale).is_ok() && !stale.exists() {
            removed.push(item.version.clone());
        }
    }
    let _ = project_root;
    removed
}

/// 执行安装。`skip_process_check` 仅供沙箱测试与显式授权场景使用。
pub fn install(project_root: &Path, skip_process_check: bool) -> Result<ActionResult, Failure> {
    let mut steps = vec![
        Step::new("检查 QQ 是否已完全退出"),
        Step::new("探测 QQ 安装位置与版本"),
        Step::new("确认影子包归属"),
        Step::new("生成影子包"),
        Step::new("写入 QQ 目录"),
        Step::new("校验写入结果"),
        Step::new("清理旧版本残留"),
        Step::new("记录安装状态"),
    ];

    // 1. 进程检查
    mark(&mut steps, 0, StepStatus::Running, None);
    if !skip_process_check {
        let target_guess = qq::detect().map(|q| q.resources.join("app.asar"));
        let locked = target_guess
            .as_deref()
            .map(qq::is_file_locked)
            .unwrap_or(false);
        if qq::is_qq_running() || locked {
            return Err(fail_at(
                steps,
                0,
                Failure::new(
                    "检测到 QQ 正在运行，或安装目标文件正被占用。",
                    "你的 QQ 完全没被改动，数据安全。",
                    "请先完全退出 QQ（托盘图标右键 → 退出，不是关闭窗口），然后重试。",
                ),
            ));
        }
    }
    mark(&mut steps, 0, StepStatus::Ok, Some("QQ 未运行".into()));

    // 2. 探测
    mark(&mut steps, 1, StepStatus::Running, None);
    let Some(found) = qq::detect() else {
        return Err(fail_at(
            steps,
            1,
            Failure::new(
                "没有找到 QQ 的安装目录。",
                "你的 QQ 完全没被改动，数据安全。",
                "确认已安装 Windows 版 QQNT；如果装在别处，请设置环境变量 LITELOADERQQNT_QQ_ROOT。",
            ),
        ));
    };
    let target = found.resources.join("app.asar");
    mark(
        &mut steps,
        1,
        StepStatus::Ok,
        Some(format!("{} · {}", found.version, found.resources.display())),
    );

    // 3. 归属
    mark(&mut steps, 2, StepStatus::Running, None);
    if target.exists() {
        if !owns(&found.resources, project_root) {
            return Err(fail_at(
                steps,
                2,
                Failure::new(
                    format!(
                        "目标位置已存在 app.asar，且不是本工具生成的：{}",
                        target.display()
                    ),
                    "QQ 完全没被改动，数据安全。",
                    "请先确认该文件的来源（可能是其他加载器装的），确认后再处理。",
                ),
            ));
        }
        mark(&mut steps, 2, StepStatus::Ok, Some("已有本工具的影子包，将替换".into()));
    } else {
        mark(&mut steps, 2, StepStatus::Ok, Some("目标位置干净".into()));
    }

    // 本体完整性
    let ll_main = project_root.join("src").join("main.js");
    if !ll_main.is_file() {
        return Err(fail_at(
            steps,
            3,
            Failure::new(
                format!("找不到 LiteLoader 本体：{}", ll_main.display()),
                "QQ 完全没被改动，数据安全。",
                "确认程序所在目录完整（src/ 目录不能缺）。",
            ),
        ));
    }

    // 4. 生成
    mark(&mut steps, 3, StepStatus::Running, None);
    let blob = match asar::compose_checked(project_root) {
        Ok(b) => b,
        Err(e) => {
            return Err(fail_at(
                steps,
                3,
                Failure::new(
                    format!("生成影子包失败：{e}"),
                    "QQ 完全没被改动，数据安全。",
                    "这属于程序自身问题，请把这条信息发给维护者。",
                ),
            ))
        }
    };
    let size = blob.len();
    mark(&mut steps, 3, StepStatus::Ok, Some(format!("{size} 字节，入口校验通过")));

    // 5. 写入
    mark(&mut steps, 4, StepStatus::Running, None);
    if let Err(e) = asar::atomic_write(&target, &blob) {
        let next = if e.contains("拒绝访问") || e.contains("Permission") || e.contains("权限") {
            "目标目录没有写入权限。请以管理员身份运行本程序。".to_string()
        } else {
            "请确认 QQ 已完全退出后重试。".to_string()
        };
        let safe = if target.exists() {
            "目标文件可能仍是旧内容，QQ 应能正常启动。"
        } else {
            "QQ 完全没被改动，数据安全。"
        };
        return Err(fail_at(steps, 4, Failure::new(e, safe, next)));
    }
    mark(&mut steps, 4, StepStatus::Ok, Some(target.display().to_string()));

    // 6. 校验
    mark(&mut steps, 5, StepStatus::Running, None);
    let final_size = fs::metadata(&target).map(|m| m.len()).unwrap_or(0);
    if final_size != size as u64 {
        return Err(fail_at(
            steps,
            5,
            Failure::new(
                format!("写入后大小不一致（{final_size} / {size}）。"),
                "目标文件可能已损坏。",
                "立即使用还原功能；若还原失败，请手动删除该 app.asar。",
            ),
        ));
    }
    mark(&mut steps, 5, StepStatus::Ok, Some("大小一致".into()));

    // 7. 清理旧版本
    mark(&mut steps, 6, StepStatus::Running, None);
    let removed = cleanup_stale(&found, project_root);
    if removed.is_empty() {
        mark(&mut steps, 6, StepStatus::Ok, Some("无残留".into()));
    } else {
        mark(
            &mut steps,
            6,
            StepStatus::Ok,
            Some(format!("已清理旧版本：{}", removed.join("、"))),
        );
    }

    // 8. 记录状态
    mark(&mut steps, 7, StepStatus::Running, None);
    let previous = state::read(project_root)
        .filter(|s| same_path(Path::new(&s.asar_path), &target))
        .and_then(|s| s.previous.or(Some(s.installed_at)));
    let new_state = InstallState {
        installed_at: state::now_iso8601(),
        asar_path: target.display().to_string(),
        resources: found.resources.display().to_string(),
        qq_version: found.version.clone(),
        project_root: project_root.display().to_string(),
        previous,
    };
    match state::write(project_root, &new_state) {
        Ok(()) => mark(&mut steps, 7, StepStatus::Ok, Some("已记录".into())),
        Err(e) => {
            // 状态文件写失败不影响本次安装有效性，只降级为提醒
            mark(&mut steps, 7, StepStatus::Skipped, Some(e));
        }
    }

    Ok(ActionResult {
        ok: true,
        title: "安装完成".into(),
        detail: format!("已写入 {}，现在可以启动 QQ 了。", found.version),
        steps,
    })
}

/// 执行还原。
///
/// 还原范围严格受限：只处理状态文件记录过的路径；没有记录时只处理
/// 当前探测到的那一个版本目录。绝不遍历所有候选根目录做删除。
pub fn restore(project_root: &Path, skip_process_check: bool) -> Result<ActionResult, Failure> {
    let mut steps = vec![
        Step::new("检查 QQ 是否已完全退出"),
        Step::new("定位需要清理的影子包"),
        Step::new("确认归属"),
        Step::new("备份待删除文件"),
        Step::new("删除影子包"),
        Step::new("复核删除结果"),
        Step::new("清除安装记录"),
    ];

    mark(&mut steps, 0, StepStatus::Running, None);
    if !skip_process_check && qq::is_qq_running() {
        return Err(fail_at(
            steps,
            0,
            Failure::new(
                "QQ 正在运行，文件被占用，现在删除会失败。",
                "QQ 没有被这次操作改动。",
                "请完全退出 QQ（托盘图标右键 → 退出），然后重试。",
            ),
        ));
    }
    mark(&mut steps, 0, StepStatus::Ok, Some("QQ 未运行".into()));

    // 定位
    mark(&mut steps, 1, StepStatus::Running, None);
    let recorded = state::read(project_root);
    let mut targets: Vec<(PathBuf, String)> = Vec::new();

    if let Some(s) = &recorded {
        let p = PathBuf::from(&s.asar_path);
        if p.exists() {
            targets.push((p, s.qq_version.clone()));
        }
    }
    if targets.is_empty() {
        // 没有记录时才回落到"当前这一个版本目录"，不是全部候选
        if let Some(cur) = qq::detect() {
            let p = cur.resources.join("app.asar");
            if p.exists() {
                targets.push((p, cur.version));
            }
        }
    }

    if targets.is_empty() {
        mark(&mut steps, 1, StepStatus::Ok, Some("没有需要清理的文件".into()));
        let _ = state::clear(project_root);
        mark(&mut steps, 2, StepStatus::Skipped, None);
        mark(&mut steps, 3, StepStatus::Skipped, None);
        mark(&mut steps, 4, StepStatus::Skipped, None);
        mark(&mut steps, 5, StepStatus::Skipped, None);
        mark(&mut steps, 6, StepStatus::Ok, Some("记录已清除".into()));
        return Ok(ActionResult {
            ok: true,
            title: "已经是干净状态".into(),
            detail: "没有找到需要删除的影子包。".into(),
            steps,
        });
    }
    mark(
        &mut steps,
        1,
        StepStatus::Ok,
        Some(format!("待处理 {} 个文件", targets.len())),
    );

    // 归属：先全部判定再动手，避免删一半发现有个不是自己的
    mark(&mut steps, 2, StepStatus::Running, None);
    let mut plan = Vec::new();
    let mut strangers = Vec::new();
    for (path, version) in targets {
        let resources = path.parent().map(Path::to_path_buf);
        let ours = resources
            .as_deref()
            .map(|r| owns(r, project_root))
            .unwrap_or(false);
        if ours {
            plan.push((path, version));
        } else {
            strangers.push(path);
        }
    }

    if plan.is_empty() {
        let _ = state::clear(project_root);
        return Err(fail_at(
            steps,
            2,
            Failure::new(
                format!(
                    "找到的 app.asar 都不是本工具生成的，为安全起见不删除：{}",
                    strangers
                        .iter()
                        .map(|p| p.display().to_string())
                        .collect::<Vec<_>>()
                        .join("、")
                ),
                "文件仍在原处，QQ 没有被这次操作改动。",
                "请手动确认这些文件的来源。",
            ),
        ));
    }
    mark(&mut steps, 2, StepStatus::Ok, Some(format!("{} 个可安全删除", plan.len())));

    // 备份
    mark(&mut steps, 3, StepStatus::Running, None);
    let backup_dir = project_root
        .join("backup")
        .join(format!("{}-shadow-removed", compact_timestamp()));
    let mut backed_up = 0;
    for (path, _) in &plan {
        if fs::create_dir_all(&backup_dir).is_err() {
            break;
        }
        let dest = backup_dir.join("app.asar.removed");
        if fs::copy(path, &dest).is_ok() {
            backed_up += 1;
        }
    }
    if backed_up > 0 {
        mark(
            &mut steps,
            3,
            StepStatus::Ok,
            Some(format!("已备份到 {}", backup_dir.display())),
        );
    } else {
        mark(&mut steps, 3, StepStatus::Skipped, Some("备份失败，不影响删除".into()));
    }

    // 删除
    mark(&mut steps, 4, StepStatus::Running, None);
    let mut deleted = Vec::new();
    for (path, version) in &plan {
        match fs::remove_file(path) {
            Ok(()) => deleted.push(version.clone()),
            Err(e) => {
                let next = if e.kind() == std::io::ErrorKind::PermissionDenied {
                    "在任务管理器确认没有 QQ.exe 后，以管理员身份重试。"
                } else {
                    "请手动删除该文件。"
                };
                return Err(fail_at(
                    steps,
                    4,
                    Failure::new(
                        format!("删除失败：{}", path.display()),
                        "文件仍在原处，QQ 没有被这次操作改动。",
                        next,
                    ),
                ));
            }
        }
    }
    mark(&mut steps, 4, StepStatus::Ok, Some(format!("已删除 {}", deleted.join("、"))));

    // 复核
    mark(&mut steps, 5, StepStatus::Running, None);
    let leftover: Vec<_> = plan.iter().filter(|(p, _)| p.exists()).collect();
    if !leftover.is_empty() {
        return Err(fail_at(
            steps,
            5,
            Failure::new(
                "删除后复查发现文件仍然存在。",
                "文件仍在原处。",
                "请手动删除该 app.asar。",
            ),
        ));
    }
    mark(&mut steps, 5, StepStatus::Ok, Some("已确认删除".into()));

    // 清除记录
    mark(&mut steps, 6, StepStatus::Running, None);
    match state::clear(project_root) {
        Ok(()) => mark(&mut steps, 6, StepStatus::Ok, Some("记录已清除".into())),
        Err(e) => mark(&mut steps, 6, StepStatus::Skipped, Some(e)),
    }

    Ok(ActionResult {
        ok: true,
        title: "还原完成".into(),
        detail: format!(
            "已清理 {} 个影子包，QQ 恢复到安装前的状态。{}",
            deleted.len(),
            if strangers.is_empty() {
                String::new()
            } else {
                format!(
                    "另有 {} 个非本工具生成的文件未删除。",
                    strangers.len()
                )
            }
        ),
        steps,
    })
}

/// 备份目录名用的紧凑时间戳，不引第三方时间库。
fn compact_timestamp() -> String {
    let iso = state::now_iso8601();
    iso.chars()
        .filter(|c| c.is_ascii_digit())
        .take(14)
        .collect::<String>()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compact_timestamp_has_14_digits() {
        let ts = compact_timestamp();
        assert_eq!(ts.len(), 14, "时间戳应为 YYYYMMDDHHMMSS，实际 {ts}");
        assert!(ts.chars().all(|c| c.is_ascii_digit()));
    }

    #[test]
    fn ownership_false_when_nothing_matches() {
        let dir = std::env::temp_dir().join("ll-test-own");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("app.asar"), b"someone else package").unwrap();

        assert!(!owns(&dir, &dir), "无标记无记录时不应认领");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn ownership_true_when_state_records_path() {
        let dir = std::env::temp_dir().join("ll-test-own2");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let asar_path = dir.join("app.asar");
        fs::write(&asar_path, b"broken content").unwrap();

        state::write(
            &dir,
            &InstallState {
                installed_at: state::now_iso8601(),
                asar_path: asar_path.display().to_string(),
                resources: dir.display().to_string(),
                qq_version: "test".into(),
                project_root: dir.display().to_string(),
                previous: None,
            },
        )
        .unwrap();

        // 包内容读不出来，但有状态文件记录 —— 必须照样认领，
        // 否则会形成"既不能用也卸不掉"的死锁（禁令-050）
        assert!(owns(&dir, &dir), "状态文件记录过就必须认领");

        let _ = fs::remove_dir_all(&dir);
    }
}
