// Release 构建不弹控制台窗口；debug 保留控制台便于排错。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    liteloader_desktop_lib::run()
}
