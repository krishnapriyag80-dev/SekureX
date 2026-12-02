@echo off
title SekureX Decentralized Blind Messenger Launcher
color 0a

echo ========================================================
echo        SEKUREX DECENTRALIZED BLIND MESSENGER
echo        Curve25519 (X25519) + AES-256-GCM Swarm
echo ========================================================
echo.

REM 1. Start Blind Relay Server on Port 8000 if not already active
netstat -ano | findstr ":8000" >nul
if errorlevel 1 (
    echo [*] Starting Ephemeral Blind Relay Server on Port 8000...
    start "Sekurex Blind Relay (Port 8000)" /min cmd /c "cd /d %~dp0 && python relay_server.py"
    timeout /t 2 /nobreak > nul
) else (
    echo [OK] Blind Relay Server already active on Port 8000.
)

REM 2. Start Frontend Web Engine on Port 5173 if not already active
netstat -ano | findstr ":5173" >nul
if errorlevel 1 (
    echo [*] Starting Vite Frontend on Port 5173...
    start "Sekurex Web Frontend (Port 5173)" /min cmd /c "cd /d %~dp0frontend && npm run dev"
    timeout /t 3 /nobreak > nul
) else (
    echo [OK] Vite Frontend already active on Port 5173.
)

echo.
echo ========================================================
echo   [OK] SEKUREX IS FULLY ONLINE (ZERO TUNNELS)
echo   Opening Web App at http://localhost:5173 ...
echo ========================================================
start http://localhost:5173
pause

