@echo off
chcp 65001 >nul
set "SL=%~dp0index.html"
set "E1=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
set "E2=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if exist "%E1%" (
  start "" "%E1%" "%SL%"
) else if exist "%E2%" (
  start "" "%E2%" "%SL%"
) else (
  start "" "%SL%"
)
