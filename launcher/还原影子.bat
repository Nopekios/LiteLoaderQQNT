@echo off
chcp 65001 >nul
setlocal

set "NODE_EXE=C:\Users\toxic\bin\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"

"%NODE_EXE%" "%~dp0shadow-restore.js"

echo.
pause >nul
endlocal
