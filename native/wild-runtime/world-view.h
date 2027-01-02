#pragma once
#include "resources/sdl-root.h"
#include "resources/layout.h"
#include "campaign-loader.h"
#include "campaign-view.h"
#include "world-controls.h"
#include "ui-space.h"
#include "world-reveal.h"
#include "world-ambient.h"
#include "world-renderer.h"
#include "cast-source.h"
#include "slot-photo.h"
#include "live-world.h"
#ifdef WILD_NATIVE_ANIMALS
#include "motion/animal-draw.h"
#include "animal-presentation.h"
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
#include "motion/campaign-exit-queue.h"
#endif
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
#include "motion/impact-packs.h"
#endif
#endif
#include "tutorial-routing.h"
#include "tutorial-narrator.h"
#ifdef WILD_GAMEPLAY_MUSIC
#include "gameplay-music-presentation.h"
#endif
#include <stdexcept>
#include <chrono>
#include <future>
#include <optional>

class WorldView {
    struct Draft {
        std::unique_ptr<WorldFrame> frame;
        std::shared_ptr<WorldPreparedAssets> assets;
#ifdef WILD_NATIVE_ANIMALS
        std::filesystem::path nativeMotion;
        bool impactPacks = false;
#endif
    };
    BackgroundJob<std::unique_ptr<Draft>> worker;
    std::shared_ptr<std::atomic_bool> loadCancelled;
    std::unique_ptr<WorldFrame> frame, pendingFrame;
    Uint64 uploadStarted = 0, maxPump = 0;
    unsigned uploadPolls = 0;
    WorldControls controls;
    float previousGain=1.f;
#ifdef WILD_CPP_HOST
    using CameraWindow = wild::terrain::CameraWindow;
    using CameraTerrain = wild::terrain::CameraTerrain;
    std::shared_ptr<wild::terrain::CameraRequests> cameraJobs;
    std::shared_ptr<CameraTerrain> remote, candidate;
    std::optional<CameraWindow> requestedWindow;
    std::future<std::shared_ptr<CameraGeometry>> cameraDraft;
    bool cameraFailed = false;
    void cancelWindow() {
        if (cameraJobs) cameraJobs->replace();
        candidate.reset();
        requestedWindow.reset();
        cameraFailed = false;
    }
    void resetCameraTerrain() {
        cancelWindow();
        cameraJobs.reset();
        controls.cameraTerrain(nullptr);
        remote.reset();
    }
    void followCamera() {
        try { pollCamera(); }
        catch (const std::exception &e) {
            cameraFailed = true;
            candidate.reset();
            SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION,"Camera terrain unavailable: %s",e.what());
        }
    }
    void pollCamera() {
        auto *owner = live.cameraWork();
        if (!owner || frame->chunks.size()!=25 || cameraJobs != owner->requests) {
            if (remote) renderer.homeCamera();
            resetCameraTerrain();
            if (!owner || frame->chunks.size()!=25) return;
            cameraJobs = owner->requests;
        }
        const auto &middle = frame->chunks[12];
        const CameraWindow home{middle.cx,middle.cz};
        const auto current = remote ? remote->window : home;
        const auto &cam = controls.camera;
        const auto target = current.next(cam.x,cam.z);
        const bool returning = controls.takeHome() || controls.nearHome() || target==home;
        if (returning || current==target || (requestedWindow && *requestedWindow!=target)) {
            if (requestedWindow) cancelWindow();
        }
        if (returning && remote) {
            renderer.homeCamera();
            controls.cameraTerrain(frame.get());
            remote.reset();
        }
        controls.cameraTerrain(remote ? &remote->frame : frame.get());
        // A cancelled CPU draft is polled to retirement. Never join it in
        // response to a gesture or publish it into the next camera epoch.
        const bool ready = renderer.cameraReady();
        if (cameraDraft.valid()) {
            if (!ready || cameraDraft.wait_for(std::chrono::seconds(0))!=std::future_status::ready) return;
            auto draft = cameraDraft.get();
            if (!candidate) return;
            if (draft && candidate->frame.landscapeRevision == frame->landscapeRevision &&
                renderer.publishCamera(candidate->frame,std::move(draft))) {
                remote = std::move(candidate);
                controls.cameraTerrain(&remote->frame);
                requestedWindow.reset();
            } else {
                candidate.reset();
                cameraFailed = true;
                SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION,"Camera terrain unavailable, keeping current surface");
            }
            return;
        }
        if (!ready || returning || target==current || cameraFailed) return;
        if (!requestedWindow) {
            requestedWindow = target;
            cameraJobs->replace(std::make_shared<CameraTerrain>(target,*frame,remote));
            owner->wake->request();
        }
        candidate = cameraJobs->take(cameraFailed);
        if (!candidate) return;
        cameraDraft = std::async(std::launch::async,[next=candidate]() -> std::shared_ptr<CameraGeometry> {
            try { return WorldRenderer::cameraGeometry(next->frame); }
            catch (...) { return {}; }
        });
    }
