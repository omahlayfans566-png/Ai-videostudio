@echo off
:: AI Story Video Generator - Dev Launcher
:: Works from: cmd.exe, PowerShell, Windows Terminal, IDE terminal
:: Uses node directly to avoid shell-spawning issues with spaces in path.

echo.
echo  ===========================================
echo   AI Story Video Generator  --  Dev Mode
echo  ===========================================
echo.

:: Check Node is available
where node >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo  [ERROR] node.exe not found in PATH.
    echo  Install Node.js from https://nodejs.org
    pause
    exit /b 1
)

:: Kill anything already on 3001 or 5173 to avoid EADDRINUSE
echo  Checking ports 3001 and 5173...
for /f "tokens=5" %%a in ('netstat -ano 2^>nul ^| findstr ":3001 "') do (
    echo  Freeing port 3001 (PID %%a)
    taskkill /F /PID %%a >nul 2>&1
)
for /f "tokens=5" %%a in ('netstat -ano 2^>nul ^| findstr ":5173 "') do (
    echo  Freeing port 5173 (PID %%a)
    taskkill /F /PID %%a >nul 2>&1
)

echo.
echo  Starting backend  on http://localhost:3001
echo  Starting frontend on http://localhost:5173
echo.
echo  Each server opens in its own window.
echo  Close those windows (or press Ctrl+C inside them) to stop.
echo.

:: Use start "" to open two separate windows.
:: %~dp0 is the directory of this .bat file — no cd needed.
start "AI Story - Backend"  cmd /c "node "%~dp0start-server.js" & pause"
timeout /t 2 /nobreak >nul
start "AI Story - Frontend" cmd /c "node "%~dp0start-client.js" & pause"

exit /b 0
