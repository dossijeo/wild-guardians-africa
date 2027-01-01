#requires -Version 7.3
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Work,
    [Parameter(Mandatory)][string]$Zip,
    [ValidateRange(1,8)][int]$Parallel = 3
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$Work = [IO.Path]::GetFullPath($Work)
$Root = (Resolve-Path "$PSScriptRoot/../..").Path
$Zip = (Resolve-Path $Zip).Path
if (Test-Path $Work) { throw 'Android build requires a new work directory' }
$Tools = "$Work/tools"
New-Item -ItemType Directory -Path $Tools | Out-Null
function Install-Verified([string]$Uri,[string]$Digest,[string]$Target,[string[]]$Items = @()) {
    $file = "$Tools/" + (Split-Path $Uri -Leaf)
    Invoke-WebRequest $Uri -OutFile $file -MaximumRetryCount 2
    if ((Get-FileHash $file).Hash -ne $Digest) { throw "Digest mismatch for $Uri" }
    if ($Target) {
        New-Item -ItemType Directory -Path "$Tools/$Target" | Out-Null
        tar.exe -xf $file -C "$Tools/$Target" @Items
    }
}
Install-Verified https://github.com/google/bundletool/releases/download/1.18.3/bundletool-all-1.18.3.jar a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29 ''
Install-Verified https://github.com/libsdl-org/SDL/releases/download/release-3.4.22/SDL3-devel-3.4.22-android.zip 803fe14168ce74c638b16a1188d845e893cc52f934795af4cd934861907c3907 sdl
Install-Verified https://codeload.github.com/ARM-software/astc-encoder/zip/refs/tags/5.7.1 7b041edcf14d5b9f912b9054913686605ca74437aa3d06e3de62f82274bbb0a4 astc @('astc-encoder-5.7.1/Source','astc-encoder-5.7.1/LICENSE.txt')
Install-Verified https://services.gradle.org/distributions/gradle-9.6.0-bin.zip bbaeb2fef8710818cf0e261201dab964c572f92b942812df0c3620d62a529a01 gradle
Install-Verified https://github.com/microsoft/DirectXShaderCompiler/releases/download/v1.9.2602/dxc_2026_02_20.zip a1e89031421cf3c1fca6627766ab3020ca4f962ac7e2caa7fab2b33a8436151e dxc @('bin/x64')
Install-Verified https://github.com/mstorsjo/llvm-mingw/releases/download/20261215/llvm-mingw-20261215-ucrt-x86_64.zip 3a8a99a53ba23f48e8f9c41214e3170a97aeb1b0b7d9dd2eb4e2c514669a2797 llvm
$bin = "$Tools/llvm/llvm-mingw-20261215-ucrt-x86_64/bin"
$env:PATH = "$Tools/gradle/gradle-9.6.0/bin;$Tools/dxc/bin/x64;$bin;$env:PATH"
$env:PYTHONUTF8 = '1'
foreach ($dir in @($Root,"$Root/native/wild-runtime")) {
    npm.cmd ci --prefix $dir --include=dev --ignore-scripts --no-fund --no-audit
}
# The same-run desktop ZIP is data only. Do not execute it or stage its DLLs.
[IO.Compression.ZipFile]::ExtractToDirectory($Zip, "$Work/game")
& "$PSScriptRoot/build-android.ps1" -Work "$Work/build" -Game "$Work/game" -Astc "$Tools/astc/astc-encoder-5.7.1" -SDL "$Tools/sdl" -Bundletool "$Tools/bundletool-all-1.18.3.jar" -Parallel $Parallel
