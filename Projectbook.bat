@echo off
rem Double-click to open Projectbook. What it does is in open.js.
title Projectbook
cd /d "%~dp0"

if not exist open.js (
	echo Projectbook has to be opened from its own folder.
	echo If you downloaded it as a ZIP, extract all of it first.
	echo.
	pause
	exit /b 1
)

rem Without a recent enough Node, it uses its own copy, which is not installed on the computer.
node open.js --node-ok >nul 2>nul
if not errorlevel 1 goto open
set "PATH=%~dp0.node;%PATH%"
node open.js --node-ok >nul 2>nul
if not errorlevel 1 goto open
powershell -NoProfile -ExecutionPolicy Bypass -File get-node.ps1
if errorlevel 1 (
	echo.
	pause
	exit /b 1
)

:open
node open.js
if errorlevel 1 (
	echo.
	pause
	exit /b 1
)
