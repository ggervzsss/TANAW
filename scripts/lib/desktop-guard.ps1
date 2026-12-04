# Shared by mockdata-on.ps1 and mockdata-off.ps1: make sure nothing on this computer still holds the
# desktop app's local data before a script replaces or deletes it.
#
# A TANAW ML service that no running app owns (its desktop app crashed, was killed by a test run, or
# lost its terminal to Ctrl+C) is stopped here instead of blocking the script. A running TANAW app,
# or a service someone started by hand in a terminal, is left alone and named in the error.

function Stop-WithError([string]$Message) {
    [Console]::Error.WriteLine($Message)
    exit 1
}

function Get-ProcessRecord([int]$ProcessId) {
    if ($ProcessId -le 0) {
        return $null
    }
    return Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId" -ErrorAction SilentlyContinue
}

function ConvertTo-ComparablePath([string]$Value) {
    if (-not $Value) {
        return ""
    }
    return $Value.Replace("/", "\").ToLowerInvariant()
}

function Get-MlServiceListenerPid([int]$Port) {
    if (-not (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue)) {
        return $null
    }
    $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.LocalAddress -in @("127.0.0.1", "0.0.0.0", "::1", "::") } |
        Select-Object -First 1
    if ($listener) {
        return [int]$listener.OwningProcess
    }
    return $null
}

# Follows the listener up through the processes that make up the service: the interpreter that owns
# the socket, the virtual environment's python.exe launcher above it, and uv when it started them.
# Returns the topmost of those (Top), whether any of them was started from this workspace (FromWorkspace),
# and the live process that started them (Owner), or $null when that process has ended.
function Get-MlServiceTree([int]$ListenerPid, [string]$ServiceRoot) {
    $serviceRoot = ConvertTo-ComparablePath $ServiceRoot
    $fromWorkspace = $false
    $top = $null
    $current = Get-ProcessRecord $ListenerPid
    for ($depth = 0; $current -and $depth -lt 6; $depth++) {
        $commandLine = ConvertTo-ComparablePath $current.CommandLine
        $isServicePart = $commandLine.Contains($serviceRoot) -or ($current.Name -in @("python.exe", "pythonw.exe", "uv.exe"))
        if (-not $isServicePart) {
            break
        }
        if ($commandLine.Contains($serviceRoot)) {
            $fromWorkspace = $true
        }
        $top = $current
        $parent = Get-ProcessRecord ([int]$current.ParentProcessId)
        # Windows reuses process IDs: a "parent" that started after its child is an unrelated process.
        if ($parent -and $parent.CreationDate -and $current.CreationDate -and $parent.CreationDate -gt $current.CreationDate) {
            $parent = $null
        }
        $current = $parent
    }
    return [pscustomobject]@{ Top = $top; FromWorkspace = $fromWorkspace; Owner = $current }
}

function Wait-PortReleased([int]$Port, [int]$TimeoutSeconds) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (-not (Get-MlServiceListenerPid $Port)) {
            return $true
        }
        Start-Sleep -Milliseconds 250
    }
    return -not (Get-MlServiceListenerPid $Port)
}

function Assert-DesktopClosed([string]$DesktopRoot, [int]$MlPort, [string]$Action) {
    if (-not (Get-Command Get-CimInstance -ErrorAction SilentlyContinue)) {
        return
    }
    $normalizedDesktopRoot = ConvertTo-ComparablePath $DesktopRoot
    $runningDesktop = Get-CimInstance Win32_Process -Filter "Name = 'electron.exe'" -ErrorAction SilentlyContinue |
        Where-Object { (ConvertTo-ComparablePath $_.CommandLine).Contains($normalizedDesktopRoot) } |
        Select-Object -First 1
    if ($runningDesktop) {
        Stop-WithError "TANAW is still running (PID $($runningDesktop.ProcessId)). Use the tray menu to Quit TANAW and stop npm run dev with Ctrl+C, then run this again."
    }

    $listenerPid = Get-MlServiceListenerPid $MlPort
    if (-not $listenerPid) {
        return
    }
    $tree = Get-MlServiceTree $listenerPid (Join-Path $DesktopRoot "ml-service")
    if (-not $tree.FromWorkspace) {
        Stop-WithError "Port $MlPort is in use (PID $listenerPid). Stop that process, or quit TANAW, before $Action."
    }
    if ($tree.Owner) {
        Stop-WithError "The TANAW ML service is running on port $MlPort (PID $listenerPid), started by $($tree.Owner.Name) (PID $($tree.Owner.ProcessId)). Stop it there with Ctrl+C, then run this again."
    }

    $topPid = [int]$tree.Top.ProcessId
    Write-Host "Stopping a leftover TANAW ML service (PID $topPid on port $MlPort) whose desktop app has already closed..."
    & taskkill.exe /PID $topPid /T /F *> $null
    if (-not (Wait-PortReleased $MlPort 10)) {
        Stop-WithError "A leftover TANAW ML service (PID $topPid) could not be stopped. End it in Task Manager, then run this again."
    }
}
