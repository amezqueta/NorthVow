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

where node >nul 2>nul
if errorlevel 1 (
	echo Projectbook needs Node, a free program that is not on this computer yet.
	echo.
	echo 1. Download it from https://nodejs.org and install it.
	echo 2. Open Projectbook again.
	echo.
	pause
	exit /b 1
)

node open.js
if errorlevel 1 (
	echo.
	pause
	exit /b 1
)
