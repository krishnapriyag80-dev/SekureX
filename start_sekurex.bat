@echo off
title Sekurex Decentralized Blind Messenger Launcher
color 0b

echo ========================================================
echo        STARTING SEKUREX DECENTRALIZED MESSENGER
echo        Curve25519 (X25519) + AES-256-GCM Swarm
echo ========================================================
echo.

echo [1/3] Launching Hardhat Local Node (Port 8545)...
start "Sekurex Hardhat Node (Port 8545)" cmd /k "cd /d %~dp0blockchain && npm run node"

timeout /t 3 /nobreak > nul

echo [2/3] Launching Zero-Knowledge Blind Relay Server (Port 8000)...
start "Sekurex Relay Server (Port 8000)" cmd /k "cd /d %~dp0 && python relay_server.py"

timeout /t 2 /nobreak > nul

echo [3/3] Launching Frontend Web Messenger (Port 5173)...
start "Sekurex Frontend UI (Port 5173)" cmd /k "cd /d %~dp0frontend && npm run dev"

timeout /t 3 /nobreak > nul

echo.
echo ========================================================
echo   ALL SERVICES LAUNCHED SUCCESSFULLY!
echo   Opening Web App at http://localhost:5173 ...
echo ========================================================
start http://localhost:5173
pause
