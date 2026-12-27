@echo off
title Sisaku
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -Open
if errorlevel 1 pause
