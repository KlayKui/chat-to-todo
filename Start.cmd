@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
echo Relay - Open the address printed below. Keep this window open.
python -X utf8 serve.py
if errorlevel 1 pause
endlocal
