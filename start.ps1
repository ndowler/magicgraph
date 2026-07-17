# start.ps1 — Launch Tutor (MagicGraph) backend + frontend with one command.
#
#   Usage:  .\start.ps1
#
# Starts the FastAPI backend (uvicorn, :8000) and the Next.js frontend (:3000),
# each in its own window, then opens the app in your browser.

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

# --- Preflight ---------------------------------------------------------------
$venvPy = Join-Path $root ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPy)) {
    Write-Error "Python venv not found at .venv. Create it and run 'pip install -e .' first."
    exit 1
}
if (-not (Test-Path (Join-Path $root "data\tutor.db"))) {
    Write-Warning "data\tutor.db is missing. Run 'python -m src.load_db' to build it."
}
if (-not (Test-Path (Join-Path $root "frontend\node_modules"))) {
    Write-Host "Installing frontend dependencies (first run)..." -ForegroundColor Yellow
    Push-Location (Join-Path $root "frontend")
    npm install
    Pop-Location
}

# --- Backend: uvicorn on :8000 ----------------------------------------------
Write-Host "Starting backend  -> http://localhost:8000" -ForegroundColor Cyan
Start-Process -FilePath $venvPy `
    -ArgumentList "-m", "uvicorn", "src.api.main:app", "--reload", "--port", "8000" `
    -WorkingDirectory $root `
    -WindowStyle Normal

# --- Frontend: next dev on :3000 --------------------------------------------
Write-Host "Starting frontend -> http://localhost:3000" -ForegroundColor Cyan
Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c", "npm", "run", "dev" `
    -WorkingDirectory (Join-Path $root "frontend") `
    -WindowStyle Normal

# --- Wait for frontend, then open the browser -------------------------------
Write-Host "Waiting for the app to come up..." -ForegroundColor DarkGray
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    try {
        Invoke-WebRequest -Uri "http://localhost:3000" -UseBasicParsing -TimeoutSec 2 | Out-Null
        break
    } catch { }
}
Start-Process "http://localhost:3000"

Write-Host ""
Write-Host "Tutor is running." -ForegroundColor Green
Write-Host "  Frontend : http://localhost:3000"
Write-Host "  API      : http://localhost:8000  (docs: /docs)"
Write-Host "Close the two spawned windows to stop the servers."
