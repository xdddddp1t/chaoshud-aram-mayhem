@echo off
cd /d "%~dp0"
if exist "src-tauri\target\release\mayhem-overlay.exe" (
    start "" "src-tauri\target\release\mayhem-overlay.exe"
) else if exist "src-tauri\target\debug\mayhem-overlay.exe" (
    start "" "src-tauri\target\debug\mayhem-overlay.exe"
) else (
    echo Kompilowanie aplikacji Rust...
    cd src-tauri
    cargo build
    start "" "target\debug\mayhem-overlay.exe"
)
