#requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Work,
    [ValidateRange(1,16)][int]$Jobs = 3,
    [string]$Downloads,
    [string]$Python = 'python.exe'
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (!$IsWindows -or !$env:PROCESSOR_ARCHITECTURE.Equals('AMD64')) { throw 'Windows x64 required' }
$Root = (Resolve-Path "$PSScriptRoot/../..").Path
$Work = [IO.Path]::GetFullPath($Work)
$Sdk = "$Work/sdk"
$Build = "$Work/build"
$Stage = "$Work/stage"
$Runtime = "$Root/native/wild-runtime"
$Python = (Get-Command $Python -CommandType Application | Select-Object -First 1).Source

function Invoke-Checked([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)" }
}

function Install-BetaTool([string]$Url, [string]$Hash, [string]$Folder) {
    $Name = Split-Path $Url -Leaf
    $Archive = "$Work/downloads/$Name"
    if ($Downloads -and (Test-Path -LiteralPath "$Downloads/$Name" -PathType Leaf)) {
        $Archive = "$Downloads/$Name"
    } else {
        Invoke-WebRequest -Uri $Url -OutFile $Archive -MaximumRetryCount 2
    }
    $Algorithm = if ($Hash.Length -eq 128) { 'SHA512' } else { 'SHA256' }
    if ((Get-FileHash -LiteralPath $Archive -Algorithm $Algorithm).Hash -ne $Hash) {
        throw "Unexpected digest for $Name"
    }
    New-Item -ItemType Directory -Path "$Sdk/$Folder" | Out-Null
    Invoke-Checked tar.exe @('-xf', $Archive, '-C', "$Sdk/$Folder")
}

foreach ($Dir in @($Build, $Stage, $Sdk, "$Work/dist", "$Work/downloads")) {
    if (Test-Path -LiteralPath $Dir) { throw "Use a fresh work directory. Existing $Dir" }
}
New-Item -ItemType Directory -Path "$Work/downloads", $Sdk | Out-Null
Install-BetaTool 'https://github.com/Kitware/CMake/releases/download/v4.5.2/cmake-4.5.2-windows-x86_64.zip' '146cb18047db605762c0ac1297fc52236d6d03ac0b866a40bbd680534d96d01d' 'cmake'
Install-BetaTool 'https://github.com/ninja-build/ninja/releases/download/v1.13.2/ninja-win.zip' '07fc8261b42b20e71d1720b39068c2e14ffcee6396b76fb7a795fb460b78dc65' 'ninja'
Install-BetaTool 'https://github.com/mstorsjo/llvm-mingw/releases/download/20261215/llvm-mingw-20261215-ucrt-x86_64.zip' '3a8a99a53ba23f48e8f9c41214e3170a97aeb1b0b7d9dd2eb4e2c514669a2797' 'llvm'
Install-BetaTool 'https://github.com/libsdl-org/SDL/releases/download/release-3.4.22/SDL3-devel-3.4.22-mingw.tar.gz' 'ae41d22d9ce52214e9d691415caaa1205d9e3eedd0a903a87b0202dba73975c0' 'sdl'
Install-BetaTool 'https://registry.npmjs.org/@ffmpeg-installer/win32-x64/-/win32-x64-4.1.0.tgz' '0ebb79bb6bf30e720e35fe191242ad1656efc23eab237931c350a4f5fa6e766b606992070f8b9cb160769426415d1c4981747ed88312b62fb8aed3380b8ad782' 'ffmpeg'

$Sdl = "$Sdk/sdl/SDL3-3.4.22"
$Bin = "$Sdk/llvm/llvm-mingw-20261215-ucrt-x86_64/bin"
$Cmake = "$Sdk/cmake/cmake-4.5.2-windows-x86_64/bin"
$env:PATH = "$Cmake;$Sdk/ninja;$Bin;$env:PATH"
$env:WG_FFMPEG = "$Sdk/ffmpeg/package/ffmpeg.exe"
$env:WILD_ANDROID_ASTC = $null
$env:WILD_ACTOR_DIR = $null
$env:WILD_ATLAS_ENCODER = $null
$env:PYTHONUTF8 = '1'
foreach ($Dir in @($Root, $Runtime)) {
    Invoke-Checked npm.cmd @('ci','--prefix',$Dir,'--include=dev','--ignore-scripts','--no-fund','--no-audit')
}
Invoke-Checked "$Cmake/cmake.exe" @(
    '-G','Ninja','-S',$Runtime,'-B',$Build,
    "-DCMAKE_MAKE_PROGRAM=$Sdk/ninja/ninja.exe",
    "-DCMAKE_C_COMPILER=$Bin/clang.exe", "-DCMAKE_CXX_COMPILER=$Bin/clang++.exe",
    "-DSDL3_DIR=$Sdl/x86_64-w64-mingw32/lib/cmake/SDL3", "-DPython3_EXECUTABLE=$Python",
    "-DWILD_ASSET_ROOT=$Root", "-DWILD_CAMPAIGN_APP_DIR=$Stage",
    '-DCMAKE_BUILD_TYPE=Release', '-DCMAKE_EXE_LINKER_FLAGS=-Wl,--no-insert-timestamp',
    '-DWILD_GUARDIAN_FACE_BANK=ON', '-DWILD_WINDOWS_BETA=ON', '-DBUILD_TESTING=ON'
)
Invoke-Checked "$Cmake/cmake.exe" @('--build',$Build,'--parallel',"$Jobs",'--target',
    'wild-campaign-package','wild-menu-test','wild-world-scene-test','wild-resource-test','wild-native-session-test',
    'wild-raid-plan-test','wild-session-owner-test','wild-session-clock-test','wild-recovery-test','wild-animal-draw-test',
    'wild-guardian-facial-pose-test','wild-guardian-face-test','wild-actor-face-test')
Invoke-Checked "$Cmake/ctest.exe" @('--test-dir',$Build,'--output-on-failure','--no-tests=error',
    '-R','^wild-(menu|world-scene|resource|package-host|native-session|raid-plan|session-owner|session-clock|recovery|animal-draw|guardian-facial-pose|guardian-face|actor-face)-test$')
Invoke-Checked $Python @("$PSScriptRoot/test_windows_zip.py")
Invoke-Checked $Python @("$PSScriptRoot/windows_zip.py",$Stage,"$Sdl/LICENSE.txt","$Work/dist")
