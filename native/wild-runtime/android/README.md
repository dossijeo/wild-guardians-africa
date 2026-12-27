# Android launcher and Play Asset Delivery

This project produces an unsigned release App Bundle for testing the opening
and resource delivery. The Windows runtime still requires a separate Android
port. The launcher exposes a QA flow for menu, campaign and act 2. It stops
at resource readiness. No game code or saves from the desktop build are copied.

## Build

Use JDK 21, Gradle 9.6.0, Android SDK Platform 37.2, Build Tools 37.0.0
and platform-tools. Set ANDROID_HOME to the SDK. The minimum API is 29 and
the target is 37. The provisional application ID can be changed with
`-PwildApplicationId=...`. Play Asset Delivery is the only explicit runtime
library. It brings AndroidX and Kotlin runtime components transitively.
The Activity version constraint allows javac to resolve Play's confirmation
overloads. There are no Kotlin sources or app-level KTX dependencies.

Start in this directory with a fresh, writable work directory outside the
game installation. Set GAME to the root of a finished WRS installation.
The following example uses PowerShell.

```powershell
$work = $env:WORK
$game = $env:GAME
if (!$work -or !$game) { throw 'Set WORK and GAME first' }
$intro = '../opening/Wild_Guardians_Africa_Opening_v3.mp4'
$java = 'app/src/main/java/game/wild'
New-Item -ItemType Directory -Force "$work/classes" | Out-Null
javac --release 17 -encoding UTF-8 -d "$work/classes" "$java/Region.java" "$java/DeliveryPlan.java" tools/Stage.java tools/StageTest.java tools/BundleTest.java
java -cp "$work/classes" game.wild.StageTest "$game"
java -cp "$work/classes" game.wild.Stage "$game" "$intro" "$work/delivery"
gradle "-PwildStaging=$work/delivery" "-PwildOutput=$work/out" :app:bundleRelease
$bundle = "$work/out/app/outputs/bundle/release/app-release.aab"
java -cp "$work/classes" game.wild.BundleTest "$bundle" "$game" "$intro"
java -jar "$env:BUNDLETOOL" validate "--bundle=$bundle"
```

Staging requires a new destination. Keep the inputs and staged assets
read-only during a build. Files on the same volume share storage via hard
links when supported. Stage again in a new directory when the game changes.
Only paths from DeliveryPlan are admitted. The original MP4 with sound goes
in the base module. Its separate desktop video and Opus track are omitted.

## Delivery and handoff

The Java launcher plays the local opening while checking for the menu pack.
The campaign sample adds a biome, culture, actors, soundtrack, tutorial and
the first film. The act 2 sample needs just its own film after that. These
are explicit QA requests. A future Android runtime should supply the active
scene's requirements to DeliveryPlan.request and consume the map in
LauncherActivity.ready. Adapt the sample plan as campaign dependencies change.

Play handles transport and installation. Every start resolves current
locations before asking for a download. Requests show Play's reported size.
Existing transfers are observed again after a restart. No paths persist
across sessions. The Region values expose absolute byte offsets and lengths
in the backing files. WRS reads validate the directory and touch only the
requested range. Never assume that the WRS begins at offset zero.

## Device testing

Use a private debug key for local testing. Keep upload signing and Play
registration separate. With a connected test device, use bundletool
`build-apks --local-testing` and `install-apks` on a fresh install.
Verify the opening with sound, interruption, consent, retry, the menu,
campaign, act 2 and a warm restart offline. Confirm actual download sizes,
cellular consent and app updates through a Play test track before release.
Local testing does not reproduce those Play services.