#endif
    bool introDrawn = false, sessionTrace = false;
    Uint64 nextTrace = 0;
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
    wild::motion::ImpactPlayback impact;
    bool impactPacks = false;
#endif
    LiveWorld live;
    std::shared_ptr<SlotPhotos> photos, retiredPhotos;
    void photograph(bool initial) {
        auto shot = std::make_unique<SlotPhoto>();
        if (!initial) photos->requested.reset();
        if (renderer.photograph(*shot)) {
            if (initial) photos->confirm(std::move(shot), photos->firstSite);
            else photos->requested = std::move(shot);
        }
        // The reveal can end before a first frame was submitted.
        if (initial && (!shot || ++photos->attempts >= 3)) photos->firstSite.clear();
    }
#ifdef WILD_NATIVE_ANIMALS
    std::filesystem::path nativeMotion;
    wild::motion::AnimalBank animalBank;
    std::unique_ptr<wild::motion::AnimalDraw> animalDraw;
    std::unique_ptr<wild::acting::BeastLinks> beastLinks;
    bool animalWarning = false, firstAnimal = false;
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
    wild::motion::CampaignExitQueue pendingExits_;
#endif
#endif
    BackgroundJob<std::unique_ptr<WorldAmbient>> soundReader;
    std::unique_ptr<WorldAmbient> ambient;
    CampaignView card;
    TutorialRouting tutorial{live.reading};
    std::unique_ptr<TutorialVoice> voice;
    std::unique_ptr<TutorialNarrator> narrator;
    bool suspended = false;
#ifdef WILD_GAMEPLAY_MUSIC
    // Keep the worker alive across world changes. Joining may wait for a decoder.
    std::unique_ptr<GameplayMixQueue> musicQueue;
    std::unique_ptr<GameplayMusicPresentation> music;
    bool musicFailed = false;
    void updateMusic() {
        const auto &h = controls.live;
        const auto &settings = card.graphics;
        auto &facts = live.musicFrame();
        facts.nowMs = SDL_GetTicks();
        facts.completedNights = card.game.nights;
        facts.hiring = h.hiring;
        facts.cinematic = live.moviePending();
        facts.result = h.outcome != 0;
        facts.paused = suspended || card.active || (!facts.result &&
            (h.paused || (!h.hiring && (controls.bloqueaReloj() || live.sessionPaused()))));
        const bool pauseBase = facts.paused || h.hiring || facts.cinematic || facts.result;
        bool accepted = false;
        if (music && !musicFailed && active) {
            try {
                accepted = music->update({h.active && (!live.sessionStopped() || facts.result),
                        settings.musicOn, pauseBase, card.game.day, card.game.time, h.raid, settings.music}, facts);
                if (!accepted) SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Gameplay music: %s", music->error().c_str());
            } catch (const std::exception &e) {
                SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Gameplay music: %s", e.what());
            }
            if (!accepted) {
                musicFailed = true;
                music->leave();
            }
        }
        live.finishMusic(accepted && music->replacesAlert(), accepted && music->replacesRetreat());
    }
#endif
    bool showReading() const {
        return !reveal.moving() && live.reading.view().has_value() && !card.active && !controls.bloqueaReloj();
    }
    WorldReveal reveal;
    bool fieldCameraReady = false;
    float elapsed = 0;
    bool itemsChanged = false;
    uint64_t landscapeRevision = 0;
    wild::render::GuideTravel travel;
    std::vector<WorldEffect> overlay;

  public:
    WorldRenderer renderer;
    void setTutorialDensity(float density) { tutorial.panel().setDensity(density); }
    bool active = false;
    float gardenOpacity() const { return reveal.gardenOpacity(); }
    bool applyPlayOptions(WildMenu &menu) {
        if (!std::exchange(controls.settingsChanged,false)) return false;
        auto &g=card.graphics;
        if (!controls.effectsOn && g.sfx>0) previousGain=g.sfx;
        g.sfx=controls.effectsOn ? (g.sfx>0?g.sfx:previousGain) : 0.f;
        g.musicOn=controls.musicOn;
        g.worldMode=controls.graphicsMode;
        menu.sfx=g.sfx;
        menu.musicOn=g.musicOn;
        menu.worldMode=g.worldMode;
        live.effectsGain(g.sfx);
        return true;
    }
    int campaignMovie() const { return live.movie(); }
    void finishCampaignMovie() { live.endMovie(controls.live); }
    bool fresh() const { return card.fresh; }
    // A request owns busy until the first publication. A failed dispatch
    // or a rejected start releases it without activating the campaign.
    bool sessionActive() const { return controls.live.active; }
    bool startFailed() const {
        return active && !sessionActive() && (!controls.live.available || !controls.live.busy);
    }
    friend struct NightSmoke;
    bool showingIntroduction() const { return introDrawn; }
    bool ready() const { return bool(frame); }
