@echo off
title Happy Days (Next.js) - Quan ly Trung tam Am nhac
cd /d "%~dp0"
if not exist ".next" (
  echo Lan dau khoi dong: Dang build ung dung Next.js...
  call npm run build
)
start "" http://localhost:3000
node start-next.mjs
pause
