@echo off
title navazano.cz
cd /d "%~dp0"
"%~dp0program\node.exe" --no-warnings "%~dp0program\app\desktop\desktop.js"
if errorlevel 1 pause
