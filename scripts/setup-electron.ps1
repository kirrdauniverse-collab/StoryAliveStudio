# StoryAlive Studio — Electron telepítő előkészítő szkript
# Futtatás: PowerShell-ből: cd C:\StoryAlive_Github; .\scripts\setup-electron.ps1
# Rendszergazdai jog nem szükséges, de ajánlott.

param(
    [switch]$BuildWin,    # -BuildWin kapcsolóval rögtön buildet is csinál
    [switch]$BuildLinux   # -BuildLinux kapcsolóval Linux buildet csinál
)

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root

Write-Host "`n=== StoryAlive Studio — Electron Setup ===" -ForegroundColor Cyan

# SSL bypass vállalati hálózathoz
$env:NODE_TLS_REJECT_UNAUTHORIZED = "0"
Write-Host "[1/4] SSL beállítás OK (NODE_TLS_REJECT_UNAUTHORIZED=0)" -ForegroundColor Green

# Ellenőrzés: node_modules
if (-not (Test-Path "node_modules")) {
    Write-Host "[2/4] node_modules hiányzik, npm install futtatása..." -ForegroundColor Yellow
    npm install --no-audit --no-fund
} else {
    Write-Host "[2/4] node_modules megvan" -ForegroundColor Green
}

# Electron, electron-builder, cross-env telepítése
$missing = @()
if (-not (Test-Path "node_modules\electron\package.json")) { $missing += "electron" }
if (-not (Test-Path "node_modules\electron-builder")) { $missing += "electron-builder" }
if (-not (Test-Path "node_modules\cross-env")) { $missing += "cross-env" }

if ($missing.Count -gt 0) {
    Write-Host "[3/4] Hiányzó csomagok telepítése: $($missing -join ', ')" -ForegroundColor Yellow
    npm install @($missing) --save-dev --no-audit --no-fund
} else {
    Write-Host "[3/4] electron + electron-builder + cross-env telepítve" -ForegroundColor Green
}

# Electron bináris letöltése
$electronVersion = (Get-Content "node_modules\electron\package.json" | ConvertFrom-Json).version
$electronBinary = "node_modules\electron\dist\electron.exe"
if (-not (Test-Path $electronBinary)) {
    Write-Host "[4/4] Electron $electronVersion bináris letöltése..." -ForegroundColor Yellow
    
    # Először próbáljuk a node install script-tel
    node node_modules\electron\install.js
    
    if (-not (Test-Path $electronBinary)) {
        Write-Host "  Az automatikus letöltés nem sikerült, kézi letöltés..." -ForegroundColor Yellow
        
        $cacheDir = "$env:LOCALAPPDATA\electron\Cache"
        $zipName = "electron-v$electronVersion-win32-x64.zip"
        $zipPath = "$cacheDir\$zipName"
        
        New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null
        
        if (-not (Test-Path $zipPath)) {
            $url = "https://github.com/electron/electron/releases/download/v$electronVersion/$zipName"
            Write-Host "  Letöltés: $url" -ForegroundColor DarkGray
            $ProgressPreference = 'SilentlyContinue'
            Invoke-WebRequest -Uri $url -OutFile $zipPath
            Write-Host "  Letöltve: $([math]::Round((Get-Item $zipPath).Length/1MB, 1)) MB" -ForegroundColor Green
        } else {
            Write-Host "  Cache-ből: $zipPath" -ForegroundColor DarkGray
        }
        
        # Kibontás
        $distDir = "node_modules\electron\dist"
        New-Item -ItemType Directory -Force -Path $distDir | Out-Null
        Write-Host "  Kibontás: $distDir" -ForegroundColor DarkGray
        Expand-Archive -Path $zipPath -DestinationPath $distDir -Force
        
        # path.txt és version fájl
        "electron.exe" | Set-Content "node_modules\electron\path.txt" -Encoding UTF8
        $electronVersion | Set-Content "node_modules\electron\dist\version" -Encoding UTF8
        
        Write-Host "  Kibontva!" -ForegroundColor Green
    }
} else {
    Write-Host "[4/4] Electron bináris már megvan" -ForegroundColor Green
}

# Végső ellenőrzés
if (Test-Path $electronBinary) {
    Write-Host "`n=== Setup kész! ===" -ForegroundColor Cyan
    Write-Host "Electron binary: $electronBinary" -ForegroundColor DarkGray
    Write-Host ""
    Write-Host "Következő lépések:" -ForegroundColor White
    Write-Host "  Teszt (fejlesztői mód):    npm run build; npm run electron" -ForegroundColor DarkGray
    Write-Host "  Windows telepítő build:    npm run electron:build:win" -ForegroundColor DarkGray
    Write-Host "  Kimenet:                   installer-output\ mappa" -ForegroundColor DarkGray
} else {
    Write-Host "`n[HIBA] Electron bináris nem található: $electronBinary" -ForegroundColor Red
    Write-Host "Töltsd le kézzel: https://github.com/electron/electron/releases/tag/v$electronVersion" -ForegroundColor Yellow
    Write-Host "Fájlnév: electron-v$electronVersion-win32-x64.zip -> kibont a node_modules\electron\dist\ mappába" -ForegroundColor Yellow
}

# Opcionális build
if ($BuildWin) {
    Write-Host "`n=== Windows Installer Build ===" -ForegroundColor Cyan
    npm run electron:build:win
}
if ($BuildLinux) {
    Write-Host "`n=== Linux Installer Build ===" -ForegroundColor Cyan
    npm run electron:build:linux
}
