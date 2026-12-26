# PowerShell 7. Compare recorded runs without launching either host.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Baseline,
    [Parameter(Mandatory)][string]$Candidate,
    [switch]$CampaignWindow
)
$ErrorActionPreference = 'Stop'
$metrics = 'intervals','p50ms','p95ms','p99ms','maxMs','over33ms','over50ms','combinedMaxPrivateMiB'

function Test-NightNumber($run, [string]$name) {
    $value = $run.$name
    if ($value -isnot [ValueType] -or $value -is [bool] -or
        ![double]::IsFinite([double]$value) -or $value -lt 0) {
        throw "Invalid or missing measurement $name"
    }
    if ($name -in 'intervals','samples','workerSamples','over33ms','over50ms' -and
        [Math]::Truncate([double]$value) -ne $value) {
        throw "Expected an integer count for $name"
    }
}
function Read-NightSummary([string]$file, [string]$hostType) {
    if (![IO.Path]::IsPathFullyQualified($file)) { throw 'Summary path must be absolute' }
    $run = Get-Content -Raw -LiteralPath $file | ConvertFrom-Json
    if ($run.worker -ine $hostType -or $run.exe -isnot [string] -or !$run.exe.Trim() -or
        $run.saveSha256 -notmatch '^[a-f0-9]{64}$' -or $run.resolution -notmatch '^[1-9]\d*x[1-9]\d*$') {
        throw "Invalid run identity for $hostType"
    }
    foreach ($field in ($metrics + @('seconds','samples','workerSamples'))) {
        Test-NightNumber $run $field
    }
    if (!$run.seconds -or !$run.intervals -or !$run.samples -or !$run.combinedMaxPrivateMiB -or
        $run.workerSamples -gt $run.samples -or ($hostType -eq 'node.exe') -ne ($run.workerSamples -gt 0)) {
        throw 'Invalid sampling counts or missing memory measurement'
    }
    # Before process creation and during shutdown only the parent may exist.
    # Require the baseline maximum to be observed with Node present.
    if ($hostType -eq 'node.exe' -and $run.workerSamples -ne $run.samples) {
        Test-NightNumber $run 'pairedMaxPrivateMiB'
        if ($run.pairedMaxPrivateMiB -ne $run.combinedMaxPrivateMiB) {
            throw 'Peak not observed with Node present'
        }
    }
    if ($run.p50ms -gt $run.p95ms -or $run.p95ms -gt $run.p99ms -or $run.p99ms -gt $run.maxMs -or
        $run.over50ms -gt $run.over33ms -or $run.over33ms -gt $run.intervals) {
        throw 'Inconsistent interval statistics'
    }
    return $run
}

$a = Read-NightSummary $Baseline 'node.exe'
$b = Read-NightSummary $Candidate 'in-process'
if ($a.saveSha256 -ne $b.saveSha256 -or $a.resolution -cne $b.resolution) {
    throw 'Snapshot or resolution differs'
}
# Guard against comparing different windows. This is not a performance threshold.
$tolerance = [Math]::Max(1.0, 0.05 * [Math]::Max([double]$a.seconds, [double]$b.seconds))
function Read-NightWindow([string]$file, $run) {
    $log = Get-Content -LiteralPath (Join-Path (Split-Path -Parent $file) 'output.log')
    $begin = @($log -cmatch '^NIGHT_BEGIN ')
    $end = @($log -cmatch '^NIGHT_END ')
    $backend = @($log -cmatch '^backend=.+')
    $gpu = @($log -cmatch '^adapter=.+')
    if ($begin.Count -ne 1 -or $end.Count -ne 1 -or $backend.Count -ne 1 -or $gpu.Count -ne 1) {
        throw 'Missing or ambiguous campaign window'
    }
    if ($begin[0] -cnotmatch '^NIGHT_BEGIN ns=(\d+) (day=(\d+) time=\d+\.\d+ speed=\d+ size=(\d+x\d+))$') {
        throw 'Invalid start'
    }
    $start = [long]$Matches[1]
    $first = $Matches[2]
    $day = [int]$Matches[3]
    if ($Matches[4] -ne $run.resolution) { throw 'Wrong trace size' }
    if ($end[0] -cnotmatch '^NIGHT_END ns=(\d+) (day=(\d+) nights=\d+ time=\d+\.\d+) frames=(\d+) updates=([1-9]\d*)$') {
        throw 'Invalid dawn'
    }
    if ([int]$Matches[3] -ne ($day+1) -or [int]$Matches[4] -ne ($run.intervals+1) -or
        [Math]::Abs((([long]$Matches[1]-$start) / 1e9) - $run.seconds) -gt 1e-6) {
        throw 'Output and measurement differ'
    }
    return "$($backend[0]) $($gpu[0]) $first -> $($Matches[2])"
}
$window = $null
if ($CampaignWindow) {
    # With a fixed simulation workload the elapsed wall time is itself a result.
    $window = Read-NightWindow $Baseline $a
    if ($window -cne (Read-NightWindow $Candidate $b)) { throw 'Campaign windows differ' }
    $tolerance = $null
} elseif ([Math]::Abs($a.seconds - $b.seconds) -gt $tolerance) {
    throw 'Incompatible run durations'
}

$differences = [ordered]@{}
foreach ($field in (@('seconds') + $metrics)) {
    $x = [double]$a.$field
    $y = [double]$b.$field
    $differences[$field] = [ordered]@{
        baseline = $x
        candidate = $y
        delta = $y - $x
        percent = if ($x) { 100 * ($y - $x) / $x } else { $null }
    }
}
[ordered]@{
    snapshotSha256 = $a.saveSha256
    resolution = $a.resolution
    baseline = $a | Select-Object exe,worker,seconds,samples,workerSamples
    candidate = $b | Select-Object exe,worker,seconds,samples,workerSamples
    campaignWindow = $window
    durationToleranceSeconds = $tolerance
    comparisons = $differences
    limitations = @(
        'Private memory is a sampled peak across the full process lifetime. Polling can miss brief peaks.'
        'The baseline sums concurrent application and child samples. The embedded run uses application samples.'
        'Frame intervals cover the playable night. Loads and frame populations can differ.'
    )
} | ConvertTo-Json -Depth 6
