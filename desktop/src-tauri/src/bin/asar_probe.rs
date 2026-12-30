// 诊断工具：把影子包生成到临时目录，供人工检查内容。
// 用法: asar_probe [本体目录] [输出文件]
// 本体目录缺省为当前工作目录，不写死任何本机路径。
#[path = "../asar.rs"]
mod asar;
use std::path::Path;

fn main() {
    let root = std::env::args()
        .nth(1)
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::env::current_dir().expect("无法获取当前目录"));

    let out = std::env::args()
        .nth(2)
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join("shadow-probe.asar"));

    let blob = asar::compose_checked(&root).expect("生成失败");
    std::fs::write(&out, &blob).expect("写入失败");
    println!("ROOT={}", root.display());
    println!("OUT={}", out.display());
    println!("SIZE={}", blob.len());
}
