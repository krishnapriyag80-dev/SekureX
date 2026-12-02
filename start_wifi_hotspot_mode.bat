@echo off
title SekureX Hotspot / Wi-Fi Launcher
color 0a

echo ========================================================
echo          SEKUREX HOTSPOT & WI-FI LAUNCHER
echo ========================================================
echo.

echo [*] 1. Starting SekureX Relay Server on Port 8000...
start "Sekurex Relay" cmd /k "cd /d %~dp0 && python relay_server.py"
ping -n 3 127.0.0.1 >nul

echo [*] 2. Starting SekureX Web Engine on Port 5173...
start "Sekurex Web" cmd /k "cd /d %~dp0frontend && npm run dev"
ping -n 4 127.0.0.1 >nul

echo [*] 3. Generating Local Phone QR Code...
node "%~dp0generate_qr.js"

echo [*] 4. Opening SekureX on Laptop...
start http://localhost:5173
cd /d "%~dp0frontend"
start "" "node_modules\electron\dist\electron.exe" .

echo.
echo ========================================================
echo   SEKUREX IS ONLINE AND ACTIVE!
echo.
echo   LAPTOP:
echo   - App is open in your browser (http://localhost:5173)
echo   - Desktop app window is open.
echo.
echo   PHONE (IMPORTANT):
echo   - Open GOOGLE CHROME on your phone (NOT Vivo Browser).
echo   - Open the URL printed above or scan wifi_qr.png.
echo ========================================================
echo   (Keep this window open while using SekureX)
echo.
pause
