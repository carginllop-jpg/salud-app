<#
.SYNOPSIS
    Prueba, compila y publica la app web en GitHub Pages (repositorio público <usuario>/salud-web).
.DESCRIPTION
    Solo se publica la carpeta compilada (webapp/dist). El código fuente sigue en el repositorio privado.
    Los datos de los iPhones no se tocan: viven en cada teléfono y la app instalada se actualiza sola.
    La dirección web no debe cambiar nunca, porque los datos del iPhone quedan ligados a ella.
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\publicar-web.ps1
#>
param(
    [string]$RepoName = "salud-web",
    [string]$Message = ""
)

# Windows PowerShell trata como error cualquier texto que un programa escriba en stderr (avisos de
# npm, git o gh); por eso el éxito de cada comando se decide por su código de salida.
$ErrorActionPreference = "Continue"
$env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")

function Invoke-Checked([string]$what, [scriptblock]$command) {
    & $command
    if ($LASTEXITCODE -ne 0) { throw "Falló: $what" }
}

function Test-Native([scriptblock]$command) {
    & $command *> $null
    return $LASTEXITCODE -eq 0
}

$root = Split-Path -Parent $PSScriptRoot
$webapp = Join-Path $root "webapp"
$owner = (gh api user --jq ".login").Trim()
if (-not $owner) { throw "Inicia sesión primero con: gh auth login" }
$repo = "$owner/$RepoName"

Write-Host "1/4 Pruebas y compilación..." -ForegroundColor Cyan
Push-Location $webapp
try {
    if (-not (Test-Path (Join-Path $webapp "node_modules"))) { Invoke-Checked "npm install" { npm install --no-audit --no-fund } }
    Invoke-Checked "pruebas" { npx vitest run }
    Invoke-Checked "compilación" { npm run build }
}
finally {
    Pop-Location
}

Write-Host "2/4 Preparando el repositorio $repo..." -ForegroundColor Cyan
if (-not (Test-Native { gh repo view $repo --json name })) {
    Invoke-Checked "crear repositorio" { gh repo create $repo --public --description "App web Salud (versión compilada)" }
}

$work = Join-Path ([IO.Path]::GetTempPath()) "salud-web-publish"
if (Test-Path $work) { Remove-Item -Recurse -Force $work -ErrorAction Stop }
New-Item -ItemType Directory -Path $work -ErrorAction Stop | Out-Null
Invoke-Checked "clonar" { git clone --quiet "https://github.com/$repo.git" $work }
$name = git -C $root config user.name
$email = git -C $root config user.email
if ($name) { git -C $work config user.name $name }
if ($email) { git -C $work config user.email $email }

Get-ChildItem -Path $work -Force | Where-Object { $_.Name -ne ".git" } | Remove-Item -Recurse -Force -ErrorAction Stop
Copy-Item -Path (Join-Path $webapp "dist\*") -Destination $work -Recurse -ErrorAction Stop
New-Item -ItemType File -Path (Join-Path $work ".nojekyll") -ErrorAction Stop | Out-Null

Write-Host "3/4 Publicando..." -ForegroundColor Cyan
Invoke-Checked "preparar cambios" { git -C $work add -A }
if (Test-Native { git -C $work diff --cached --quiet }) {
    Write-Host "No hay cambios que publicar." -ForegroundColor Yellow
} else {
    if (-not $Message) { $Message = "Publicar versión " + (Get-Date -Format "yyyy-MM-dd HH:mm") }
    Invoke-Checked "commit" { git -C $work commit --quiet -m $Message }
    git -C $work branch -M main
    Invoke-Checked "push" { git -C $work push --quiet -u origin main }
}

Write-Host "4/4 Activando GitHub Pages..." -ForegroundColor Cyan
if (-not (Test-Native { gh api "repos/$repo/pages" })) {
    Invoke-Checked "activar Pages" { gh api -X POST "repos/$repo/pages" -f "source[branch]=main" -f "source[path]=/" | Out-Null }
}

$url = "https://$($owner.ToLower()).github.io/$RepoName/"
Write-Host ""
Write-Host "Publicado. En uno o dos minutos estará en: $url" -ForegroundColor Green
Write-Host "La app instalada en el iPhone mostrará el aviso 'Nueva versión disponible' la próxima vez que la abras."
