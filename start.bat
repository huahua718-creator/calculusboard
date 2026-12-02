@echo off
chcp 65001 >nul
echo ========================================================
echo   智慧型大屏物理函數黑板 (Physics Calculus Blackboard)
echo ========================================================
echo.
echo 正在啟動本機伺服器 (支援安全後端 API Proxy) 並開啟瀏覽器...

where node >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    start http://localhost:8080/
    node server.js
    goto end
)

where python >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    start http://localhost:8080/index.html
    python -m http.server 8080
    goto end
)

start index.html

:end
