mod asar;
mod ops;
mod qq;
mod state;

use std::path::{Path, PathBuf};

/// 定位项目根目录：向上找含 src/main.js 的祖先目录。
/// 不写死层级——开发期在 target/release 下、发行版与 src/ 同级，两种都能命中。
fn project_root() -> PathBuf {
    let exe = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("."));
    for ancestor in exe.ancestors() {
        if ancestor.join("src").join("main.js").is_file() {
            return ancestor.to_path_buf();
        }
    }
    std::env::var("LITELOADERQQNT_ROOT")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default())
}

fn skip_process_check() -> bool {
    std::env::var("LITELOADERQQNT_SKIP_PROCESS_CHECK").as_deref() == Ok("1")
}

/// 一次探测的完整结果，直接送给界面渲染。
#[derive(serde::Serialize)]
pub struct ProbeResult {
    /// 是否设置了 LITELOADERQQNT_QQ_ROOT（此时只查该目录）
    explicit_root: Option<String>,
    /// 已尝试过的候选根目录
    tried_roots: Vec<String>,
    /// 探测到的当前 QQ 安装
    current: Option<InstallView>,
    /// 所有版本目录（含旧版本）
    all_versions: Vec<InstallView>,
    /// QQ 进程是否在运行
    qq_running: bool,
    /// 项目根目录，界面用来核对本体位置
    project_root: String,
}

#[derive(serde::Serialize)]
pub struct InstallView {
    version: String,
    root: String,
    resources: String,
    /// resources/app.asar 是否存在
    shadow_exists: bool,
    /// 该影子包是否由本工具生成（决定能不能安全还原）
    shadow_ours: bool,
}

impl InstallView {
    fn new(item: qq::QqInstall, project_root: &Path) -> Self {
        let shadow_exists = item.resources.join("app.asar").is_file();
        let shadow_ours = shadow_exists && ops::owns(&item.resources, project_root);
        InstallView {
            version: item.version,
            root: item.root.display().to_string(),
            resources: item.resources.display().to_string(),
            shadow_exists,
            shadow_ours,
        }
    }
}

/// 只读探测：不写任何文件，不改任何状态。
#[tauri::command]
fn probe() -> ProbeResult {
    let root = project_root();
    let explicit_root = std::env::var("LITELOADERQQNT_QQ_ROOT")
        .ok()
        .filter(|s| !s.trim().is_empty());

    ProbeResult {
        explicit_root,
        tried_roots: qq::candidate_roots()
            .iter()
            .map(|p| p.display().to_string())
            .collect(),
        current: qq::detect().map(|q| InstallView::new(q, &root)),
        all_versions: qq::detect_all()
            .into_iter()
            .map(|q| InstallView::new(q, &root))
            .collect(),
        qq_running: qq::is_qq_running(),
        project_root: root.display().to_string(),
    }
}

/// 成功与失败用不同形状返回，界面据此区分渲染。
#[derive(serde::Serialize)]
#[serde(tag = "outcome", rename_all = "lowercase")]
enum ActionOutcome {
    Ok(ops::ActionResult),
    Failed(ops::Failure),
}

#[tauri::command]
fn install() -> ActionOutcome {
    match ops::install(&project_root(), skip_process_check()) {
        Ok(r) => ActionOutcome::Ok(r),
        Err(f) => ActionOutcome::Failed(f),
    }
}

#[tauri::command]
fn restore() -> ActionOutcome {
    match ops::restore(&project_root(), skip_process_check()) {
        Ok(r) => ActionOutcome::Ok(r),
        Err(f) => ActionOutcome::Failed(f),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![probe, install, restore])
        .run(tauri::generate_context!())
        .expect("桌面程序启动失败");
}
