@echo off
rem LiteLoaderQQNT launcher wrapper.
rem User-facing messages are printed by the Node script (Chinese).
rem Keep this file pure ASCII with CRLF line endings: cmd.exe splits lines
rem by byte before the code page takes effect, so non-ASCII content or LF
rem endings will break execution.
setlocal

set "NODE_EXE="

rem 1) Prefer node already on PATH
for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%i"

rem 2) Fall back to common install locations
if not defined NODE_EXE (
    for %%P in (
        "%ProgramFiles%\nodejs\node.exe"
        "%ProgramFiles(x86)%\nodejs\node.exe"
        "%LOCALAPPDATA%\Programs\nodejs\node.exe"
        "%USERPROFILE%\scoop\apps\nodejs\current\node.exe"
    ) do (
        if not defined NODE_EXE if exist "%%~P" set "NODE_EXE=%%~P"
    )
)

if not defined NODE_EXE (
    echo.
    echo Node.js not found.
    echo Install Node.js LTS from https://nodejs.org then run this file again.
    echo.
    pause
    exit /b 1
)

"%NODE_EXE%" "%~dp0install-theme.js"
set "EXITCODE=%ERRORLEVEL%"

echo.
pause
exit /b %EXITCODE%