#ifdef WILD_RAID_VIEW_TEST
    friend struct RaidViewProbe;
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
    auto impactStats() const { return impact.stats; }
#endif
#endif
#ifdef WILD_GAMEPLAY_MUSIC
    void prepareMusic() {
        try {
            const auto *base = wild::resource::basePath();
            if (!base)
                throw std::runtime_error("Missing runtime directory");
            const auto dir = std::filesystem::u8path(base) / "gameplay-music";
            musicQueue = std::make_unique<GameplayMixQueue>(dir);
            const char *enableRamps = SDL_getenv("WG_MUSIC_RAMPS");
            const bool ramps = enableRamps && std::string(enableRamps) == "1";
            music = std::make_unique<GameplayMusicPresentation>(*musicQueue, ramps);
            music->prepare(dir);
            SDL_Log("WG_MUSIC ramps=%d", int(ramps));
        } catch (const std::exception &e) {
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Gameplay music disabled: %s", e.what());
            music.reset();
            musicQueue.reset();
        }
    }
#endif
    void begin(const Campaign &snapshot, float night) {
        if (loadCancelled)
            loadCancelled->store(true, std::memory_order_relaxed);
        loadCancelled = std::make_shared<std::atomic_bool>(false);
        const auto cancelled = loadCancelled;
        const char *base = wild::resource::basePath();
        if (!base)
            throw std::runtime_error(SDL_GetError());
        const auto dir = std::filesystem::u8path(base);
        worker.start(std::packaged_task<std::unique_ptr<Draft>()>([game = snapshot, night, dir, cancelled] {
            auto result = std::make_unique<Draft>();
#ifdef WILD_NATIVE_ANIMALS
            // Probe on the existing draft worker; no asset parsing or render-thread I/O.
            const auto motion = dir / "motion-packs";
            bool present = true;
            for (const char *name : {"warthog", "lion", "hyena", "buffalo", "rhino"}) {
                const std::string n(name);
                if (!wild::resource::available(motion / (n + ".wgm2")) ||
                    !wild::resource::available(motion / (n + ".wgs1")) ||
                    !wild::resource::available(dir / "world" / "actors" / (n + ".wga"))) {
                    present = false; break;
                }
            }
            if (present && wild::resource::motionDirectory(motion)) result->nativeMotion = motion;
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
            if (const char *opt = SDL_getenv("WG_NATIVE_IMPACTS"); opt && std::string_view(opt) == "1")
                result->impactPacks = present && wild::motion::impactPacksAvailable(motion);
#endif
#endif
            result->frame = std::make_unique<WorldFrame>(generateWorld(game));
            populateWorld(*result->frame, game);
            result->frame->night = night;
            result->assets = WorldRenderer::readAssets(*result->frame, dir, cancelled);
            WorldRenderer::cameraBounds(*result->assets, result->frame->cameraObstacles);
            return result;
        }));
    }
    // Called outside the swapchain pass. Admission precedes publication of a new slot.
    void poll() {
        using Status = WorldRenderer::LoadStatus;
        if (frame)
            return;
        if (!pendingFrame) {
            // A cancelled scene may still own GPU resources or a reader. Leave the
            // next draft with its worker until the previous scene has retired.
            auto state = renderer.pollLoad(0);
            if (state == Status::Cancelling)
                return;
            if (state == Status::Uncertain)
                throw std::runtime_error(renderer.error);
            auto result = worker.poll();
            if (!result)
                return;
            const bool synchronous = SDL_getenv("WG_SYNC_WORLD_UPLOAD") != nullptr;
            uploadStarted = SDL_GetTicksNS();
            uploadPolls = 0;
            maxPump = 0;
            if (synchronous) {
                if (!renderer.load(*result->frame, std::move(result->assets)))
                    throw std::runtime_error(renderer.error);
            } else if (!renderer.beginLoad(*result->frame, std::move(result->assets))) {
                throw std::runtime_error(renderer.error);
            }
#ifdef WILD_NATIVE_ANIMALS
            nativeMotion = std::move(result->nativeMotion);
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
            impactPacks = result->impactPacks;
#endif
#endif
            pendingFrame = std::move(result->frame);
            if (!synchronous)
                return;
        } else {
            // The garden gets a frame between transfer batches. Never wait for a fence here.
            constexpr uint32_t budget = 4u * 1024u * 1024u;
            const auto start = SDL_GetTicksNS();
            const auto state = renderer.pollLoad(budget);
            ++uploadPolls;
            maxPump = std::max(maxPump, SDL_GetTicksNS() - start);
            if (state == Status::Creating || state == Status::Uploading || state == Status::Finalizing ||
                state == Status::Cancelling)
                return;
            if (state != Status::Ready)
                throw std::runtime_error(renderer.error.empty() ? "World upload interrupted" : renderer.error);
        }
        if (SDL_getenv("WG_FRAME_TRACE"))
            SDL_Log("WG_WORLD_READY polls=%u max_poll_ms=%.3f elapsed_ms=%.3f", uploadPolls,
                    double(maxPump) / 1e6, double(SDL_GetTicksNS() - uploadStarted) / 1e6);
        landscapeRevision = pendingFrame->landscapeRevision;
        const auto &ready = *pendingFrame;
        SDL_Log("world biome=%d chunks=%zu items=%zu focus=(%.2f,%.2f,%.2f) night=%.2f", ready.biome,
                ready.chunks.size(), ready.items.size(), ready.x, ready.y, ready.z, ready.night);
        frame = std::move(pendingFrame);
    }
    void open(Campaign snapshot, Preferences settings, bool fresh, const Profile &profile) {
#if defined(WILD_NATIVE_ANIMALS) && (defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES))
        pendingExits_.clear();
        if (animalDraw) animalDraw->exits.clear();
#endif
        sessionTrace = SDL_GetLogPriority(SDL_LOG_CATEGORY_APPLICATION) <= SDL_LOG_PRIORITY_DEBUG;
        nextTrace = 0;
        card.open(std::move(snapshot), settings, fresh);
        card.active = false;
        controls.open(*frame, card.game, settings);
        retiredPhotos = std::move(photos);
        photos = std::make_shared<SlotPhotos>();
        Profile storage = profile;
        storage.activeSlot = card.game.id;
        if (fresh && !profile.root.empty()) photos->firstSite = profile.previewPath(card.game.id);
        // Delivery and save acknowledgements run on the presentation thread.
        // A retired session cannot claim a later session's photo.
        storage.onCopy = [weak = std::weak_ptr<SlotPhotos>(photos)](const std::filesystem::path &path) {
            if (auto owner = weak.lock()) owner->confirm(std::move(owner->requested), path);
        };
        live.open(card.game, *frame, std::move(storage), settings.english, settings.sfx, controls.live, fresh);
#ifdef WILD_NATIVE_ANIMALS
#ifdef WILD_CAMPAIGN_FRAMES
        if (nativeMotion.empty())
            throw std::runtime_error("Campaign motion packs missing");
        const auto &directory = nativeMotion;
#else
        const auto *configured = SDL_getenv("WG_NATIVE_MOTION_DIR");
        std::filesystem::path directory;
        if (configured && *configured) {
            if (std::string(configured) != "off") {
                directory = std::filesystem::u8path(configured);
                if (!directory.is_absolute()) {
                    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "WG_NATIVE_MOTION_DIR requires an absolute path");
                    directory.clear();
                }
            }
        } else directory = nativeMotion;
