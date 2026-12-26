[CmdletBinding()]
param(
 [Parameter(Mandatory=$true)][string]$Executable,
 [Parameter(Mandatory=$true)][string]$Snapshot,
 [Parameter(Mandatory=$true)][string]$Destination,
 [ValidateRange(1,3600)][int]$TimeoutSeconds=180,
 [ValidateRange(250,5000)][int]$IntervalMs=500
)
$ErrorActionPreference='Stop'
if ($Executable -notmatch '^(?:[A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+)' -or $Snapshot -notmatch '^(?:[A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+)' -or $Destination -notmatch '^(?:[A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+)') { throw 'Paths must be absolute' }
$exe=(Resolve-Path -LiteralPath $Executable).ProviderPath
$save=(Resolve-Path -LiteralPath $Snapshot).ProviderPath
if (!(Test-Path -LiteralPath $exe -PathType Leaf) -or !(Test-Path -LiteralPath $save -PathType Leaf)) { throw 'Executable and snapshot must be files' }
$dest=[IO.Path]::GetFullPath($Destination)
if (Test-Path -LiteralPath $dest) { throw 'Destination must not exist' }
[void](New-Item -ItemType Directory -Path $dest)
$profileDir=Join-Path $dest 'profile'; [void](New-Item -ItemType Directory -Path $profileDir)
$dir=[IO.Path]::GetDirectoryName($exe)
$expected=@{}; foreach($name in @('SDL3.dll','mini_racer.dll')) { $file=Join-Path $dir $name; if(!(Test-Path -LiteralPath $file -PathType Leaf)){throw "Missing $name beside executable"}; $expected[$name]=[IO.Path]::GetFullPath($file) }
$start=[Diagnostics.ProcessStartInfo]::new();$start.FileName=$exe;$start.WorkingDirectory=$dir;$start.UseShellExecute=$false;$start.CreateNoWindow=$true
$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
$start.Arguments='--smoke-night "' + $save + '"'
$start.EnvironmentVariables['WG_NATIVE_PROFILE']=$profileDir;$start.EnvironmentVariables['SDL_AUDIO_DRIVER']='dummy';$start.EnvironmentVariables['WG_NATIVE_TUTORIAL']='0'
foreach($key in @('NODE_OPTIONS','NODE_PATH','WG_CAMPAIGN_ENGINE','WG_NATIVE_MOTION_DIR')){[void]$start.EnvironmentVariables.Remove($key)}
$child=[Diagnostics.Process]::new();$child.StartInfo=$start
$rows=[Collections.Generic.List[object]]::new();$moduleSeen=@{};$childNames=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$moduleErrors=[Collections.Generic.List[string]]::new();$childErrors=[Collections.Generic.List[string]]::new();$timedOut=$false;$started=$false;$began=[DateTime]::UtcNow
try {
 if(!$child.Start()){throw 'Could not start child'};$started=$true
 $stdout=$child.StandardOutput.ReadToEndAsync();$stderr=$child.StandardError.ReadToEndAsync()
 $clock=[Diagnostics.Stopwatch]::StartNew()
 while(!$child.HasExited -and $clock.Elapsed.TotalSeconds -lt $TimeoutSeconds){
  $mods=@();$children=@();$moduleError=$null;$childError=$null
  try {$child.Refresh();foreach($m in $child.Modules){$full=[IO.Path]::GetFullPath($m.FileName);$mods+=@{name=$m.ModuleName;path=$full};$moduleSeen[$m.ModuleName]=$full}}
  catch {$moduleError=$_.Exception.Message;$moduleErrors.Add($moduleError)}
  try {foreach($c in @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$($child.Id)" -ErrorAction Stop)){$children+=@{pid=$c.ProcessId;name=$c.Name};[void]$childNames.Add([string]$c.Name)}}
  catch {$childError=$_.Exception.Message;$childErrors.Add($childError)}
  $rows.Add(@{elapsedMs=$clock.ElapsedMilliseconds;state='running';modules=$mods;children=$children;moduleError=$moduleError;childError=$childError})
  Start-Sleep -Milliseconds $IntervalMs
 }
 if(!$child.HasExited){$timedOut=$true;$child.Kill();$child.WaitForExit()}
 $child.WaitForExit();$out=$stdout.GetAwaiter().GetResult();$err=$stderr.GetAwaiter().GetResult()
 [IO.File]::WriteAllText((Join-Path $dest 'stdout.txt'),$out);[IO.File]::WriteAllText((Join-Path $dest 'stderr.txt'),$err)
 $checks=@{};foreach($name in $expected.Keys){$checks[$name]=$moduleSeen.ContainsKey($name) -and [string]::Equals($moduleSeen[$name],$expected[$name],[StringComparison]::OrdinalIgnoreCase)}
 $forbidden=@($moduleSeen.Keys | Where-Object {$_ -match '^(node\.(?:exe|dll)|libnode(?:\.dll)?|wild-v8\.exe)$'})+@($childNames | Where-Object {$_ -match '^(node\.(?:exe|dll)|libnode(?:\.dll)?|wild-v8\.exe)$'})
 $result=@{pid=$child.Id;startedUtc=$began.ToString('o');intervalMs=$IntervalMs;timeoutSeconds=$TimeoutSeconds;timedOut=$timedOut;exitCode=$child.ExitCode;nightEnd=($out -match '(?m)NIGHT_END' -or $err -match '(?m)NIGHT_END');expectedModules=$checks;forbiddenObserved=$forbidden;moduleInspectionErrors=$moduleErrors;childInspectionErrors=$childErrors;samples=$rows}
 $result|ConvertTo-Json -Depth 10|Set-Content -LiteralPath (Join-Path $dest 'observation.json') -Encoding utf8
 if($timedOut -or $child.ExitCode -ne 0 -or !$result.nightEnd -or !$checks['SDL3.dll'] -or !$checks['mini_racer.dll'] -or $forbidden.Count -gt 0 -or $moduleErrors.Count -gt 0 -or $childErrors.Count -gt 0){throw 'Observation failed or is incomplete; see observation.json'}
 Write-Output "Observation passed: $(Join-Path $dest 'observation.json')"
} finally {
 if($started -and !$child.HasExited){$child.Kill();$child.WaitForExit()}
 $child.Dispose()
}
