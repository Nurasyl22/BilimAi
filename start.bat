@echo off
chcp 65001 >nul
title BilimAI

echo.
echo   ============================================
echo     BilimAI — ақылды оқу көмекшісі
echo   ============================================
echo.

where node >nul 2>nul
if errorlevel 1 goto no_node

if not exist "%~dp0backend\server.js" goto no_server

cd /d "%~dp0backend"
if errorlevel 1 goto no_folder
if not exist "server.js" goto no_folder

echo   Сервер іске қосылып жатыр...
echo   Адрес:  http://127.0.0.1:4173/login.html
echo.
echo   Браузер осы мекенжайды өзі ашады.
echo   Тоқтату үшін Ctrl+C басыңыз.
echo.

start "" "http://127.0.0.1:4173/login.html"
node server.js
if errorlevel 1 goto server_failed

echo.
echo   Сервер тоқтады.
echo.
pause
exit /b 0

:no_node
echo   [X] Node.js табылмады.
echo.
echo   Node.js орнатыңыз: https://nodejs.org
echo   Орнатқаннан кейін осы файлды қайта іске қосыңыз.
echo.
pause
exit /b 1

:no_server
echo   [X] backend\server.js табылмады.
echo.
echo   start.bat жобаның түбірінде тұруы керек:
echo     ...\BilimAI\start.bat
echo     ...\BilimAI\backend\server.js
echo.
pause
exit /b 1

:no_folder
echo   [X] backend қалтасына өту мүмкін болмады.
echo   start.bat жобаның түбірінде тұруы керек.
echo.
pause
exit /b 1

:server_failed
echo.
echo   [X] Сервер іске қосылмады.
echo.
echo   Ең ықтимал себеп: 4173 порты бос емес.
echo   Басқа портпен қосып көріңіз:
echo     set PORT=5000 ^&^& start.bat
echo.
pause
exit /b 1

