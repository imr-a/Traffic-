@echo off
setlocal
title AI Traffic Monitor Launcher

set "PROJECT_ROOT=%~dp0AI-Traffic-Monitoring"
set "BACKEND_DIR=%PROJECT_ROOT%\backend"
set "FRONTEND_DIR=%PROJECT_ROOT%\frontend"
set "PYTHON_EXE=%~dp0.venv\Scripts\python.exe"

if not exist "%PYTHON_EXE%" (
  set "PYTHON_EXE=python"
)

if not exist "%FRONTEND_DIR%\node_modules" (
  echo Installing frontend packages...
  pushd "%FRONTEND_DIR%"
  call npm ci
  popd
)

netstat -ano | findstr /r /c:":5000 .*LISTENING" >nul
if errorlevel 1 (
  echo Starting backend on http://127.0.0.1:5000 ...
  start "Traffic Monitor Backend" cmd /k "cd /d \"%BACKEND_DIR%\" ^&^& \"%PYTHON_EXE%\" app.py"
) else (
  echo Backend is already running.
)

netstat -ano | findstr /r /c:":5173 .*LISTENING" >nul
if errorlevel 1 (
  echo Starting frontend on http://127.0.0.1:5173 ...
  start "Traffic Monitor Frontend" cmd /k "cd /d \"%FRONTEND_DIR%\" ^&^& npm run dev -- --host 127.0.0.1"
) else (
  echo Frontend is already running.
)

ping 127.0.0.1 -n 4 >nul
start "" "http://127.0.0.1:5173/login"
echo.
echo AI Traffic Monitor is ready.
endlocal
