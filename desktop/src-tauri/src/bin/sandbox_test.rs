// 沙箱端到端测试工具。仅在显式指定伪造 QQ 目录时使用。
#[path = "../asar.rs"]
mod asar;
#[path = "../ops.rs"]
mod ops;
#[path = "../qq.rs"]
mod qq;
#[path = "../state.rs"]
mod state;

use std::path::Path;

fn print_result(label: &str, r: &ops::ActionResult) {
    println!("[{label}] {}", r.title);
    println!("  {}", r.detail);
    for s in &r.steps {
        let icon = match s.status {
            ops::StepStatus::Ok => "OK  ",
            ops::StepStatus::Running => "..  ",
            ops::StepStatus::Failed => "FAIL",
            ops::StepStatus::Skipped => "SKIP",
            ops::StepStatus::Pending => "--  ",
        };
        let detail = s.detail.as_deref().unwrap_or("");
        println!("  {icon} {}", s.title);
        if !detail.is_empty() {
            println!("       {detail}");
        }
    }
    println!();
}

fn print_failure(label: &str, f: &ops::Failure) {
    println!("[{label}] 失败");
    println!("  发生了什么：{}", f.what);
    println!("  数据安全：  {}", f.safe);
    println!("  下一步：    {}", f.next);
    println!();
}

fn main() {
    let project = std::env::args()
        .nth(1)
        .expect("用法: sandbox_test <fake_project_root> <install|restore|status>");
    let action = std::env::args()
        .nth(2)
        .expect("action: install|restore|status");
    let project = Path::new(&project);

    // 安全闸门：状态文件会被写在 project_root/logs 下。
    // 若误把真实项目根传进来，会覆盖真实的 install-state.json，
    // 导致真实的还原功能失效（已在本轮开发中实际踩到）。
    // 因此只允许在含 LITELOADERQQNT_QQ_ROOT 的沙箱场景使用本工具。
    if std::env::var("LITELOADERQQNT_QQ_ROOT").is_err() {
        eprintln!("拒绝执行：必须设置 LITELOADERQQNT_QQ_ROOT 才允许运行沙箱测试工具。");
        eprintln!("本工具会写入 project_root/logs/install-state.json，");
        eprintln!("指向真实项目时会破坏真实安装记录。");
        std::process::exit(2);
    }
    if project.join("src").join("main.js").is_file() && project.join("launcher").is_dir() {
        eprintln!(
            "拒绝执行：{} 看起来是真实项目根，沙箱测试请使用独立的临时目录。",
            project.display()
        );
        std::process::exit(2);
    }

    match action.as_str() {
        "install" => match ops::install(project, true) {
            Ok(r) => print_result("install", &r),
            Err(f) => {
                print_failure("install", &f);
                std::process::exit(1);
            }
        },
        "restore" => match ops::restore(project, true) {
            Ok(r) => print_result("restore", &r),
            Err(f) => {
                print_failure("restore", &f);
                std::process::exit(1);
            }
        },
        "status" => {
            let found = qq::detect();
            match found {
                Some(q) => {
                    let target = q.resources.join("app.asar");
                    println!("QQ 版本: {}", q.version);
                    println!("resources: {}", q.resources.display());
                    println!("app.asar 存在: {}", target.exists());
                    if target.exists() {
                        println!("是影子包: {}", asar::is_ours(&target));
                    }
                    println!("归属判定: {}", ops::owns(&q.resources, project));
                }
                None => println!("未探测到 QQ"),
            }
            match state::read(project) {
                Some(s) => println!(
                    "安装记录: {} @ {}",
                    s.qq_version, s.installed_at
                ),
                None => println!("安装记录: 无"),
            }
        }
        other => panic!("未知动作: {other}"),
    }
}
