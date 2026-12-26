#pragma once
#include "campaign-loader.h"
#include "campaign-view.h"
#include "world-controls.h"
#include "world-reveal.h"
#include "world-ambient.h"
#include "world-renderer.h"
#include "live-world.h"
#ifdef WILD_NATIVE_ANIMALS
#include "motion/animal-draw.h"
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
    bool introDrawn = false;
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
    wild::motion::ImpactPlayback impact;
    bool impactPacks = false;
#endif
    LiveWorld live;
#ifdef WILD_NATIVE_ANIMALS
    std::filesystem::path nativeMotion;
    wild::motion::AnimalBank animalBank;
    std::unique_ptr<wild::motion::AnimalDraw> animalDraw;
    bool animalWarning = false, firstAnimal = false;
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
    std::vector<wild::campaign::ExitView> pendingExits_;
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
    float elapsed = 0;
    bool itemsChanged = false;
    uint64_t guideSequence = 0;
    float flightAge = 0;
    void drawGuide(const GuideTarget &target, const WorldCamera &cam, int w, int h,
                   const TutorialPanelRect &portrait, float dt) {
        const float tx = float(target.x), ty = float(target.y), tz = float(target.z);
        const float pitch = std::clamp(cam.pitch, .08f, 1.48f);
        const float cp = std::cos(pitch), sp = std::sin(pitch), sy = std::sin(cam.yaw),
                    cy = std::cos(cam.yaw);
        const float ex = cam.x + cam.distance * cp * sy, ey = cam.y + cam.distance * sp,
                    ez = cam.z + cam.distance * cp * cy;
        const float angle = std::atan2(ex - tx, ez - tz);
        const float rightX = std::cos(angle), rightZ = -std::sin(angle);
        // Keep the landing beside the site. Float clear of rising terrain.
        const float endX = tx - 2.55f * rightX, endZ = tz - 2.55f * rightZ;
        const float endY = std::max(ty, frame->heightAt(endX, endZ)) + 2.54f;
        flightAge += std::clamp(dt, 0.f, .06f);
        const bool reduced = card.graphics.reduced;
        auto smooth = [](float v) {
            v = std::clamp(v, 0.f, 1.f);
            return v * v * (3 - 2 * v);
        };
        const float u = reduced ? 1.f : smooth(flightAge / .85f);
        // Start on the ray through the portrait and keep its projected size.
        const float depth = std::min(cam.distance * .42f, 9.f);
        const float pixel = 2 * depth * std::tan(.34906585f) / std::max(1, h);
        const float side = (portrait.x + .5f * portrait.w - .5f * w) * pixel;
        const float up = (.5f * h - portrait.y - .5f * portrait.h) * pixel;
        const float startX = ex - depth * sy * cp + side * cy - up * sy * sp;
        const float startY = ey - depth * sp + up * cp;
        const float startZ = ez - depth * cy * cp - side * sy - up * cy * sp;
        const float x = startX + (endX - startX) * u, z = startZ + (endZ - startZ) * u;
        const float y = startY + (endY - startY) * u + 1.65f * 4 * u * (1 - u);
        const float scale = portrait.h * pixel / 1.12f * (1 - u) + 4.08f * u;
        renderer.tutorialFlight({x, y, z, std::atan2(ex - x, ez - z), scale, reduced ? 0.f : elapsed,
                                 reduced ? 1.f : smooth((flightAge - .3f) / .6f), tx, ty, tz});
    }

  public:
    WorldRenderer renderer;
    bool active = false;
    float gardenOpacity() const { return reveal.gardenOpacity(); }
    int campaignMovie() const { return live.movie(); }
    void finishCampaignMovie() { live.endMovie(controls.live); }
    bool fresh() const { return card.fresh; }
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
            const auto *base = SDL_GetBasePath();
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
        const char *base = SDL_GetBasePath();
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
                std::error_code ec;
                if (!std::filesystem::is_regular_file(motion / (n + ".wgm2"), ec) || ec ||
                    !std::filesystem::is_regular_file(motion / (n + ".wgs1"), ec) || ec ||
                    !std::filesystem::is_regular_file(dir / "world" / "actors" / (n + ".wga"), ec) || ec) {
                    present = false; break;
                }
            }
            if (present && motion.is_absolute()) result->nativeMotion = motion;
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
            if (const char *opt = SDL_getenv("WG_NATIVE_IMPACTS"); opt && std::string_view(opt) == "1")
                result->impactPacks = present && wild::motion::impactPacksAvailable(motion);
