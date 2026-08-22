@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required to run live sync and communications.
  echo You can still open DCE_Command_Center_V3.html directly for local-only mode.
  pause
  exit /b 1
)
start "DCE Command Center V3 Server" cmd /k node DCE_V3_server.js
start "" http://localhost:8787
