@echo off
rem Double-click to play Maqlouba on Windows. Browsers will not run a game opened straight from a file,
rem so this starts a tiny web server in this folder (only reachable from this PC) and opens the game.
rem Keep this window open while you play; close it to stop.
if not exist "%~dp0launcher\serve.ps1" (
  echo Please extract ^(unzip^) the whole Maqlouba folder first, then run "Play on Windows.bat" from it.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\serve.ps1"
if errorlevel 1 pause
