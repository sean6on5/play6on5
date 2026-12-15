@echo off
title NHL 94 Franchise - update season looks
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Install the LTS version from https://nodejs.org, then try again.
  pause
  exit /b 1
)

echo Building the Team Looks\NHL folder into every NHL season...
echo.
node tools\season-looks.mjs "..\Team Looks\NHL" public\presets
if errorlevel 1 (
  echo.
  echo Something went wrong. Copy the text above and send it to Claude.
  pause
  exit /b 1
)
echo.
echo Building the Team Looks\NCAA folder into the NCAA season...
echo.
node tools\season-looks.mjs "..\Team Looks\NCAA" public\presets ncaa-
if errorlevel 1 (
  echo.
  echo Something went wrong. Copy the text above and send it to Claude.
  pause
  exit /b 1
)
echo.
echo Done. New careers and Play Now games use these looks; seasons already saved keep theirs.
pause
