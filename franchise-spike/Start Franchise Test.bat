@echo off
title NHL 94 Franchise - test server
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed.
  echo Install the LTS version from https://nodejs.org, then double-click this file again.
  echo.
  start "" https://nodejs.org
  pause
  exit /b 1
)

echo Checking what the page needs (the first time takes about a minute)...
call npm install --no-audit --no-fund --loglevel=error
if errorlevel 1 (
  echo.
  echo npm install failed. Copy the red text above and send it to Claude.
  pause
  exit /b 1
)

echo.
echo Starting the test page. Your browser will open in a moment.
echo Keep this window open while you play. Close it (or press Ctrl+C) to stop.
echo.
call npx vite --open
pause
