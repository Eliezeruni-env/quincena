@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instala Node.js 24 LTS para ejecutar Quincena.
  pause
  exit /b 1
)
echo Abre http://127.0.0.1:4317 en tu navegador. No cierres esta ventana mientras usas Quincena.
start "" http://127.0.0.1:4317
node backend/server.mjs
pause
