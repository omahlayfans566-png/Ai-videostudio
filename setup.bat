@echo off
echo ============================================
echo  AI Story Video Generator - Setup
echo ============================================
echo.
echo NOTE: This project is on OneDrive.
echo npm install must be run from a regular cmd window.
echo.
echo [1/3] Installing root dependencies...
npm install
if %ERRORLEVEL% NEQ 0 goto :error

echo.
echo [2/3] Installing server dependencies...
cd server
npm install
if %ERRORLEVEL% NEQ 0 goto :error
cd ..

echo.
echo [3/3] Unblocking native binaries (Windows AppControl)...
powershell -Command "Get-ChildItem '%~dp0' -Recurse -Filter '*.node' | ForEach-Object { Unblock-File $_.FullName }" 2>nul

echo.
echo Setup complete! Run start-dev.bat to launch.
pause
exit /b 0

:error
echo.
echo ERROR: Setup failed with code %ERRORLEVEL%
echo If npm hangs, run 'cd server && npm install' manually in a cmd window.
pause
exit /b 1
