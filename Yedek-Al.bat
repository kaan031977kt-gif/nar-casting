@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel%==0 (node --no-warnings scripts\backup.js) else ("C:\Program Files\nodejs\node.exe" --no-warnings scripts\backup.js)
pause
