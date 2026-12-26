# PowerShell 7 on Windows. The save is imported into a fresh, disposable profile.
param(
    [Parameter(Mandatory)][string]$Executable,
    [Parameter(Mandatory)][string]$Snapshot,
    [Parameter(Mandatory)][string]$Destination
)
$ErrorActionPreference = 'Stop'
$exe = (Resolve-Path -LiteralPath $Executable).Path
$snapshotFile = (Resolve-Path -LiteralPath $Snapshot).Path
$dir = (New-Item -ItemType Directory -Path $Destination).FullName
$config = [Diagnostics.ProcessStartInfo]::new($exe)
$config.UseShellExecute = $false
$config.CreateNoWindow = $true
$config.RedirectStandardOutput = $true
$config.RedirectStandardError = $true
$config.ArgumentList.Add('--smoke-night')
$config.ArgumentList.Add($snapshotFile)
$config.Environment['WG_FRAME_TRACE'] = "$dir/frames.csv"
$config.Environment['SDL_AUDIO_DRIVER'] = 'dummy'
$config.Environment['WG_NATIVE_TUTORIAL'] = '0'
$config.Environment['WG_NATIVE_THREAD_PAUSED'] = '0'
$config.Environment['WG_SESSION_THREAD_CLOCK'] = '0'
$config.Environment['WG_NATIVE_IMPACTS'] = '0'
$watch = [Diagnostics.Stopwatch]::StartNew()
$game = [Diagnostics.Process]::Start($config)
$standard = $game.StandardOutput.ReadToEndAsync()
$errors = $game.StandardError.ReadToEndAsync()
$measurements = [Collections.Generic.List[object]]::new()
$direct = Test-Path -LiteralPath (Join-Path (Split-Path -Parent $exe) 'mini_racer.dll')
$child = $null
try {
    while (!$game.WaitForExit(250)) {
        if ($watch.Elapsed.TotalSeconds -gt 200) { throw 'Campaign timeout' }
        if (!$child -and (!$direct -or $measurements.Count % 12 -eq 0)) {
            $pidGame = $game.Id
            $engine = Get-CimInstance Win32_Process -Filter "ParentProcessId=$pidGame AND (Name='node.exe' OR Name='wild-v8.exe')" |
                Select-Object -First 1
            if ($engine) { $child = Get-Process -Id $engine.ProcessId -ErrorAction SilentlyContinue }
        }
        $game.Refresh()
        if ($child) { $child.Refresh() }
        if ($game.HasExited) { break }
        $hasWorker = $child -and !$child.HasExited
        $measurements.Add([pscustomobject]@{
            ms = $watch.ElapsedMilliseconds
            appResident = $game.WorkingSet64
            appPrivate = $game.PrivateMemorySize64
            workerResident = if ($hasWorker) { $child.WorkingSet64 } else { 0 }
            workerPrivate = if ($hasWorker) { $child.PrivateMemorySize64 } else { 0 }
        })
    }
    $code = $game.ExitCode
} finally {
    if (!$game.HasExited) { $game.Kill($true); $game.WaitForExit() }
    $standard.Result | Set-Content -LiteralPath "$dir/output.log"
    $errors.Result | Set-Content -LiteralPath "$dir/diagnostics.log"
    $measurements | Export-Csv -LiteralPath "$dir/memory.csv"
    if ($child) { $child.Dispose() }
    $game.Dispose()
}
if ($code -or $standard.Result -notmatch 'NIGHT_BEGIN ns=(\d+)') {
    throw "Campaign failed ($code), see $dir"
}
$start = [long]$Matches[1]
if ($standard.Result -notmatch 'NIGHT_END ns=(\d+)') { throw 'No dawn recorded' }
$end = [long]$Matches[1]
$rows = @(Import-Csv -LiteralPath "$dir/frames.csv" | Where-Object {
    [long]$_.end_ns -gt $start -and [long]$_.end_ns -le $end -and $_.scene -eq 2
})
if ($rows.Count -lt 2) { throw 'Missing playable samples' }
foreach ($row in $rows) {
    if ($row.width -ne $rows[0].width -or $row.height -ne $rows[0].height) {
        throw 'Resolution changed during night'
    }
}
$times = @($rows | Select-Object -Skip 1 | ForEach-Object { [double]$_.frame_ns / 1e6 } | Sort-Object)
if ($times[0] -le 0) { throw 'Discontinuous night trace' }
$withChild = @($measurements | Where-Object workerPrivate -gt 0)
if ($direct -and $withChild.Count) { throw 'Unexpected child engine' }
if (!$direct -and !$withChild.Count) { throw 'Missing campaign process samples' }
function Get-MaximumMiB($Values) {
    if ($Values) { [Math]::Round(($Values | Measure-Object -Maximum).Maximum / 1MB, 1) }
}
[pscustomobject]@{
    exe = $exe
    saveSha256 = (Get-FileHash -LiteralPath $snapshotFile).Hash
    resolution = "$($rows[0].width)x$($rows[0].height)"
    seconds = ($end - $start) / 1e9
    intervals = $times.Count
    p50ms = $times[[Math]::Ceiling(.50 * $times.Count)-1]
    p95ms = $times[[Math]::Ceiling(.95 * $times.Count)-1]
    p99ms = $times[[Math]::Ceiling(.99 * $times.Count)-1]
    maxMs = $times[-1]
    over33ms = @($times | Where-Object { $_ -gt (1000/30) }).Count
    over50ms = @($times | Where-Object { $_ -gt 50 }).Count
    samples = $measurements.Count
    worker = if ($direct) { 'in-process' } else { $engine.Name }
    workerSamples = $withChild.Count
    appMaxResidentMiB = Get-MaximumMiB $measurements.appResident
    workerMaxResidentMiB = Get-MaximumMiB $withChild.workerResident
    appMaxPrivateMiB = Get-MaximumMiB $measurements.appPrivate
    workerMaxPrivateMiB = Get-MaximumMiB $withChild.workerPrivate
    # Samples before process creation or during shutdown may contain only
    # the application. Check whether the overall maximum was paired.
    pairedMaxPrivateMiB = Get-MaximumMiB ($withChild | ForEach-Object { $_.appPrivate + $_.workerPrivate })
    combinedMaxPrivateMiB = Get-MaximumMiB ($measurements | ForEach-Object { $_.appPrivate + $_.workerPrivate })
} | ConvertTo-Json | Tee-Object -FilePath "$dir/summary.json"
