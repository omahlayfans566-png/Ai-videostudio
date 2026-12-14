# AI Story Video Generator - Dev Launcher (PowerShell)
# Compatible with: PowerShell 5+, Windows Terminal, Kiro IDE terminal
#
# Usage:
#   .\Start-Dev.ps1              # opens two new windows
#   .\Start-Dev.ps1 -Inline      # runs both in THIS terminal (Ctrl+C stops both)

param(
    [switch]$Inline
)

$Root = $PSScriptRoot

Write-Host ""
Write-Host " ==========================================="  -ForegroundColor Cyan
Write-Host "  AI Story Video Generator  --  Dev Mode"     -ForegroundColor Cyan
Write-Host " ==========================================="  -ForegroundColor Cyan
Write-Host ""

# ── Prerequisite check ──────────────────────────────────────────────────────
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host " [ERROR] node.exe not found in PATH." -ForegroundColor Red
    Write-Host "         Install Node.js from https://nodejs.org"
    exit 1
}

$nodeVer = (node --version 2>&1)
Write-Host " Node.js: $nodeVer" -ForegroundColor DarkGray

# ── Port check & clear ──────────────────────────────────────────────────────
function Clear-Port([int]$Port) {
    $pids = (netstat -ano 2>$null) |
            Select-String ":$Port\s" |
            ForEach-Object { ($_ -split '\s+')[-1] } |
            Sort-Object -Unique

    foreach ($p in $pids) {
        if ($p -match '^\d+$') {
            Write-Host " Freeing port $Port (PID $p)" -ForegroundColor DarkYellow
            taskkill /F /PID $p >$null 2>&1
        }
    }
}

Write-Host " Checking ports 3001 and 5173..."
Clear-Port 3001
Clear-Port 5173
Write-Host ""

$serverScript = Join-Path $Root "start-server.js"
$clientScript = Join-Path $Root "start-client.js"

if (-not (Test-Path $serverScript)) {
    Write-Host " [ERROR] start-server.js not found at: $serverScript" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path $clientScript)) {
    Write-Host " [ERROR] start-client.js not found at: $clientScript" -ForegroundColor Red
    exit 1
}

if ($Inline) {
    # ── Inline mode: run backend in background job, frontend in foreground ───
    Write-Host " Running inline (Ctrl+C to stop both servers)" -ForegroundColor Yellow
    Write-Host ""

    $serverJob = Start-Job -ScriptBlock {
        param($script)
        node $script
    } -ArgumentList $serverScript

    # Give backend 2 s to start
    Start-Sleep -Seconds 2

    # Stream backend output while frontend runs
    Register-EngineEvent PowerShell.Exiting -Action { Stop-Job $serverJob; Remove-Job $serverJob } | Out-Null

    try {
        node $clientScript
    } finally {
        Stop-Job $serverJob -ErrorAction SilentlyContinue
        Remove-Job $serverJob -ErrorAction SilentlyContinue
    }
} else {
    # ── Window mode: each server in its own PS window ────────────────────────
    Write-Host " Starting backend  -> http://localhost:3001" -ForegroundColor Green
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "node '$serverScript'"

    Start-Sleep -Seconds 2

    Write-Host " Starting frontend -> http://localhost:5173" -ForegroundColor Green
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "node '$clientScript'"

    Write-Host ""
    Write-Host " Both servers are starting in separate PowerShell windows." -ForegroundColor Cyan
    Write-Host " Open http://localhost:5173 in your browser."               -ForegroundColor Cyan
    Write-Host ""
}
