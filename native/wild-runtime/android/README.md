# Wild Engine on Android

For a release candidate, follow the [beta build guide](../../../beta/compilacion.md).
The [beta workflow](../../../.github/workflows/beta.yml) uses DXC, generates the
release assets from the desktop archive of the same revision, and signs the
bundle in a separate job on manual runs from main. The development commands
below produce an unsigned bundle.

The launcher starts the shared C++ totem and menu directly in SDL3 Vulkan.
Foundation ships at install time. After the menu is ready, the launcher
waits 600 ms and checks for missing campaign, labs, guardian and worker
packs on validated unmetered Wi-Fi. Only packs Play reports as uninstalled
are eligible. The menu never shows a download or consent dialog. Losing
Wi-Fi or leaving the app cancels speculative work while the menu owns it.
Selecting a campaign hands delivery to the normal progress and repair path.

Only confirming a new site starts the
local opening. Java presents it over SDL while Play delivers missing assets
and C++ prepares the scene. Missing packs are requested automatically.
Continue, library and chapter loads use the same path without the opening.

If Play reports an installed pack but an expected file is confirmed missing
from its extracted directory, the launcher requests one replacement per
pack per load. The same limit applies to a truncated archive. Foundation
and files inside APKs are excluded. During a film request, only the new
film pack can be replaced. If the directory is unavailable, the file status
is uncertain or the replacement fails, the player can choose Retry.

Play handles mandatory consent and can wait for Wi-Fi. After playback or
Skip, the first ready frame replaces the video. Back returns to the menu. The sky transition,
terrain, village, virtual geometry, UI and touch controls use the shared C++
implementation. The Android session uses the regular WorldView, tutorial and save slots.
LocalTransport runs the portable C++ NativeSession on a dedicated thread.
The regular session owner consumes its WGP1 replies. Java handles the Android
activity, opening, document picker and asset delivery. The AAB contains no
campaign scripts or WASM runtime.

The Android build uses the common campaign rules for hiring, field
work, delivery, shelters, combat, walls, repairs and dawn. The renderer
displays the resulting scene and sends player commands to that session.
The same gate simulation controls passage and leaf movement on every platform.
The [validation log](../../../beta/validacion.md) separates device tests from
the closed track delivery checks.

The tutorial binds the facial bank to the Android guardian model. The ASTC
converter regenerates guardian.wgf from the source cues after producing
guardian.wga and checks both languages, facial targets and gesture timing.
The Android loader computes the model SHA-256 with the platform MessageDigest
API at load time. Copying a desktop facial bank into an Android archive leaves
it bound to a different texture payload and is rejected.

Use native test saves. A save captures current positions, task owners,
carried or dropped goods, active casts and unfinished actions. A version 2
encounter adds the committed destinations of the live wave. The spatial
owner builds fresh routes and reservations from those positions. No earlier
command runs on load. The importer rejects version 1 raid journals and
legacy V8 campaigns. Imports are staged until the native session accepts
the snapshot. Rejected imports do not create a visible slot. See [campaign snapshots](../campaign/PERSISTENCE.md).

The minimum Android API is 29, the target is 37 and the app requires Vulkan.
The default ABIs are arm64-v8a and x86_64. The beta application ID is
`com.wildguardians.africa`. For an isolated lab build, override it with
`-PwildApplicationId=com.wildguardians.africa.lab`. Use a new `-PwildVersionCode=...` when updating a local test
installation after changing any on-demand asset. Play Asset Delivery can reuse
previously downloaded packs with the same version code. Keep the upload key out of the Gradle project.

## Build inputs

Use JDK 21, Gradle 9.6.0, Android SDK Platform 37.2, Build Tools 37.0.0,
platform-tools, NDK 29.0.14206865 and SDK CMake 3.31.6. Set ANDROID_HOME
and use the SDK CMake and Ninja on PATH. The official SDL3 3.4.22 Android
release ZIP contains an AAR, the Java SDLActivity and the SDL license.
Use a host build of SDL_shadercross on PATH to generate SPIR-V from the
shared HLSL during the native build. No shader compiler runs on the phone.
Play Asset Delivery brings AndroidX and Kotlin runtime components transitively.
The Activity version constraint allows Java to resolve both Play confirmation
overloads. There are no Kotlin sources or app-level KTX dependencies.

Generate the campaign and terrain headers with the shared CMake data target
and Python 3.8 or later. Motion header generation and asset conversion use Node and the artwork
dependencies on the build host. The game runs the C++ campaign directly.

## Android texture layout

