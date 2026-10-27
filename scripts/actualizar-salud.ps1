<#
.SYNOPSIS
    Descarga la última versión de la app y abre Sideloadly para instalarla en el iPhone.
.DESCRIPTION
    Pensado para el acceso directo "Actualizar app Salud" del escritorio.
    Instalar encima conserva los datos si se usa siempre el mismo Apple ID y el mismo Bundle ID.
#>
$ErrorActionPreference = "Stop"
$Host.UI.RawUI.WindowTitle = "Actualizar app Salud"

function Find-Sideloadly {
    $candidates = @(
        (Join-Path $env:ProgramFiles "Sideloadly\sideloadly.exe"),
        (Join-Path ${env:ProgramFiles(x86)} "Sideloadly\sideloadly.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Sideloadly\sideloadly.exe")
    )
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path $candidate)) { return $candidate }
    }
    $menus = @(
        (Join-Path $env:ProgramData "Microsoft\Windows\Start Menu\Programs"),
        (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs")
    )
    $shortcut = Get-ChildItem -Path $menus -Filter "Sideloadly*.lnk" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($shortcut) { return $shortcut.FullName }
    return $null
}

try {
    Write-Host "Descargando la última versión de la app Salud..." -ForegroundColor Cyan
    & (Join-Path $PSScriptRoot "descargar-ipa.ps1")

    $folder = Join-Path ([Environment]::GetFolderPath("Desktop")) "Salud-iPhone"
    $ipa = Get-ChildItem -Path $folder -Filter *.ipa | Select-Object -First 1
    Start-Process explorer.exe -ArgumentList "/select,`"$($ipa.FullName)`""

    $sideloadly = Find-Sideloadly
    if ($sideloadly) {
        Start-Process -FilePath $sideloadly
    } else {
        Write-Host "No encuentro Sideloadly. Instálalo desde https://sideloadly.io" -ForegroundColor Yellow
    }

    Write-Host ""
    Write-Host "Ahora:" -ForegroundColor Green
    Write-Host "  1. Conecta el iPhone por cable y desbloquéalo."
    Write-Host "  2. Arrastra $($ipa.Name) a la ventana de Sideloadly."
    Write-Host "  3. Usa SIEMPRE el mismo Apple ID y pulsa Start."
    Write-Host "  Se instala encima: tus datos se conservan. No borres la app del iPhone."
}
catch {
    Write-Host ""
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ""
Read-Host "Pulsa Enter para cerrar esta ventana"
