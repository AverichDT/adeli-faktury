@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title Faktury – Adéla

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Chyba: Na tomto počítači není nainstalovaný Node.js.
  echo Nainstalujte prosím Node.js 22 nebo novější z adresy https://nodejs.org
  echo a potom spusťte start.cmd znovu.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo.
  echo Připravuji aplikaci... Instaluji potřebné součásti, může to chvíli trvat.
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo Chyba: Nepodařilo se nainstalovat potřebné součásti.
    echo Zkontrolujte připojení k internetu a spusťte start.cmd znovu.
    echo.
    pause
    exit /b 1
  )
)

call node scripts/serve.mjs --ensure-build %*
if errorlevel 1 (
  echo.
  pause
  exit /b 1
)

endlocal
exit /b 0
