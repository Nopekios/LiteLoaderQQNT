mod qq;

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
}

#[derive(serde::Serialize)]
pub struct InstallView {
    version: String,
    root: String,
    resources: String,
    /// resources/app.asar 是否存在
    shadow_exists: bool,
}

impl From<qq::QqInstall> for InstallView {
    fn from(item: qq::QqInstall) -> Self {
        let shadow_exists = item.resources.join("app.asar").is_file();
        InstallView {
            version: item.version,
            root: item.root.display().to_string(),
            resources: item.resources.display().to_string(),
            shadow_exists,
        }
    }
}

/// 只读探测：不写任何文件，不改任何状态。
#[tauri::command]
fn probe() -> ProbeResult {
    let explicit_root = std::env::var("LITELOADERQQNT_QQ_ROOT")
        .ok()
        .filter(|s| !s.trim().is_empty());

    ProbeResult {
        explicit_root,
        tried_roots: qq::candidate_roots()
            .iter()
            .map(|p| p.display().to_string())
            .collect(),
        current: qq::detect().map(InstallView::from),
        all_versions: qq::detect_all().into_iter().map(InstallView::from).collect(),
        qq_running: qq::is_qq_running(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![probe])
        .run(tauri::generate_context!())
        .expect("桌面程序启动失败");
}
