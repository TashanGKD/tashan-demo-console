@echo off
setlocal
title 他山世界企业工作台
set "ROOT=%~dp0"
echo 正在启动他山世界企业工作台...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%启动他山平台.ps1"
echo.
echo 启动流程已结束。如浏览器未自动打开，请访问:
echo   http://127.0.0.1:8090/app/index.html
echo.
echo 日志目录:
echo   %ROOT%logs
pause
