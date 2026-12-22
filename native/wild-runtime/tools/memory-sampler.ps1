[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][ValidateRange(1,2147483647)][int]$TargetPid,
    [Parameter(Mandatory=$true)][string]$CsvPath,
    [ValidateRange(1,86400)][int]$Seconds = 600,
    [ValidateRange(100,60000)][int]$IntervalMs = 500
)
$ErrorActionPreference = 'Stop'
$root = Get-CimInstance Win32_Process -Filter "ProcessId=$TargetPid"
if (-not $root) { throw "PID $TargetPid no existe" }
$rootCreated = $root.CreationDate.ToUniversalTime().ToString('o')
$fullPath = [System.IO.Path]::GetFullPath($CsvPath)
$stream = [System.IO.File]::Open($fullPath, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::Read)
$writer = [System.IO.StreamWriter]::new($stream, [System.Text.UTF8Encoding]::new($false))
$writer.AutoFlush = $true
$clock = [System.Diagnostics.Stopwatch]::StartNew()
$tracked = @{}
$warned = @{}
$stopReason = 'unavailable'
function EmitRow([string]$event, [string]$role, [int]$procId, [string]$created, $entry, $memory) {
    $currentPrivate = ''; $currentResident = ''
    if ($memory) { $currentPrivate = [string]$memory.PrivateMemorySize64; $currentResident = [string]$memory.WorkingSet64 }
    $writer.WriteLine(('{0},{1},{2},{3},{4},{5},{6},{7},{8},{9}' -f
        [DateTime]::UtcNow.ToString('o'),$clock.ElapsedMilliseconds,$event,$role,$procId,$created,
        $currentPrivate,$currentResident,$entry.maxPrivate,$entry.maxResident))
}
function Sample([string]$role, $info) {
    $id = [int]$info.ProcessId
    $created = $info.CreationDate.ToUniversalTime().ToString('o')
    $key = "$role/$id/$created"
    $process = Get-Process -Id $id -ErrorAction SilentlyContinue
    if (-not $process) { return $null }
    try {
        # CIM represents creation time to microseconds; Get-Process keeps 100 ns ticks.
        if ([Math]::Abs(($process.StartTime.ToUniversalTime() - $info.CreationDate.ToUniversalTime()).Ticks) -ge 10) { return $null }
        $private = [long]$process.PrivateMemorySize64
        $resident = [long]$process.WorkingSet64
        $kind = 'sample'
        if (-not $tracked.ContainsKey($key)) {
            $tracked[$key] = @{id=$id; role=$role; created=$created; maxPrivate=0L; maxResident=0L}
            $kind = 'enter'
        }
        $entry = $tracked[$key]
        $entry.maxPrivate = [Math]::Max([long]$entry.maxPrivate, $private)
        $entry.maxResident = [Math]::Max([long]$entry.maxResident, $resident)
        EmitRow $kind $role $id $created $entry $process
        return $key
    } finally { $process.Dispose() }
}
try {
    $writer.WriteLine('utc,elapsed_ms,event,role,pid,creation_utc,private_bytes,resident_bytes,max_private_bytes,max_resident_bytes')
    while ($clock.Elapsed.TotalSeconds -lt $Seconds) {
        $current = Get-CimInstance Win32_Process -Filter "ProcessId=$TargetPid"
        if (-not $current) { $stopReason = 'root-exit'; break }
        if ($current.CreationDate.ToUniversalTime().ToString('o') -ne $rootCreated) { $stopReason = 'root-replaced'; break }
        $seen = @{}
        $rootKey = Sample 'game' $current
        if (-not $rootKey) { break }
        $seen[$rootKey] = $true
        $children = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$TargetPid")
        foreach ($child in $children) {
            if ($child.Name -ine 'node.exe') { continue }
            if ($null -eq $child.CommandLine) {
                if (-not $warned.ContainsKey([int]$child.ProcessId)) {
                    [Console]::Error.WriteLine("No se pudo leer CommandLine del hijo node PID $($child.ProcessId); identificación incompleta")
                    $warned[[int]$child.ProcessId] = $true
                }
                # Do not report a known child as exited merely because its command line is unavailable.
                $unknownKey = 'campaign/{0}/{1}' -f $child.ProcessId,$child.CreationDate.ToUniversalTime().ToString('o')
                if ($tracked.ContainsKey($unknownKey)) { $seen[$unknownKey] = $true }
                continue
            }
            if ($child.CommandLine -notmatch '(?i)(?:^|\s)(?:"[^"]*[\\/]campaign\.cjs"|[^\s"]*[\\/]campaign\.cjs)(?=\s|$)') { continue }
            $key = Sample 'campaign' $child
            if ($key) { $seen[$key] = $true }
        }
        foreach ($key in @($tracked.Keys)) {
            if (-not $seen.ContainsKey($key)) {
                $entry = $tracked[$key]; EmitRow 'exit' $entry.role $entry.id $entry.created $entry $null
                $tracked.Remove($key)
            }
        }
        $remaining = $Seconds * 1000 - $clock.ElapsedMilliseconds
        if ($remaining -le 0) { break }
        Start-Sleep -Milliseconds ([int][Math]::Min($IntervalMs, $remaining))
    }
    foreach ($key in @($tracked.Keys)) {
        $entry = $tracked[$key]
        # A duration limit is not evidence that a process exited.
        $kind = if ($clock.Elapsed.TotalSeconds -ge $Seconds) { 'limit' }
                elseif ($entry.role -eq 'game' -and $stopReason -in @('root-exit', 'root-replaced')) { 'exit' }
                else { 'unobserved' }
        EmitRow $kind $entry.role $entry.id $entry.created $entry $null
    }
} finally { $writer.Dispose() }
