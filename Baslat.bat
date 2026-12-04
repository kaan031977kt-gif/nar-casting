@echo off
chcp 65001 >nul
title NAR CASTING - Sunucu
cd /d "%~dp0"
set OPEN_BROWSER=1
where node >nul 2>nul
if %errorlevel%==0 (
  node --no-warnings server\index.js
) else (
  "C:\Program Files\nodejs\node.exe" --no-warnings server\index.js
)
pause
