@echo off
title Stop Elite Track Services
color 0C

echo =======================================================================
echo   STOPPING ELITE TRACK SERVICES (Ports 3000 & 5000)
echo =======================================================================
echo.

echo Terminating frontend (Port 3000)...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3000') do (
    taskkill /F /PID %%a >nul 2>nul
)

echo Terminating backend engine (Port 5000)...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :5000') do (
    taskkill /F /PID %%a >nul 2>nul
)

echo.
echo All Elite Track local server processes stopped successfully.
timeout /t 2 /nobreak >nul
exit /b 0