#endif
#endif
            result->frame = std::make_unique<WorldFrame>(generateWorld(game));
            populateWorld(*result->frame, game);
            result->frame->night = night;
            result->assets = WorldRenderer::readAssets(*result->frame, dir, cancelled);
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
        card.open(std::move(snapshot), settings, fresh);
        card.active = false;
        controls.open(*frame, card.game, settings);
        live.open(card.game, *frame, profile, settings.english, settings.sfx, controls.live, fresh);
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
        const auto *base = SDL_GetBasePath();
        if (settings.sfx > 0 && base && controls.live.available) {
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
        reveal.start(settings.reduced);
        if(fresh && controls.live.available){
            controls.action="play";
            live.command(controls,card.game);
        }
        guideSequence = 0;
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
    void collectRetired() { live.collectRetired(); }
    void shutdown() {
        close();
        live.shutdown();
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
        renderer.close();
        pendingFrame.reset();
        frame.reset();
        card = CampaignView{};
        active = false;
        reveal.finish();
    }
    void event(const SDL_Event &ev, int w, int h) {
        if (live.moviePending()) return;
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
        tutorial.panel().resize(w, h, controls.playbackLeft());
        const bool tutorialVisible = showReading();
        std::optional<TutorialDismiss> request;
        if (tutorial.event(ev, w, h, tutorialVisible, request)) {
            controls.cancelPointer();
            if (request) {
                if (narrator)
                    narrator->manualAdvance(live.reading);
                live.requestTutorial(*request);
            }
            return;
        }
        controls.event(ev);
        if (controls.action == "hire" && narrator && live.reading.view() &&
            live.reading.view()->id == "basic.hiring")
            narrator->manualAdvance(live.reading);
        live.command(controls, card.game);
        if (std::exchange(controls.info, false)) {
            controls.cancelPointer();
            card.active = true;
        }
        if (controls.back)
            close();
    }
    void advance(float dt) {
        // Keep the latest full publication across skipped presents.
        itemsChanged |= live.advance(card.game, *frame, controls, card.active, dt);
#if defined(WILD_NATIVE_ANIMALS) && (defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES))
        if (animalDraw) {
            // LiveWorld owns session/body deduplication. Retain the short exit
            // while its ordinary sampler is still loading, without retaining pipe views.
            for (auto &exit : live.takeCampaignExits()) {
                auto old = std::find_if(pendingExits_.begin(), pendingExits_.end(),
                                        [&](const auto &p) { return p.id == exit.id; });
                if (old != pendingExits_.end()) {
                    if (exit.at > old->at) *old = std::move(exit);
                } else if (pendingExits_.size() < 128) pendingExits_.push_back(std::move(exit));
                else SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Too many pending campaign exits");
            }
            const auto &actors = live.actors();
            const auto &hits = live.animalHits();
            const double now = live.animalElapsed();
            for (auto it = pendingExits_.begin(); it != pendingExits_.end();) {
                const auto found = std::find_if(actors.begin(), actors.end(), [&](const auto &a) {
                    return a.sampleId && a.id == it->id && a.model == it->species;
                });
                const bool expired = !std::isfinite(now) || now - it->at >= .30;
                const bool hit = found != actors.end() && std::any_of(hits.begin(), hits.end(),
                    [&](const auto &h) { return h.id == found->sampleId && h.hit.at >= it->at; });
                if (found == actors.end() || expired || hit || it->transforms.size() < 3) {
                    it = pendingExits_.erase(it);
                    continue;
                }
                const auto motion = animalBank.share(it->species);
                if (!motion) { ++it; continue; }
                const auto &t = it->transforms;
                if (!animalDraw->exits.start(found->sampleId, motion,
                                              {t[0], t[1], t.data() + 2, t.size() - 2}, it->at))
                    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Cannot start campaign exit");
                it = pendingExits_.erase(it);
            }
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
                             frame->shore.at(camera.x, camera.z)}, dt, card.graphics.sfx);
            ambient->suspend(suspended);
        }
        const auto &reading = live.reading.view();
        if (!reveal.moving() && !narrator && reading && card.graphics.sfx > 0) {
            if (const auto *base = SDL_GetBasePath()) {
                voice = std::make_unique<TutorialVoice>(std::filesystem::u8path(base) / "tutorial");
                narrator = std::make_unique<TutorialNarrator>(*voice);
            }
        }
        if (narrator) {
            const bool hiring =
                reading && reading->id == "basic.hiring" && controls.live.hiring && !card.active;
            auto done =
                narrator->sync(live.reading, showReading() || hiring, !suspended, true, card.graphics.sfx);
            // Never skip pages the user has not had a chance to read.
            if (done && showReading() && tutorial.panel().pageCount() == 1) {
                if (auto d = live.reading.dismiss(true))
                    live.requestTutorial(*d);
            }
        }
        if (!showReading())
            tutorial.cancel();
        card.inPlay = controls.live.active;
    }
    bool prepare(SDL_GPUCommandBuffer *cmd, WildUI &ui, const WildMenu &menu, int w, int h, float dt) {
        introDrawn = false;
        controls.resize(w, h);
        if (!suspended)
            reveal.tick(dt);
        static const std::string noInstruction;
        const auto &hiringReading = live.reading.view();
        controls.setHiringInstruction(!card.active && controls.live.hiring && hiringReading &&
                                              hiringReading->id == "basic.hiring"
                                          ? hiringReading->text : noInstruction);
        auto goal = live.guideTarget();
        if (!goal)
            guideSequence = 0;
        if (reveal.moving() || card.active || controls.bloqueaReloj() || controls.guideTool().empty())
            goal.reset();
        if (goal && goal->sequence != guideSequence) {
            flightAge = 0;
            guideSequence = goal->sequence;
            controls.focusCenter(float(goal->x), float(goal->z), false);
            if (SDL_getenv("WG_FRAME_TRACE"))
                SDL_Log("WG_TUTORIAL guide=%s x=%.2f z=%.2f", controls.guideTool().c_str(), goal->x, goal->z);
        }
        if (!reveal.moving() && !card.active)
            controls.update(dt);
        elapsed += dt;
        const auto camera = worldRevealCamera(controls.camera, reveal.progress());
        auto overlay = card.active ? std::vector<WorldEffect>{} : controls.preview();
        overlay.insert(overlay.end(), live.worldEffects().begin(), live.worldEffects().end());
        if (goal && controls.guideProjection(float(goal->x), float(goal->z), camera))
            overlay.push_back({"tutorial", float(goal->x), float(goal->y), float(goal->z), .36f,
                               card.graphics.reduced ? 0.f : flightAge});
        renderer.effects(overlay);
        tutorial.panel().resize(w, h, controls.playbackLeft());
        auto guide = tutorial.panel().guardian();
        renderer.tutorialPortrait(guide.x, guide.y, showReading() ? guide.w : 0.f,
                                  card.graphics.reduced ? 0.f : elapsed);
        if (goal)
            drawGuide(*goal, camera, w, h, guide, dt);
        if (narrator && showReading() && !card.graphics.reduced) {
            if (const auto *bank = renderer.tutorialGestures())
                if (auto sample = narrator->gesture(*bank, elapsed, false))
                    renderer.tutorialGesture(*sample);
#ifdef WILD_GUARDIAN_FACE_BANK
            if (const auto *unit = renderer.tutorialFaceUnit())
                if (auto sample = narrator->face(*unit, elapsed, false))
                    renderer.tutorialFace(*sample);
#endif
        }
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
        const auto &actors = impact.project(live.actors(), *frame);
#else
        const auto &actors = live.actors();
#endif
        const wild::motion::SampleRows *rows = nullptr;
        const wild::motion::PaletteBatch *palettes = nullptr;
#ifdef WILD_NATIVE_ANIMALS
        if (animalDraw) {
            if (std::any_of(actors.begin(), actors.end(), [](const auto &a) { return a.sampleId != 0; })) {
                const wild::motion::ActorPalette *physical = nullptr;
                std::size_t count = 0;
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
                physical = impact.poses();
                count = impact.size();
#endif
                if (!animalDraw->prepare(animalBank, *frame, actors, live.animalHits(), live.animalElapsed(),
                                         physical, count) && !animalWarning) {
                    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Animal sampling unavailable, using baked clips for affected actors");
                    animalWarning = true;
                }
                rows = animalDraw->rows();
                palettes = animalDraw->batch();
                if (palettes && !firstAnimal) {
                    firstAnimal = true;
                    if (SDL_getenv("WG_FRAME_TRACE"))
                        SDL_Log("WG_NATIVE_ANIMALS sampled=%zu joints=%zu", palettes->size(), palettes->used());
                }
            } else {
                animalBank.poll();
                animalDraw->clear();
            }
        }
#endif
        if (!renderer.update(actors, frame->night, itemsChanged ? &frame->items : nullptr, rows))
            return false;
        itemsChanged = false;
        if (!renderer.prepare(cmd, camera, w, h, card.graphics.reduced ? 0.f : elapsed, palettes))
            return false;
#if defined(WILD_NATIVE_IMPACTS) && !defined(WILD_CAMPAIGN_FRAMES)
        impact.accepted(palettes);
#endif
        if (reveal.moving())
            return true;
        if (card.active)
            card.draw(ui, menu, w, h);
        else {
            controls.draw(ui, renderer.assetWarning(), showReading());
            if (showReading()) {
                const auto before = ui.vertices.size();
                tutorial.panel().draw(ui);
                introDrawn = controls.live.active && live.reading.view()->id == "basic.introduction" &&
                             ui.vertices.size() > before;
            }
        }
        return true;
    }
};
