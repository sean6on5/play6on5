@echo off
title NHL 94 Franchise - standardize jersey white
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Install the LTS version from https://nodejs.org, then try again.
  pause
  exit /b 1
)

echo Standardizing the whites on jerseys in every team look:
echo   31-31-31 becomes 31-31-30, and 29-29-29 becomes 24-24-23.
echo.
node tools\jersey-white.mjs "..\Team Looks" public\looks public\presets
if errorlevel 1 (
  echo.
  echo Something went wrong. Copy the text above and send it to Claude.
  pause
  exit /b 1
)
echo.
echo Done. Run Update Season Looks next so the NHL and NCAA seasons pick up the new colours.
pause