Only Android staging uses ASTC LDR. The menu, UI atlas and lab scenes use
4×4 blocks. Actor images use 5×5, and biome, village, sky and water images
use 6×6. The WRS keys and all geometry stay unchanged. World atlases carry
an AS6M or AS4M header, followed by the source digest and ordered mips.
The Android versions of WGN2 and WGUI use version 3. Sky and water files
keep their logical resource names. Cinematic PNG layers remain inputs to the
CPU compositor, and video, runtime render targets and saves are unchanged.
Generate into a fresh staging directory with matching versions of the game
and its original art. Keep the desktop WRS files as read-only inputs.

## Reproduce the bundle

Run in this directory with these environment variables set.

- WORK points to a new writable directory outside the game installation.
- GAME is a WRS installation with motion data, content tables and licenses. The allowlist excludes
  player profiles, Windows libraries and desktop programs.
- ASSET_ROOT points to the game repository with public, content and src.
- SDL_ANDROID points to the unpacked official Android SDL release.
- ASTC_SOURCE points to the extracted [Arm astc-encoder 5.7.1](https://github.com/ARM-software/astc-encoder/releases/tag/5.7.1)
  sources with Source/astcenc.h and LICENSE.txt. The host builds the encoder.
  Android statically links only the decoder, used for unsupported GPU formats
  and small CPU samples for facial markings. The Apache 2.0 license ships in the bundle.
- BUNDLETOOL points to the bundletool JAR.

```powershell
$work = $env:WORK
$game = $env:GAME
$sdl = $env:SDL_ANDROID
if (!$work -or !$game -or !$sdl -or !$env:ASSET_ROOT -or !$env:ASTC_SOURCE) { throw 'Set the build inputs first' }
$intro = '../opening/Wild_Guardians_Africa_Opening_v3.mp4'
$java = 'app/src/main/java/game/wild'
New-Item -ItemType Directory -Force "$work/classes" | Out-Null
cmake -S .. -B "$work/data" -G Ninja -DWILD_PORTABLE_DATA_ONLY=ON "-DWILD_ASSET_ROOT=$env:ASSET_ROOT"
cmake --build "$work/data" --target wild-engine-data
cmake -S astc -B "$work/codec" -G Ninja "-DWILD_ASTC=$env:ASTC_SOURCE" -DCMAKE_BUILD_TYPE=Release
cmake --build "$work/codec" --target wild-astc-pack wild-astc-test
ctest --test-dir "$work/codec" --output-on-failure
if ($LASTEXITCODE) { throw 'Android codec checks failed' }
$exe = if ($IsWindows -or $env:OS -eq 'Windows_NT') { 'wild-astc-pack.exe' } else { 'wild-astc-pack' }
node astc/build.cjs $env:ASSET_ROOT $game $work "$work/codec/$exe" "$env:ASTC_SOURCE/LICENSE.txt"
if ($LASTEXITCODE) { throw 'Android asset preparation failed' }
$game = "$work/assets"
javac --release 17 -encoding UTF-8 -d "$work/classes" "$java/Region.java" "$java/DeliveryPlan.java" tools/Stage.java tools/StageTest.java tools/BundleTest.java
java -cp "$work/classes" game.wild.StageTest "$game"
java -cp "$work/classes" game.wild.Stage "$game" "$intro" "$work/delivery" "$sdl/LICENSE.txt"
$native = @(
    "-PwildStaging=$work/delivery", "-PwildOutput=$work/out",
    "-PwildAstc=$env:ASTC_SOURCE",
    "-PwildEngineData=$work/data/generated",
    "-PwildSdl=$sdl/SDL3-3.4.22.aar",
    "-PwildShadercross=$((Get-Command shadercross).Source)"
)
gradle @native :app:bundleRelease
$bundle = "$work/out/app/outputs/bundle/release/app-release.aab"
java -cp "$work/classes" game.wild.BundleTest "$bundle" "$game" "$intro"
java -jar "$env:BUNDLETOOL" validate "--bundle=$bundle"
```

For offline dependency resolution, supply `-PwildJson` with the pinned
json.hpp and json-license.txt, and `-PwildMeshoptimizer` with meshoptimizer
1.3 source including demo/clusterlod.h. Supply the extracted Ogg 1.3.6,
Opus 1.6.1 and opusfile 0.12 sources with `-PwildOgg`, `-PwildOpus` and
`-PwildOpusfile` for offline audio builds. Use `-PwildAbis=arm64-v8a` for
a single-ABI development build. Keep inputs and staged assets read-only.
Stage uses hard links on the same volume where available. Always stage
into a new destination if the installation changes.

## Native resource and activity lifetime

The base contains the original MP4 with sound. The separate desktop video and
Opus track are omitted. Each scene needs foundation, campaign, labs (shared
crops and props), its biome and culture, the ten actors and tutorial.
Selecting Continue loads the saved site without starting the opening.
The system document picker grants temporary read access to one selected
file. The import worker stages up to 64 MiB in the private cache. The
desktop profile reader validates it and rejects a conflicting slot before
the selected village is loaded. Closing the picker leaves slots unchanged.

Credits and both font licenses are part of the installation. Gallery pages
reuse the menu assets. Opening the crop, bastion or destruction laboratory
requires only the shared labs pack. Lab scenes and settings use app-private
storage. The cinema lists the acts unlocked in local campaigns.
The install-time package includes the menu score, sound effects and cinematic
timeline. Each act is requested separately on playback. With music enabled,
the two banks of the gameplay score are loaded together so a new day does
not interrupt play. Play manages installation and reports the size
before fetch. After a restart the launcher observes existing transfers.

LauncherActivity resolves the installation on SDLThread before opening
the menu. A worker resolves the selected delivery plan. SDL receives logical
name, physical path, offset and length through the same parser in both cases. A C++ mount validates the ranges and exposes existing WRS
readers to them. WVG jobs retain absolute offsets even when the WRS begins
inside a larger file. No archive is unpacked by game code. The render loop
handles suspend, resume, back, memory pressure and loss of a drawable.
Vulkan devices lacking depth clamping or indirect first-instance can use
depth clipping and relative instance bindings with the same compute shader.

## Testing

Use a private debug key for bundletool local testing. Build an APK set with
`build-apks --local-testing` and use `install-apks` on a dedicated test device.
For each device, generate a separate set with `--output-format=DIRECTORY`,
`--device-spec=<json>` and `--local-testing`. Run the following check on the host
with APK_SET pointing at that directory. It verifies the SDK range, that
foundation is installed with the app, that the other packs are on demand,
and that every asset in the APK slices is stored and byte-identical to the
corresponding bundle entry.

```powershell
$cp = "$work/classes" + [IO.Path]::PathSeparator + $env:BUNDLETOOL
javac --release 17 -encoding UTF-8 -cp $cp -d "$work/classes" tools/delivery/DeliveryTest.java
java -cp $cp game.wild.DeliveryTest "$bundle" "$env:APK_SET"
```

On an emulator, enable session diagnostics with the Android log property
`log.tag.WildCampaign=DEBUG` before launch. The diagnostics expose the
current tutorial step and public HUD values without save contents.
With tracing active, set `log.tag.WildTextureRGBA=DEBUG` on the test emulator
and restart to exercise the CPU expansion path. Set it back to `INFO` for
normal GPU selection. Check the linear and sRGB support lines for all three
block sizes. The installed assets are identical in both runs.

For a cross-platform check, import a test save from the desktop C++
session through Continue and the system document picker. Choose a moment
with a strike in flight. Confirm the campaign opens without the opening
movie, the HUD shows the raid and the clock resumes at the saved time.
Save again during combat, return to the menu and load the new slot. Check
the balance, one resolution of the strike and the next hiring prompt.
For a fenced field, verify that a worker crosses the gate and the first
delivery credits the balance once. Only use isolated test profiles.

With diagnostics enabled, each WG_SUBMISSIONS line covers 60 intervals
between SDL submissions at the same resolution. Times are milliseconds.
Acquisition includes waiting for the swapchain, recording includes simulation
presentation and draw preparation, and submission measures the SDL submit
call. All are elapsed host times. Display pacing and GPU execution need
separate tools. WVG counters are sampled at the end of each group. Entering
the background or a non-drawable state resets the interval history.
Check opening sound, interrupted downloads, retry, Skip, the selected
village, pinch, rotation, pan, background/foreground, back, second launch and
offline reuse. Verify Play consent, updates and delivery through a Play test
track before release.

The same portable application builds on desktop with
`-DWILD_VULKAN_RUNTIME=ON`, `-DWILD_ENGINE_DATA=<generated>`, SDL3 and
SDL_shadercross. The executable accepts `--scene <biome> <culture>` and
one `--asset <logical> <absolute-file> <offset> <length>` per asset. For
diagnostics, `--frames 100 --capture <path.bmp>` replays a fixed-step
two-finger camera move. Set WILD_TEST_MINIMAL_VULKAN for the reduced
feature path and WILD_TEST_RGBA to exercise BC7 expansion. The optional capture reads back after the measurement.
The wild-mount-test target takes a new temporary file path. The wild-site-test
target checks all thirty combinations without creating a save.
