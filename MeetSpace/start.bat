@echo off
REM One-click launcher for Windows: double-click start.bat
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)
if not exist node_modules (echo Installing dependencies... & call npm install)
echo Starting MeetSpace on http://localhost:4000
node server.js
pause
