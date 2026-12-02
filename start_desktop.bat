@echo off
title SekureX Desktop Enclave
color 0a

echo ========================================================
echo             SekureX Desktop Enclave
echo        Curve25519 (X25519) + AES-256-GCM
echo ========================================================
echo.

REM 1. Start Blind Relay Server on Port 8000 in background if not already active
netstat -ano | findstr ":8000" >nul
if errorlevel 1 (
    echo [*] Starting Local Blind Relay Server on Port 8000...
    start "Sekurex Relay Server" /min cmd /c "cd /d %~dp0 && python relay_server.py"
    timeout /t 2 /nobreak > nul
) else (
    echo [OK] Blind Relay Server already active on Port 8000.
)

REM 2. Launch Desktop App Window directly
echo [*] Launching SekureX Desktop Enclave...
cd /d "%~dp0frontend"
start "" "node_modules\electron\dist\electron.exe" .

echo.
echo ========================================================
echo   [OK] SekureX Desktop Window Launched!
echo ========================================================
echo   (Keep this window open or minimize it)
echo.
pause
