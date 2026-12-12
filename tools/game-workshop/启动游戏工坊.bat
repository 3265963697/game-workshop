@echo off
rem encoding: GBK -- do NOT save as UTF-8, cmd would treat Chinese as commands
title 游戏工坊 · 本地版
setlocal
cd /d "%~dp0"
set "PORT=8770"
set "OPEN=1"
if /i "%~1"=="nobrowser" set "OPEN=0"

echo ============================================================
echo    游戏工坊 · 本地版
echo ============================================================
echo.

rem ---- 1. 检查 Node.js ----
where node >nul 2>nul
if errorlevel 1 (
  echo [X] 没有找到 Node.js。
  echo     请先安装 Node 18 或更高版本：https://nodejs.org/
  echo.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -v 2^>nul') do set "NODEVER=%%v"
echo [OK] Node.js %NODEVER%

rem ---- 2. 检查必要文件 ----
if not exist "server.mjs" (
  echo [X] 当前目录里找不到 server.mjs。
  echo     请把这个 bat 放在 game-workshop 文件夹里，和 server.mjs 同级。
  echo.
  pause
  exit /b 1
)
if not exist "cli.cjs" (
  echo [X] 当前目录里找不到 cli.cjs。
  echo     请把这个 bat 放在 game-workshop 文件夹里，和 server.mjs 同级。
  echo.
  pause
  exit /b 1
)

rem ---- 3. 只复用支持工程管理的工坊服务 ----
call :checkServer
set "SERVING=%ERRORLEVEL%"
if not "%SERVING%"=="2" goto server_checked
echo [i] 8770 正在使用，但未提供作品同步接口，尝试用 8772 打开新版。
set "PORT=8772"
call :checkServer
set "SERVING=%ERRORLEVEL%"
if "%SERVING%"=="2" (
  echo [X] 8772 已被占用。请停止旧工坊服务后再启动。
  if "%OPEN%"=="1" pause
  exit /b 1
)
:server_checked
set "URL=http://localhost:%PORT%/"
if "%SERVING%"=="0" (
  echo [i] 工坊服务已经在运行：%URL%
  if "%OPEN%"=="1" start "" "%URL%"
  exit /b 0
)

rem ---- 4. 启动服务 ----
echo [i] 正在启动本地服务...
echo.
if "%OPEN%"=="1" start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start %URL%"
echo    地址：%URL%
echo    关闭这个窗口即停止服务。
echo ------------------------------------------------------------
echo.

node server.mjs --port %PORT%

echo.
echo 服务已停止。
pause

exit /b

:checkServer
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul 2>nul
if errorlevel 1 exit /b 1
node -e "fetch('http://127.0.0.1:%PORT%/api/work-index-version',{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok && r.headers.get('content-type')?.includes('application/json') ? 0 : 1)).catch(()=>process.exit(1))" >nul 2>nul
if errorlevel 1 exit /b 2
exit /b 0
