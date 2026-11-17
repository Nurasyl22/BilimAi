@echo off
chcp 65001 >nul
title BilimAI

echo.
echo   ============================================
echo     BilimAI — ақылды оқу көмекшісі
echo   ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   [X] Node.js табылмады.
  echo.
  echo   Node.js орнатып, кайта iске косыңыз:
  echo   https://nodejs.org
  echo.
  pause
  exit /b 1
)

cd /d "%~dp0backend"

echo   Сервер iске косылып жатыр...
echo   Адрес: http://127.0.0.1:4173
echo.
echo   Браузерде осы мекенжайды ашыңыз.
echo   Токтату ушiн Ctrl+C басыңыз.
echo.

start "" "http://127.0.0.1:4173/login.html"
node server.js

pause
