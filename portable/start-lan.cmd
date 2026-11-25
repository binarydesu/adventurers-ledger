@echo off
rem Adventurer's Ledger - start so that other devices in your network can connect.
rem The connection is not encrypted. Use it in a network you trust, see README.md (HTTPS).
call "%~dp0start.cmd" -Lan %*
