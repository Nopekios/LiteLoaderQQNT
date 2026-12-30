// 诊断入口：与 launcher/detect-qq.js 直接运行时的输出对齐，便于交叉验证。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[path = "../qq.rs"]
mod qq;

fn main() {
    println!("=== QQ 安装位置探测（Rust 版）===");

    if let Ok(root) = std::env::var("LITELOADERQQNT_QQ_ROOT") {
        if !root.trim().is_empty() {
            println!("已指定 LITELOADERQQNT_QQ_ROOT = {root}（只查该目录）");
        }
    }

    println!("候选根目录：");
    for root in qq::candidate_roots() {
        let mark = if root.exists() { "" } else { "  (不存在)" };
        println!("  {}{}", root.display(), mark);
    }

    let all = qq::detect_all();
    if all.is_empty() {
        println!("\n未找到任何 QQ 安装。");
        std::process::exit(1);
    }

    println!("\n找到 {} 个版本目录：", all.len());
    for item in &all {
        let shadow = item.resources.join("app.asar");
        let tag = if shadow.is_file() {
            "  [已装 LiteLoader]"
        } else {
            ""
        };
        println!("  版本 {}{}", item.version, tag);
        println!("    resources: {}", item.resources.display());
    }

    match qq::detect() {
        Some(current) => println!("\n当前使用：{}", current.version),
        None => println!("\n当前使用：未探测到"),
    }

    println!("\nQQ 进程运行中：{}", if qq::is_qq_running() { "是" } else { "否" });
}
