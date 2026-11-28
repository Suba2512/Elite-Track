@echo off
title Elite Track — National Engineering College (Autonomous)
color 0B

echo =======================================================================
echo   ELITE TRACK — INSTITUTIONAL PERFORMANCE & PLACEMENT SYSTEM
echo   National Engineering College (Autonomous), Kovilpatti
echo =======================================================================
echo.

:: 1. Verify Node.js presence
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not installed or not in your system PATH!
    echo Please download and install Node.js (LTS) from https://nodejs.org/
    echo.
    pause
    exit /b 1
)

:: 2. Check root frontend dependencies
if not exist "node_modules\" (
    echo [SETUP] First-time setup detected. Installing frontend packages...
    call npm install
    if %errorlevel% neq 0 (
        echo [ERROR] Frontend npm install failed.
        pause
        exit /b 1
    )
)

:: 3. Check and start backend engine (Obj3)
if exist "Obj3\" (
    if not exist "Obj3\node_modules\" (
        echo [SETUP] Installing backend packages in Obj3...
        pushd "%~dp0Obj3"
        call npm install
        popd
    )

    echo [1/2] Starting Elite Track Backend Engine (Port 5000)...
    start "Elite Track Backend Engine" cmd /k "cd /d \"%~dp0Obj3\" && echo [Backend Service Active on Port 5000] && npm run dev"
)

echo [2/2] Starting Frontend Application (Port 3000)...
timeout /t 2 /nobreak >nul

:: 4. Automatically open user's default browser to Elite Track
start http://localhost:3000

:: 5. Launch Vite dev server in the current console window
cd /d "%~dp0"
call npm run dev
