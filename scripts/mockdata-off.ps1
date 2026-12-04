# Remove TANAW's generated development dataset from the local backend and the desktop app.
# See "Load the development dataset" in SETUP.md.
$ErrorActionPreference = "Stop"

if ($args.Count -ne 0) {
    Write-Host "Usage: .\scripts\mockdata-off.ps1"
    Write-Host "Removes the generated TANAW dataset from the backend and deletes the desktop"
    Write-Host "enterprise's local data on this computer. Close the TANAW desktop app first."
    if ($args[0] -in @("--help", "-h")) {
        exit 0
    }
    exit 2
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = (Resolve-Path (Join-Path $ScriptDir "..")).Path
$DesktopRoot = Join-Path $RepoRoot "desktop-tanaw"
$MlPort = if ($env:TANAW_ML_SERVICE_PORT) { [int]$env:TANAW_ML_SERVICE_PORT } else { 8765 }

. (Join-Path $ScriptDir "lib\desktop-guard.ps1")

# Finds npm's Windows launcher (npm.cmd or npm.exe) on PATH. A bare "npm" runs npm.ps1,
# which rebuilds its arguments from the calling line and turns "& npm ..." into "pm ...".
function Get-NpmCommand {
    $npm = Get-Command npm -CommandType Application -ErrorAction SilentlyContinue |
        Where-Object { $_.Extension -in @(".cmd", ".exe", ".bat") } |
        Select-Object -First 1
    if (-not $npm) {
        Stop-WithError "[FAILED] mockdata-off: npm was not found. Install Node.js, open a new terminal, and run this again. Nothing was changed."
    }
    return $npm.Source
}

# Reads the JSON document a command printed, skipping any lines before it.
function ConvertFrom-CommandOutput([object[]]$Output) {
    $lines = @($Output | ForEach-Object { "$_" })
    $start = -1
    for ($index = 0; $index -lt $lines.Count; $index++) {
        if ($lines[$index].StartsWith("{")) {
            $start = $index
            break
        }
    }
    if ($start -lt 0) {
        throw "No JSON summary was printed."
    }
    return ($lines[$start..($lines.Count - 1)] -join "`n") | ConvertFrom-Json
}

Assert-DesktopClosed $DesktopRoot $MlPort "removing desktop data"
$Npm = Get-NpmCommand

Push-Location $RepoRoot
try {
    $backendOutput = & docker compose exec -T backend uv run mock-data off
    if ($LASTEXITCODE -ne 0) {
        Stop-WithError "[FAILED] mockdata-off: The backend dataset was not removed. Nothing was changed on the desktop."
    }
    $backend = ConvertFrom-CommandOutput $backendOutput

    if ($backend.status -ne "removed") {
        Write-Host "[SUCCESS] mockdata-off: No generated dataset was found in the backend. Desktop data was left as it is."
        exit 0
    }

    Write-Host "Removed from the backend:"
    foreach ($entry in @($backend.removed.PSObject.Properties | Sort-Object Name)) {
        if ($entry.Value) {
            Write-Host "  $($entry.Name): $($entry.Value)"
        }
    }

    $enterpriseId = [string]$backend.desktopEnterpriseId
    if ($enterpriseId) {
        Write-Host "Deleting the local data of $enterpriseId on this computer..."
        & $Npm --prefix $DesktopRoot run local-data -- clear --enterprise $enterpriseId --yes
        if ($LASTEXITCODE -ne 0) {
            Stop-WithError "[FAILED] mockdata-off: The backend dataset was removed, but the desktop data was not. Run: npm --prefix desktop-tanaw run local-data -- clear --enterprise $enterpriseId --yes"
        }
    }
} finally {
    Pop-Location
}

Write-Host "[SUCCESS] mockdata-off: Generated data removed. Live check-ins stop within 30 seconds."
exit 0
