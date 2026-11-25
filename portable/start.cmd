@echo off
rem Adventurer's Ledger - start on this computer only. See start.ps1 for details.
setlocal
title Adventurer's Ledger
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
if errorlevel 1 pause
endlocal
