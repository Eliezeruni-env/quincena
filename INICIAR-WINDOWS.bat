@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instala Node.js 24 LTS antes de continuar.
  pause
  exit /b 1
)
if not exist node_modules\electron\dist\electron.exe (
  call npm ci
  if errorlevel 1 goto error
)
call npm run desktop
if errorlevel 1 goto error
exit /b 0
:error
echo No fue posible iniciar Quincena. Revisa el mensaje anterior.
pause
