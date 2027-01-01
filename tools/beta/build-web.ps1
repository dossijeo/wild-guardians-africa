#requires -Version 7.3
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$NativeBuild,
    [Parameter(Mandatory)][string]$Runtime,
    [Parameter(Mandatory)][string]$SdlInclude,
    [Parameter(Mandatory)][string]$JsonDir,
    [Parameter(Mandatory)][string]$Output,
    [Parameter(Mandatory)][string]$Tools,
    [ValidateRange(1,16)][int]$Jobs = 2,
    [string]$Meshoptimizer,
    [string]$Emsdk
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$src = (Resolve-Path "$PSScriptRoot/../../native/wild-runtime").Path
$NativeBuild = (Resolve-Path -LiteralPath $NativeBuild).Path
$Runtime = (Resolve-Path -LiteralPath $Runtime).Path
$SdlInclude = (Resolve-Path -LiteralPath $SdlInclude).Path
$JsonDir = (Resolve-Path -LiteralPath $JsonDir).Path
$Output = [IO.Path]::GetFullPath($Output, $PWD.Path)
$Tools = [IO.Path]::GetFullPath($Tools, $PWD.Path)
$node = (Get-Command node.exe).Source
$cmake = (Get-Command cmake.exe).Source
Get-Command ninja.exe | Out-Null
if (Test-Path -LiteralPath $Output) { throw "Use a fresh output directory: $Output" }
foreach ($file in @("$NativeBuild/generated/balance.json","$NativeBuild/generated/world-sites.h",
        "$SdlInclude/SDL3/SDL_gpu.h","$JsonDir/json.hpp")) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing native input: $file" }
}

# Fetch only versioned programs. All game data comes from this checkout and its host build.
function Expand-WildWebTool([string]$Name,[string]$URL,[string]$Sha,[string[]]$Entries) {
    $archive = "$Tools/$Name.archive"
    New-Item -ItemType Directory -Path "$Tools/$Name" | Out-Null
    Invoke-WebRequest -Uri $URL -OutFile $archive
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $Sha) {
        throw "$Name failed SHA-256 verification"
    }
    & tar.exe -xf $archive -C "$Tools/$Name" @Entries
}

$useLocalSdk = [bool]$Emsdk
if ($useLocalSdk) { $Emsdk = (Resolve-Path -LiteralPath $Emsdk).Path }
else { $Emsdk = "$Tools/emsdk" }
if (!(Test-Path -LiteralPath $Tools)) {
    $ProgressPreference = 'SilentlyContinue'
    $dawn = 'Dawn-2dbf4a96a139011949c7c57d096c4302482131f5-windows-latest-Release'
    Expand-WildWebTool 'tint' "https://github.com/google/dawn/releases/download/v20261225.195847/$dawn.tar.gz" 'a986598d238df113ccbce2101ba32a7106398a98bcecb7457f4e4f05bf127359' @('--strip-components=2',"$dawn/bin/tint.exe")
    Expand-WildWebTool 'dxc' 'https://github.com/microsoft/DirectXShaderCompiler/releases/download/v1.9.2602/dxc_2026_02_20.zip' 'a1e89031421cf3c1fca6627766ab3020ca4f962ac7e2caa7fab2b33a8436151e' @('bin/x64')
    if (!$useLocalSdk) {
        Expand-WildWebTool 'emsdk' 'https://codeload.github.com/emscripten-core/emsdk/tar.gz/d7b4130688bfa348392b921ab04015aa15c4f154' '91a27c37ee08094a7bb4322d968526d2106104e74a62ef329c50d5d725edbfb4' @('--strip-components=1')
        & "$emsdk/emsdk.bat" install 3.1.64
        & "$emsdk/emsdk.bat" activate 3.1.64
    }
}
if ((Get-Content -LiteralPath "$emsdk/upstream/emscripten/emscripten-version.txt" -Raw).Trim() -ne '"3.1.64"') {
    throw 'The WebGPU API in this build requires Emscripten 3.1.64'
}
$work = "$Output/work"
New-Item -ItemType Directory -Path $work | Out-Null
$env:EM_CONFIG = "$emsdk/.emscripten"
$env:EMCC_CORES = "$Jobs"
$env:BINARYEN_CORES = "$Jobs"
$py = "$emsdk/python/3.13.3_64bit/python.exe"
$env:EMSDK_PYTHON = $py
# pack-hud resolves meshoptimizer relative to the generated art directory,
# which can live outside the checkout on the Windows runner.
$env:NODE_PATH = (Resolve-Path "$src/../../node_modules").Path
$env:PATH = "$emsdk/upstream/emscripten;$emsdk/upstream/bin;$emsdk/python/3.13.3_64bit;$env:PATH"
$emcmake = "$emsdk/upstream/emscripten/emcmake.py"
$common = @('-G','Ninja','-DCMAKE_BUILD_TYPE=Release',"-DWILD_JSON_DIR=$JsonDir","-DWILD_NODE=$node")

& $cmake -S "$src/shaders" -B "$work/shaders" -G Ninja -DWILD_SHADER_FORMATS=WGSL "-DWILD_WGSL_DXC=$Tools/dxc/bin/x64/dxc.exe" "-DWILD_TINT=$Tools/tint/tint.exe"
& $cmake --build "$work/shaders" --parallel $Jobs --target wild-shaders-geometry wild-shaders-world wild-shaders-vortex wild-shaders-ui wild-shaders-loading
& $py $emcmake $cmake -S "$src/campaign-physics" -B "$work/rules" @common -DWILD_CPP_WORKER=ON "-DWILD_GENERATED_DIR=$NativeBuild"
& $cmake --build "$work/rules" --parallel $Jobs --target wild-native-worker

foreach ($file in @('wild-ui.wgu','world/actors/guardian.wgf','media/timeline.wgm')) {
    if (!(Test-Path -LiteralPath "$Runtime/$file" -PathType Leaf)) { throw "Missing runtime file: $file" }
}
$extra = @()
if ($Meshoptimizer) {
    $extra += "-DFETCHCONTENT_SOURCE_DIR_MESHOPTIMIZER=$((Resolve-Path -LiteralPath $Meshoptimizer).Path)"
}
& $py $emcmake $cmake -S "$src/webgpu" -B "$work/graphics" @common @extra -DWILD_WEB_PROBE=OFF -DWILD_GEOMETRY_GPU=OFF `
    "-DWILD_RULES_DIR=$NativeBuild/generated" "-DWILD_ACTIONS_DIR=$NativeBuild" "-DWILD_SDL_INCLUDE=$SdlInclude" `
    "-DWILD_WGSL_DIR=$work/shaders/generated" "-DWILD_UI_ATLAS=$Runtime/wild-ui.wgu"
& $cmake --build "$work/graphics" --parallel $Jobs --target wild-webgpu
& $py -I "$PSScriptRoot/web-zip-test.py"
& $node "$PSScriptRoot/web-pack.cjs" "$work/graphics" "$Runtime" "$work/rules/native-worker" "$work/site"
$env:WILD_GRAPHICS_DIR = "$work/graphics"
$env:WILD_WEB_MUSIC_DIR = "$work/site/score"
$env:WILD_TUTORIAL_DIR = "$work/site/tutorial"
$tests = Get-ChildItem -LiteralPath "$src/webgpu" -Filter '*-test.mjs' -File | Sort-Object Name | Select-Object -ExpandProperty FullName
& $node --test --test-concurrency=1 "$PSScriptRoot/web-test.cjs" "$src/webgpu/stage-play-test.cjs" @tests
& $py -I "$PSScriptRoot/web-zip.py" $Output