#endif
        if (!directory.empty()) {
            animalBank.open(directory);
            animalDraw = std::make_unique<wild::motion::AnimalDraw>();
            beastLinks = std::make_unique<wild::acting::BeastLinks>();
            live.enableNativeAnimals(true);
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
            if (const char *opt = SDL_getenv("WG_NATIVE_IMPACTS"); opt && std::string_view(opt) == "1") {
                if (impactPacks && directory == nativeMotion) {
                    impact.open(directory);
                    live.enableImpacts(impact);
                } else {
                    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION,
                                "Native impact packs unavailable for this path, using session palettes");
                }
            }
#endif
#if defined(WILD_RAID_VIEW_TEST) && defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
            const auto *flag = SDL_getenv("WG_RAID_IMPACT_TEST");
            if (flag && std::string_view(flag) == "1") {
                const auto *packs = SDL_getenv("WG_RAID_IMPACT_ASSETS");
                if (!packs || !*packs)
                    throw std::runtime_error("Missing native impact test packs");
                impact.open(std::filesystem::u8path(packs), SDL_getenv("WG_IMPACT_DELAY") ? 16 : 0, false);
                live.enableImpacts(impact);
            }
#endif
        }
#endif
        const auto *base = wild::resource::basePath();
        if (base && controls.live.available) {
            try {
                soundReader.start(std::packaged_task<std::unique_ptr<WorldAmbient>()>(
                    [dir = std::filesystem::u8path(base), biome = frame->biome] {
                        auto result = std::make_unique<WorldAmbient>();
                        result->open(biome, dir);
                        return result;
                    }));
            } catch (const std::exception &e) {
                SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Ambient start: %s", e.what());
            }
        }
        active = true;
        itemsChanged = false;
        elapsed = 0;
        fieldCameraReady = false;
        reveal.start(settings.reduced);
        // Opening and resuming share one launch path. Only a new campaign
        // should receive the fresh tutorial policy, prologue and first photo.
        if (!controls.live.available) throw std::runtime_error("Campaign is not playable");
        controls.action = "play";
        live.command(controls, card.game);
        if (startFailed()) throw std::runtime_error("Campaign start rejected");
        travel = {};
    }
    void suspend(bool paused) {
        suspended = paused;
        live.suspend(paused);
#ifdef WILD_GAMEPLAY_MUSIC
        if (paused)
            updateMusic(); // Hidden windows skip the regular update.
#endif
        if (ambient) ambient->suspend(paused);
        if (voice)
            voice->suspend(paused);
    }
    // The menu keeps collecting late save replies without touching the next HUD.
    bool collectRetired() {
        const bool closed = live.collectRetired();
        bool updated = photos && photos->poll();
        if (retiredPhotos) {
            updated |= retiredPhotos->poll();
            if (closed && !retiredPhotos->writing()) retiredPhotos.reset();
        }
        return updated;
    }
    void shutdown() {
        close();
        live.shutdown();
        if (photos) photos->poll();
        photos.reset();
        retiredPhotos.reset();
#ifdef WILD_GAMEPLAY_MUSIC
        music.reset();
        musicQueue.reset();
#endif
        worker.shutdown();
        soundReader.shutdown();
#ifdef WILD_NATIVE_ANIMALS
        animalBank.shutdown();
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
        impact.shutdown();
#endif
#endif
    }
    void close() {
#ifdef WILD_GAMEPLAY_MUSIC
        if (music) {
            if (active && SDL_getenv("WG_FRAME_TRACE")) {
                const auto stats = music->stats();
                SDL_Log("WG_MUSIC scene=%s frames=%llu windows=%zu", stats.scene.c_str(),
                        static_cast<unsigned long long>(stats.cursor), stats.submittedWindows);
            }
            music->leave();
        }
        musicFailed = false;
#endif
        tutorial.cancel();
        narrator.reset();
        voice.reset();
        soundReader.cancel();
        if (ambient && SDL_getenv("WG_FRAME_TRACE"))
            SDL_Log("WG_AMBIENT signal=%d", int(ambient->suppliedSignal()));
        ambient.reset();
        live.close();
#ifdef WILD_NATIVE_ANIMALS
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
        impact.close();
        impactPacks = false;
#endif
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
        pendingExits_.clear();
#endif
        beastLinks.reset();
        animalDraw.reset();
        animalBank.close();
        nativeMotion.clear();
        firstAnimal = animalWarning = false;
#endif
        if (loadCancelled)
            loadCancelled->store(true, std::memory_order_relaxed);
        worker.cancel();
        loadCancelled.reset();
        controls = WorldControls{};
        if (pendingFrame && SDL_getenv("WG_FRAME_TRACE"))
            SDL_Log("WG_WORLD_CANCEL polls=%u", uploadPolls);
#ifdef WILD_CPP_HOST
        resetCameraTerrain();
#endif
        renderer.close();
        pendingFrame.reset();
        frame.reset();
        card = CampaignView{};
        active = false;
        reveal.finish();
    }
    void event(const SDL_Event &raw, int pixelWidth, int pixelHeight) {
        if (live.moviePending()) return;
        wild::engine::UiSpace space;
        space.resize(pixelWidth, pixelHeight, true);
        const auto ev = space.input(raw);
        const int w = space.width, h = space.height;
        controls.resize(w, h);
        if (reveal.moving()) {
            if (ev.type == SDL_EVENT_KEY_DOWN && !ev.key.repeat &&
                (ev.key.key == SDLK_ESCAPE || ev.key.key == SDLK_RETURN || ev.key.key == SDLK_SPACE))
                reveal.finish();
            return;
        }
        if (card.active) {
            tutorial.cancel();
            card.event(ev, w, h);
            return;
        }
        tutorial.panel().resize(pixelWidth, pixelHeight, controls.playbackLeft() * space.scale);
        const bool tutorialVisible = showReading();
        std::optional<TutorialDismiss> request;
        if (tutorial.event(raw, pixelWidth, pixelHeight, tutorialVisible, request)) {
            controls.cancelPointer();
            if (request) {
                if (narrator)
                    narrator->manualAdvance(live.reading);
                live.requestTutorial(*request);
            }
            return;
        }
        controls.event(ev, space.scale);
        if (tutorialVisible && controls.activatedTool && controls.activatedTool == tutorial.panel().menuTool()) {
            if (auto d = live.reading.dismiss(false)) {
                if (narrator) narrator->manualAdvance(live.reading);
                live.requestTutorial(*d);
            }
        }
        if (controls.action == "hire" && narrator && live.reading.view() &&
            live.reading.view()->id == "basic.hiring")
            narrator->manualAdvance(live.reading);
        const bool saving = controls.action == "save" && !controls.live.busy;
        live.command(controls, card.game);
        if (saving && controls.live.busy && photos) photograph(false);
        if (std::exchange(controls.info, false)) {
            controls.cancelPointer();
            card.active = true;
        }
        if (controls.back)
            close();
    }
    void advance(float dt) {
        if (sessionActive() && photos && !photos->firstSite.empty() && !reveal.moving()) photograph(true);
        // Keep the latest full publication across skipped presents.
        itemsChanged |= live.advance(card.game, *frame, controls, card.active, dt, fieldCameraReady);
        if (frame->landscapeRevision != landscapeRevision) {
#ifdef WILD_CPP_HOST
            if (remote) controls.recenter();
            resetCameraTerrain();
#endif
            if (!renderer.load(*frame)) throw std::runtime_error(renderer.error);
            landscapeRevision = frame->landscapeRevision;
            itemsChanged = false;
        }
        if (sessionTrace && SDL_GetTicks() >= nextTrace) {
            nextTrace = SDL_GetTicks() + 250;
            const auto &h = controls.live;
            const auto &reading = live.reading.view();
            const auto field = live.waterStats();
            SDL_LogDebug(SDL_LOG_CATEGORY_APPLICATION,
                "WG_SESSION day=%d time=%.2f active=%d busy=%d paused=%d center=%d hiring=%d "
                "raid=%d speed=%d saved=%d outcome=%d workers=%d tool=%s reading=%s "
                "money=%d repairs=%zu crops=%zu effects=%zu targeting=%d modal=%d "
                "sow=%zu seeds=%zu can=%zu soil=%zu harvest=%zu pull=%zu pickup=%zu",
                card.game.day, card.game.time, h.active, h.busy, h.paused, h.center, h.hiring,
                h.raid, h.speed, h.saveConfirmation, h.outcome, card.game.workers,
                controls.guideTool().c_str(), reading ? reading->id.c_str() : "-",
                card.game.money, h.repairs.size(), h.crops.size(), live.worldEffects().size(),
                controls.targeting(), controls.bloqueaReloj(), field.sowStarted, field.seedsStarted,
                field.canStarted, field.soilStarted, field.harvestStarted, field.pullStarted, field.pickupStarted);
        }
#if defined(WILD_NATIVE_ANIMALS) && (defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES))
        if (animalDraw) {
            for (auto &exit : live.takeCampaignExits())
                if (!pendingExits_.offer(std::move(exit)))
                    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Invalid or excessive pending campaign exits");
            const auto rejected = pendingExits_.process(
                live.actors(), live.animalHits(), live.animalElapsed(),
                [&](const std::string &species) { return animalBank.share(species); },
                [&](std::uint64_t id, std::shared_ptr<const wild::motion::AnimalMotion> asset,
                    const wild::motion::PoseView &pose, double at) {
                    return animalDraw->exits.start(id, std::move(asset), pose, at);
                });
            if (rejected)
                SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Cannot start %u campaign exits", rejected);
        }
#endif
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
        impact.advance(*frame, animalBank);
#endif
#ifdef WILD_GAMEPLAY_MUSIC
        updateMusic();
#endif
        live.pumpSounds();
        if (!ambient) {
            try {
                ambient = soundReader.poll();
                if (ambient && SDL_getenv("WG_FRAME_TRACE"))
                    SDL_Log("WG_AMBIENT biome=%d layers=%u", frame->biome, ambient->activeLayers());
            } catch (const std::exception &e) {
                SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Ambient load: %s", e.what());
            }
        }
        if (ambient) {
            const auto &camera = controls.camera;
            const bool paused = controls.live.paused || controls.live.hiring || live.sessionPaused() ||
                                controls.bloqueaReloj() || card.active;
            ambient->update({card.game.time, paused, live.sessionStopped(),
#ifdef WILD_CPP_HOST
                             (remote ? remote->frame : *frame).shore.at(camera.x, camera.z)}, dt, card.graphics.sfx);
#else
                             frame->shore.at(camera.x, camera.z)}, dt, card.graphics.sfx);
