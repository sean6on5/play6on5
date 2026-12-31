@echo off
title NHL 94 Franchise - update live rosters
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

echo Checking what the tool needs...
call npm install --no-audit --no-fund --loglevel=error
if errorlevel 1 (
  echo.
  echo npm install failed. Copy the red text above and send it to Claude.
  pause
  exit /b 1
)

echo.
echo Making "2026-27 (live)" from today's NHL rosters...
echo.
call npx tsx tools/live-rosters.ts
if errorlevel 1 (
  echo.
  echo The live rosters weren't made. Copy the text above and send it to Claude.
  pause
  exit /b 1
)

echo.
echo Reading the World Juniors rosters...
echo.
call npx tsx tools/wjc-rosters.ts
if errorlevel 1 echo The World Juniors rosters weren't updated. The ones from last time are still there.

echo.
echo Done. In the app, pick NHL, then 2026-27 (live), to start a season with these rosters.
echo (If the app is open, reload the page.) Run this again any time to pick up newer moves.
echo.
pause
