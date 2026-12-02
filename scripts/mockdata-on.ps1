# Load TANAW's generated development dataset into the local backend and the desktop app.
# See "Load the development dataset" in SETUP.md for what it creates.
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = (Resolve-Path (Join-Path $ScriptDir "..")).Path
$DesktopRoot = Join-Path $RepoRoot "desktop-tanaw"
$BackendRoot = Join-Path $RepoRoot "backend-tanaw"
$MlPort = if ($env:TANAW_ML_SERVICE_PORT) { [int]$env:TANAW_ML_SERVICE_PORT } else { 8765 }
$ForwardedArgs = @($args)

function Stop-WithError([string]$Message) {
    [Console]::Error.WriteLine($Message)
    exit 1
}

function Assert-DesktopClosed {
    $normalizedDesktopRoot = $DesktopRoot.Replace("/", "\").ToLowerInvariant()
    if (-not (Get-Command Get-CimInstance -ErrorAction SilentlyContinue)) {
        return
    }
    $runningDesktop = Get-CimInstance Win32_Process -Filter "Name = 'electron.exe'" -ErrorAction SilentlyContinue |
        Where-Object {
            $_.CommandLine -and
            $_.CommandLine.Replace("/", "\").ToLowerInvariant().Contains($normalizedDesktopRoot)
        } |
        Select-Object -First 1
    if ($runningDesktop) {
        Stop-WithError "TANAW is still running (PID $($runningDesktop.ProcessId)). Use the tray menu to Quit TANAW and stop npm run dev with Ctrl+C, then run this again."
    }

    if (-not (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue)) {
        return
    }
    $listener = Get-NetTCPConnection -LocalPort $MlPort -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.LocalAddress -in @("127.0.0.1", "0.0.0.0", "::1", "::") } |
        Select-Object -First 1
    if (-not $listener) {
        return
    }
    $listenerProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)" -ErrorAction SilentlyContinue
    $commandLine = if ($listenerProcess -and $listenerProcess.CommandLine) {
        $listenerProcess.CommandLine.Replace("/", "\").ToLowerInvariant()
    } else {
        ""
    }
    $serviceRoot = (Join-Path $DesktopRoot "ml-service").Replace("/", "\").ToLowerInvariant()
    if ($commandLine.Contains($serviceRoot)) {
        Stop-WithError "The TANAW ML service is still running (PID $($listener.OwningProcess) on port $MlPort). Quit TANAW from its tray menu and stop npm run dev, then run this again."
    }
    Stop-WithError "Port $MlPort is in use (PID $($listener.OwningProcess)). Stop that process, or quit TANAW, before loading desktop data."
}

# Finds npm's Windows launcher (npm.cmd or npm.exe) on PATH. A bare "npm" runs npm.ps1,
# which rebuilds its arguments from the calling line and turns "& npm ..." into "pm ...".
function Get-NpmCommand {
    $npm = Get-Command npm -CommandType Application -ErrorAction SilentlyContinue |
        Where-Object { $_.Extension -in @(".cmd", ".exe", ".bat") } |
        Select-Object -First 1
    if (-not $npm) {
        Stop-WithError "[FAILED] mockdata-on: npm was not found. Install Node.js, open a new terminal, and run this again. Nothing was changed."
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

if ($ForwardedArgs -contains "--help" -or $ForwardedArgs -contains "-h") {
    Write-Host "Usage: .\scripts\mockdata-on.ps1 [--now ISO_TIME]"
    Write-Host "Replaces the generated TANAW dataset in the backend and the desktop app, then keeps"
    Write-Host "the generated places checking in. Close the TANAW desktop app first."
    Write-Host "Options are passed to the backend command: docker compose exec backend uv run mock-data on."
    Write-Host ""
    Push-Location $RepoRoot
    try {
        & docker compose exec -T backend uv run mock-data on --help
        $ExitCode = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    exit $ExitCode
}

Assert-DesktopClosed
$Npm = Get-NpmCommand

Push-Location $RepoRoot
try {
    Write-Host "Generating the backend dataset (this takes about a minute)..."
    $backendOutput = & docker compose exec -T backend uv run mock-data on @ForwardedArgs
    if ($LASTEXITCODE -ne 0) {
        Stop-WithError "[FAILED] mockdata-on: The backend dataset was not created. Nothing was changed on the desktop."
    }
    $backend = ConvertFrom-CommandOutput $backendOutput

    $bundleInContainer = [string]$backend.bundlePath
    if (-not $bundleInContainer.StartsWith("/app/")) {
        Stop-WithError "[FAILED] mockdata-on: The desktop bundle was written to $bundleInContainer, outside the backend-tanaw folder that Docker shares with this computer."
    }
    $relativeBundle = $bundleInContainer.Substring(5).Replace("/", [IO.Path]::DirectorySeparatorChar)
    $bundle = Join-Path $BackendRoot $relativeBundle
    if (-not (Test-Path -LiteralPath $bundle -PathType Leaf)) {
        Stop-WithError "[FAILED] mockdata-on: The backend dataset is in place, but the desktop bundle is missing at $bundle. Check that Docker mounts backend-tanaw at /app, then run .\scripts\mockdata-on.ps1 again."
    }

    Write-Host "Loading the desktop enterprise's local data (this takes about half a minute)..."
    $desktopOutput = & $Npm --prefix $DesktopRoot run mock-data -- seed --bundle $bundle
    if ($LASTEXITCODE -ne 0) {
        # The output was captured for its JSON summary; show it so the error is visible.
        $desktopOutput | ForEach-Object { [Console]::Error.WriteLine("$_") }
        Stop-WithError "[FAILED] mockdata-on: The backend dataset is in place, but the desktop data was not loaded. Fix the problem above and run .\scripts\mockdata-on.ps1 again."
    }
    $desktop = ConvertFrom-CommandOutput $desktopOutput

    & docker compose exec -d backend uv run mock-data feed
    if ($LASTEXITCODE -ne 0) {
        Stop-WithError "[FAILED] mockdata-on: The data is loaded, but live check-ins could not be started. Run: docker compose exec -d backend uv run mock-data feed"
    }
} finally {
    Pop-Location
}

$signIn = $backend.desktopSignIn
$months = $backend.desktopMonths
Write-Host ""
Write-Host "[SUCCESS] mockdata-on: Backend and desktop data loaded; live check-ins started."
Write-Host ""
Write-Host "Data range: $($backend.range.start) to $($backend.range.end) (generated $($backend.generatedAt))"
Write-Host ""
Write-Host "Desktop sign-in ($($signIn.enterpriseName))"
$desktopUsername = if ($signIn.username) { $signIn.username } else { $signIn.email }
Write-Host "  Username:       $desktopUsername"
Write-Host "  Enterprise ID:  $($signIn.enterpriseId)"
Write-Host "  Password:       $($signIn.password)"
Write-Host ""
Write-Host "Enterprise accounts (all use the password above):"
foreach ($item in @($backend.enterprises)) {
    Write-Host ("  {0,-34} {1,-38} {2}" -f $item.name, $item.email, $item.enterpriseId)
}
Write-Host ""
$pending = if (@($months.pending).Count -gt 0) { @($months.pending) -join ", " } else { "none" }
$missing = if (@($months.missing).Count -gt 0) { @($months.missing) -join ", " } else { "none" }
Write-Host "Desktop reports: Pending $pending; Missing $missing."
if ($backend.fault) {
    Write-Host "Camera fault: $($backend.fault.enterprise), $($backend.fault.camera) ($($backend.fault.alertCode), $($backend.fault.status))."
}
Write-Host "Reports are reviewed and consolidated as $($backend.preparedBy)."
if ($backend.it) {
    Write-Host "IT requests: $($backend.it.requests) ($($backend.it.openRequests) open, $($backend.it.notPickedUp) not picked up yet)."
    $people = @($backend.it.lguAccounts.PSObject.Properties | ForEach-Object { "$($_.Name) ($($_.Value.Replace('_', ' ')))" }) -join ", "
    Write-Host "LGU colleagues (@lgu-sanpedro.example, same password): $people."
}
Write-Host "Portal: sign in with the existing development accounts (by default it@email.com, admin@email.com and staff@email.com)."
foreach ($warning in @($backend.warnings)) {
    if ($warning) {
        Write-Host "Warning: $warning"
    }
}
Write-Host "Desktop ledger: $($desktop.daysWritten) days ($($desktop.firstDay) to $($desktop.lastDay)), $($desktop.visits) visits, $($desktop.submissions) sent reports, $($desktop.drafts) report drafts."
Write-Host "  Saved in $($desktop.databasePath)"
Write-Host "Live check-ins continue every 30 seconds until .\scripts\mockdata-off.ps1, the next mockdata-on, or a backend restart."
exit 0
