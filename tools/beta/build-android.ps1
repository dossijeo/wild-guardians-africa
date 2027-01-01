# Build an unsigned distribution bundle. The signing job receives only the bundle.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Work,
    [Parameter(Mandatory)][string]$Game,
    [Parameter(Mandatory)][string]$Astc,
    [Parameter(Mandatory)][string]$SDL,
    [Parameter(Mandatory)][string]$Bundletool,
    [string]$Deps,
    [switch]$Offline,
    [ValidateSet('All','Prepare','Convert','Bundle')][string]$Phase = 'All',
    [ValidateRange(1,8)][int]$Parallel = 3,
    [string]$Python = 'python',
    [string]$Compiler = 'clang++'
)
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path "$PSScriptRoot/../..").Path
$Runtime = "$Root/native/wild-runtime"
$Project = "$Runtime/android"
$Work = [IO.Path]::GetFullPath($Work)
$Game = [IO.Path]::GetFullPath($Game)
$Astc = (Resolve-Path $Astc).Path.Replace('\','/')
$SDL = (Resolve-Path $SDL).Path
$Bundletool = (Resolve-Path $Bundletool).Path
$Gradle = (Get-Command 'gradle.bat' -CommandType Application | Select-Object -First 1).Source
$Tools = "$env:ANDROID_HOME/cmake/3.31.6/bin"
$cmake = "$Tools/cmake.exe"
$env:CMAKE_BUILD_PARALLEL_LEVEL = "$Parallel"
$env:WILD_ACTOR_DETAIL = '1'
function Invoke-Verified([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program exited with $LASTEXITCODE" }
}
if ($Phase -in 'All','Prepare') {
    $Cxx = (Get-Command $Compiler -CommandType Application | Select-Object -First 1).Source
    $Python = (Get-Command $Python -CommandType Application | Select-Object -First 1).Source
    $configure = @('-G','Ninja',"-DCMAKE_MAKE_PROGRAM=$Tools/ninja.exe")
    Invoke-Verified $cmake (@('-S',$Runtime,'-B',"$Work/data",'-DWILD_PORTABLE_DATA_ONLY=ON',
        "-DWILD_ASSET_ROOT=$Root","-DPython3_EXECUTABLE=$Python") + $configure)
    Invoke-Verified $cmake @('--build',"$Work/data",'--target','wild-engine-data')
    Invoke-Verified $cmake (@('-S',"$Project/astc",'-B',"$Work/codec", "-DCMAKE_CXX_COMPILER=$Cxx",
        "-DWILD_ASTC=$Astc",'-DCMAKE_BUILD_TYPE=Release') + $configure)
    Invoke-Verified $cmake @('--build',"$Work/codec",'--target','wild-astc-pack','wild-astc-test')
    Invoke-Verified "$Tools/ctest.exe" @('--test-dir',"$Work/codec",'--no-tests=error','--output-on-failure')
}
if ($Phase -in 'All','Convert') {
    if (Test-Path "$Work/assets") { throw 'Choose a new Android work directory' }
    Invoke-Verified node @("$Project/astc/build.cjs",$Root,$Game,$Work,"$Work/codec/wild-astc-pack.exe","$Astc/LICENSE.txt")
}
if ($Phase -in 'All','Bundle') {
    $Assets = "$Work/assets"
    $Intro = "$Runtime/opening/Wild_Guardians_Africa_Opening_v3.mp4"
    $classes = "$Work/classes"
    $java = "$Project/app/src/main/java/game/wild"
    [void][IO.Directory]::CreateDirectory($classes)
    Invoke-Verified javac @('--release','17','-encoding','UTF-8','-d',$classes,"$java/Region.java",
        "$java/DeliveryPlan.java","$Project/tools/Stage.java","$Project/tools/StageTest.java","$Project/tools/BundleTest.java")
    Invoke-Verified java @('-cp',$classes,'game.wild.StageTest',$Assets)
    Invoke-Verified java @('-cp',$classes,'game.wild.Stage',$Assets,$Intro,"$Work/delivery","$SDL/LICENSE.txt")
    $dxc = (Get-Command dxc.exe -CommandType Application | Select-Object -First 1).Source
    $props = @('--no-daemon','--console=plain',"--max-workers=$Parallel", '--project-cache-dir',"$Work/gradle-project",
        "-PwildStaging=$Work/delivery","-PwildOutput=$Work/out","-PwildEngineData=$Work/data/generated",
        "-PwildAstc=$Astc","-PwildSdl=$SDL/SDL3-3.4.22.aar","-PwildDxc=$dxc")
    if ($Deps) {
        $Deps = (Resolve-Path $Deps).Path
        $props += @("-PwildOgg=$Deps/libogg-1.3.6","-PwildOpus=$Deps/opus-1.6.1","-PwildOpusfile=$Deps/opusfile-0.12",
            "-PwildJson=$Deps/android/json","-PwildMeshoptimizer=$Deps/meshoptimizer-1.3")
    }
    if ($Offline) { $props += '--offline' }
    Push-Location $Project
    try { Invoke-Verified $Gradle ($props + ':app:bundleRelease') } finally { Pop-Location }
    $bundle = "$Work/out/app/outputs/bundle/release/app-release.aab"
    Invoke-Verified java @('-cp',$classes,'game.wild.BundleTest',$bundle,$Assets,$Intro)
    Invoke-Verified java @('-jar',$Bundletool,'validate',"--bundle=$bundle")
    foreach ($item in @{package='com.wildguardians.africa';versionCode='10';versionName='0.2.0'}.GetEnumerator()) {
        $attr = if ($item.Key -eq 'package') {'package'} else {"android:$($item.Key)"}
        $value = & java -jar $Bundletool dump manifest "--bundle=$bundle" "--xpath=/manifest/@$attr"
        if ($LASTEXITCODE -ne 0 -or "$value".Trim() -ne $item.Value) { throw "Unexpected $attr in bundle" }
        Write-Host "$attr = $value"
    }
    Copy-Item -LiteralPath $bundle -Destination "$Work/unsigned.aab"
}