#endif
            ambient->suspend(suspended);
        }
        const auto &reading = live.reading.view();
        if (!reveal.moving() && !narrator && reading && card.graphics.sfx > 0) {
            if (const auto *base = wild::resource::basePath()) {
                voice = std::make_unique<TutorialVoice>(std::filesystem::u8path(base) / "tutorial");
                narrator = std::make_unique<TutorialNarrator>(*voice);
            }
        }
        if (narrator) {
            // Overlays hide the guardian's caption, but the voice still belongs
            // to the current lesson. App suspension and the mixer remain authoritative.
            auto done = narrator->sync(live.reading, !reveal.moving(), !suspended, true, card.graphics.sfx);
            // The payroll prompt hands off to the dialog after its full voice track.
            if (done && showReading() && (tutorial.panel().pageCount() == 1 ||
                                         live.reading.view()->id == "basic.hiring")) {
                if (auto d = live.reading.dismiss(true))
                    live.requestTutorial(*d);
            }
        }
        if (!showReading())
            tutorial.cancel();
        card.inPlay = controls.live.active;
    }
    bool prepare(SDL_GPUCommandBuffer *cmd, WildUI &ui, const WildMenu &menu,
                 int pixelWidth, int pixelHeight, float dt) {
        wild::engine::UiSpace space;
        space.resize(pixelWidth, pixelHeight, true);
        const int w = space.width, h = space.height;
        const size_t firstVertex = ui.vertices.size();
        introDrawn = false;
        controls.resize(w, h);
        if (!suspended)
            reveal.tick(dt);
        const auto goal = live.guideTarget();
        const auto &published = live.actors();
        const bool modal = card.active || controls.bloqueaReloj() || controls.live.outcome;
        const auto layout = tutorial.panel().prepare(pixelWidth, pixelHeight, controls.playbackLeft() * space.scale,
                                                     reveal.moving() || modal);
        const auto cue = travel.prepare(goal, {pixelWidth, pixelHeight, reveal.moving(),
            modal || layout.reading, wild::render::CastSource::published(published).present(),
            !controls.guideTool().empty()}, dt, card.graphics.reduced, goal && goal->instant);
        if (cue && cue->started) {
            controls.focusCenter(cue->x, cue->z, false, true);
            if (SDL_getenv("WG_FRAME_TRACE"))
                SDL_Log("WG_TUTORIAL guide=%s x=%.2f z=%.2f", controls.guideTool().c_str(), goal->x, goal->z);
        }
        if (!reveal.moving() && !card.active)
            controls.update(dt);
#ifdef WILD_CPP_HOST
        if (!suspended && !reveal.moving()) followCamera();
#endif
        elapsed += dt;
        auto camera = worldRevealCamera(controls.camera, reveal.progress());
        const float shift = live.feedbackHud.update(!controls.live.active || modal || layout.reading ||
            reveal.moving(), controls.cameraBusy() || goal.has_value(),card.graphics.reduced,
            !controls.live.message.empty());
        camera.x += shift;
        camera.y += shift*.4f;
        wild::clearCameraEye(camera, *frame, pixelWidth, pixelHeight);
        controls.presentCamera(camera);
        // The reveal looks at the sky. Never use it to validate a restored field offer.
        fieldCameraReady = !reveal.moving();
        const auto ground = [this](float x, float z) { return frame->heightAt(x, z); };
        const int waiting = modal || controls.live.hiring ? 0 :
            !controls.live.center ? 1 : controls.live.initialPreparation ? 2 : 0;
        auto guide = travel.menu(layout, wild::HudActions(w,h,controls.live.extra), pixelWidth, pixelHeight, dt,waiting);
        const auto inset = cue ? wild::guideInset(wild::HudActions(w,h,controls.live.extra))
                               : wild::GuideInset{};
        auto flight = travel.flight(cue, camera, layout.origin, ground, &controls.guideFocus(), inset);
        travel.presence.draw(layout.ticket,guide,flight,travel.menuPose,travel.fromMenu,
                             travel.reduced,pixelWidth,pixelHeight,dt);
        renderer.tutorialPortrait(guide.x, guide.y, guide.w, travel.seconds(), travel.menuPose);
        if (flight) renderer.tutorialFlight(*flight);
        renderer.effects(wild::render::composeEffects(overlay, live.worldEffects(), card.active ? nullptr : &controls,
            travel, flight ? &*flight : nullptr, camera, pixelWidth, pixelHeight, ground));
        if (narrator && layout.animateSpeech(card.graphics.reduced)) {
            if (const auto *bank = renderer.tutorialGestures())
                if (auto sample = narrator->gesture(*bank, travel.seconds(), false))
                    renderer.tutorialGesture(*sample);
#ifdef WILD_GUARDIAN_FACE_BANK
            if (const auto *unit = renderer.tutorialFaceUnit())
                if (auto sample = narrator->face(*unit, travel.seconds(), false))
                    renderer.tutorialFace(*sample);
#endif
        }
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
        const auto &actors = impact.project(live.actors(), *frame);
#else
        const auto &actors = live.actors();
#endif
        const wild::motion::SampleRows *rows = nullptr;
        const wild::motion::PaletteBatch *palettes = nullptr, *display = nullptr;
#ifdef WILD_NATIVE_ANIMALS
        if (animalDraw) {
            if (std::any_of(actors.begin(), actors.end(), [](const auto &a) { return a.sampleId != 0; })) {
                const wild::motion::ActorPalette *physical = nullptr;
                std::size_t count = 0;
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
                physical = impact.poses();
                count = impact.size();
#endif
                const auto sampled = wild::render::sampleAnimals(*animalDraw, *beastLinks, animalBank,
                    *frame, actors, live.animalHits(), live.animalElapsed(),
                    wild::render::animalActing(controls.allowsActing(), controls.live.raid, controls.live.speed),
                    physical, count);
                if (!sampled.complete && !animalWarning) {
                    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Animal sampling unavailable, using baked clips for affected actors");
                    animalWarning = true;
                }
                rows = sampled.rows;
                palettes = sampled.source;
                display = sampled.display;
                if (palettes && !firstAnimal) {
                    firstAnimal = true;
                    if (SDL_getenv("WG_FRAME_TRACE"))
                        SDL_Log("WG_NATIVE_ANIMALS sampled=%zu joints=%zu", palettes->size(), palettes->used());
                }
            } else {
                animalBank.poll();
                animalDraw->clear();
                if (beastLinks) beastLinks->clear();
            }
        }
#endif
        if (!renderer.update(actors, frame->night, itemsChanged ? &frame->items : nullptr, rows, frame->raidModels))
            return false;
        itemsChanged = false;
        if (!renderer.prepare(cmd, camera, pixelWidth, pixelHeight, card.graphics.reduced ? 0.f : elapsed,
                              display ? display : palettes, card.graphics.worldMode))
            return false;
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
        impact.accepted(palettes);
#endif
        if (reveal.moving())
            return true;
        live.feedbackHud.drawSpells(ui, live.spellOverlay, w, h, card.active || (modal && !controls.choosingSpell()) ||
                                          layout.reading || suspended || !controls.live.active || controls.live.paused);
        if (card.active)
            card.draw(ui, menu, w, h);
        else
        {
            live.feedbackHud.draw(ui,camera,w,h,controls.languageEnglish());
            controls.draw(ui, renderer.assetWarning(), layout.reading, layout.menuTool);
        }
        space.apply(ui, firstVertex);
        // Keep the reading and the 3D portrait in physical pixels.
        if (layout.reading) {
            const auto before = ui.vertices.size();
            tutorial.panel().draw(ui);
            introDrawn = controls.live.active && live.reading.view()->id == "basic.introduction" &&
                         ui.vertices.size() > before;
        }
        return true;
    }
};
