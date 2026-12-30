@echo off
chcp 65001 >nul
setlocal

rem 优先用 node 命令；找不到则尝试常见安装位置
set "NODE_EXE="
where node >nul 2>nul && set "NODE_EXE=node"
if not defined NODE_EXE (
    for %%P in (
        "%ProgramFiles%\nodejs\node.exe"
        "%ProgramFiles(x86)%\nodejs\node.exe"
        "%LOCALAPPDATA%\Programs\nodejs\node.exe"
    ) do (
        if exist "%%~P" if not defined NODE_EXE set "NODE_EXE=%%~P"
    )
)

if not defined NODE_EXE (
    echo.
    echo 没有找到 Node.js。
    echo 请先安装 Node.js（https://nodejs.org），然后重新运行本脚本。
    echo.
    pause
    exit /b 1
)

"%NODE_EXE%" "%~dp0install-theme.js"

echo.
pause >nul
endlocal
