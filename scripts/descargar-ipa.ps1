<#
.SYNOPSIS
    Descarga al escritorio la última IPA compilada por GitHub Actions.
.DESCRIPTION
    Requiere GitHub CLI (winget install --id GitHub.cli) con sesión iniciada (gh auth login).
    Deja el archivo en Escritorio\Salud-iPhone\Salud-<n>.ipa, listo para Sideloadly.
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\descargar-ipa.ps1
#>
param(
    [string]$Repo = ""
)

$ErrorActionPreference = "Stop"

# Recarga el PATH por si GitHub CLI se instaló después de abrir esta consola.
$env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    throw "Falta GitHub CLI. Instálalo con: winget install --id GitHub.cli"
}

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $repoPath = if ($Repo) { $Repo } else { "{owner}/{repo}" }
    $runId = gh api "repos/$repoPath/actions/artifacts?name=Salud-ipa&per_page=1" --jq '.artifacts[0].workflow_run.id'
    if (-not $runId -or $runId -eq "null") {
        throw "Todavía no hay ninguna IPA compilada. Revisa la pestaña Actions del repositorio."
    }

    $target = Join-Path ([Environment]::GetFolderPath("Desktop")) "Salud-iPhone"
    New-Item -ItemType Directory -Force -Path $target | Out-Null
    Get-ChildItem -Path $target -Filter *.ipa -ErrorAction SilentlyContinue | Remove-Item -Force

    $repoArgs = @()
    if ($Repo) { $repoArgs = @("--repo", $Repo) }
    gh run download $runId @repoArgs --name Salud-ipa --dir $target
    if ($LASTEXITCODE -ne 0) { throw "No se pudo descargar la IPA de la ejecución $runId." }

    $ipa = Get-ChildItem -Path $target -Filter *.ipa | Select-Object -First 1
    Write-Host "IPA lista: $($ipa.FullName)"
    Write-Host "Ábrela con Sideloadly usando SIEMPRE el mismo Apple ID para conservar tus datos."
}
finally {
    Pop-Location
}
