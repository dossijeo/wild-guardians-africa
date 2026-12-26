#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <algorithm>
#include <chrono>
#include <cstdio>
#include <filesystem>
#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>
#include "frame-trace.h"
#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <psapi.h>
#endif
#include "wild-ui.h"
#include "wild-menu.h"
#include "world-view.h"
#include "animation/tests/raid-campaign.h"
#include "animation/tests/raid-surface.h"
#include "animation/tests/count-new.h"
#include "animation/tests/raid-motion-check.h"
#include "animation/tests/raid-pose-trace.h"
#include "animation/tests/raid-cost-trace.h"

struct RaidViewProbe {
    // Same camera operation as choosing a threat. Keep the saved attack in view.
    static void focus(WorldView &view) {
        const auto &actors = view.live.actors();
        const auto a = std::find_if(actors.begin(), actors.end(), [](const auto &actor) {
            return actor.sampleId && actor.model == "warthog";
        });
        if (a == actors.end())
            throw std::runtime_error("Missing threat");
        view.controls.focusCenter(a->x, a->z, false);
    }
    static void scoreToDawn(WorldView &view) {
        using namespace gameplay_cues;
        if (!view.music || view.musicFailed || !view.live.musicFrame().session ||
            !view.live.musicFrame().baseline || view.music->cueStats().played)
            throw std::runtime_error("Saved raid re-emitted a historical music cue or has no music session");
        view.controls.live.speed = 5;
        auto deadline = SDL_GetTicks() + 150000;
        uint64_t heard = 0;
        bool retreatHeard = false, running = false;
        while (SDL_GetTicks() < deadline) {
            view.advance(.032f);
            const auto stats = view.music->cueStats();
            const auto &h = view.controls.live;
            running |= view.music->stats().cursor > 0;
            if (stats.played != heard) {
                std::printf("RAID_MUSIC day=%d time=%.2f cue=%s bank=%c count=%llu\n", campaignDay(view),
                            campaignTime(view), ids[size_t(stats.last)], stats.bank,
                            static_cast<unsigned long long>(stats.played));
                if (stats.last == Cue::retreat) {
                    if (retreatHeard || h.raid) throw std::runtime_error("Invalid retreat sound");
                    retreatHeard = true;
                }
                heard = stats.played;
            }
            if (view.musicFailed || view.live.sessionStopped())
                throw std::runtime_error("Campaign or gameplay music stopped before morning");
            if (h.hiring && dawn(stats.current) && stats.position > 2048) {
                if (!running || !retreatHeard || campaignDay(view) != 9 || stats.bank != 'b')
                    throw std::runtime_error("Dawn lost its outgoing bank or the prior retreat");
                std::printf("RAID_MUSIC dawn heard during hiring, voice frame=%zu\n", stats.position);
                return;
            }
            SDL_Delay(2);
        }
        throw std::runtime_error("Timed out before audible dawn");
    }
    static void measureUpdate(WorldView &view) {
        const auto &actors = view.live.actors();
        const auto *rows = view.animalDraw->rows();
        if (!rows || !rows->valid(actors) || !view.animalDraw->batch() ||
            view.animalDraw->batch()->size() != 6)
            throw std::runtime_error("Measurement requires six resident animals");
        if (!view.renderer.update(actors, view.frame->night, nullptr, rows))
            throw std::runtime_error("Warmup update failed: " + view.renderer.error);
        const auto calls = allocation_test::calls;
        const auto bytes = allocation_test::bytes;
        const auto start = std::chrono::steady_clock::now();
        bool ok = true;
        for (unsigned i = 0; i < 256; ++i)
            if (!view.renderer.update(actors, view.frame->night, nullptr, rows)) {
                ok = false;
                break;
            }
        const auto end = std::chrono::steady_clock::now();
        const auto measuredCalls = allocation_test::calls - calls;
        const auto measuredBytes = allocation_test::bytes - bytes;
        if (!ok)
            throw std::runtime_error("Measured update failed: " + view.renderer.error);
        const double ms = std::chrono::duration<double, std::milli>(end - start).count();
        std::printf("RAID_UPDATE repeats=256 calls=%zu bytes=%zu elapsed_ms=%.3f\n", measuredCalls,
                    measuredBytes, ms);
        if (measuredCalls != 0)
            throw std::runtime_error("Resident actor updates allocated");
    }
    static void invalidUpdates(WorldView &view) {
        const auto &actors = view.live.actors();
        const auto *rows = view.animalDraw->rows();
        if (actors.size() < 3 || !rows || !rows->valid(actors))
            throw std::runtime_error("Invalid-update fixture unavailable");
        auto rejected = [&](const std::vector<WorldActor> &bad, const char *why) {
            // No rows: test the renderer's actor validation, not row identity validation.
            if (view.renderer.update(bad, view.frame->night, nullptr, nullptr))
                throw std::runtime_error(why);
            if (!view.renderer.update(actors, view.frame->night, nullptr, rows))
                throw std::runtime_error("Valid update failed after rejection: " + view.renderer.error);
        };
        auto bad = actors;
        bad[0].id.clear();
        rejected(bad, "Empty actor id accepted");
        bad = actors;
        bad.back().id = bad.front().id;
        rejected(bad, "Noncontiguous duplicate id accepted");
        bad = actors;
        bad[0].model = "invalid-model-test";
        rejected(bad, "Invalid model name accepted");
        bad = actors;
        bad[0].clip.clear();
        bad[0].bones.clear();
        bad[0].motionId = 0;
        rejected(bad, "Empty clip name accepted");
        bad = actors;
        bad[0].clip = "invalid-clip-test";
        rejected(bad, "Unknown clip name accepted");
    }
    static void hideAnimals(WorldView &view, SDL_GPUDevice *device, raid_test::RaidSurface &surface) {
        auto remaining = view.live.actors();
        remaining.erase(std::remove_if(remaining.begin(), remaining.end(),
                                       [](const auto &actor) { return actor.sampleId != 0; }),
                        remaining.end());
        if (!view.renderer.update(remaining, view.frame->night))
            throw std::runtime_error(view.renderer.error);
        auto *cmd = SDL_AcquireGPUCommandBuffer(device);
        if (!cmd)
            throw std::runtime_error(SDL_GetError());
        if (!view.renderer.prepare(cmd, view.controls.camera, 640, 360, 0)) {
            SDL_CancelGPUCommandBuffer(cmd);
            throw std::runtime_error(view.renderer.error);
        }
        surface.submit(cmd, view.renderer);
    }
    static double campaignTime(const WorldView &view) { return view.card.game.time; }
    static int campaignDay(const WorldView &view) { return view.card.game.day; }
    static void startMotion(const WorldView &view, raid_test::MotionCheck &check,
                            const std::vector<unsigned char> &data) {
        if (!ready(view))
            throw std::runtime_error("Motion start requires six animals");
        check.start(*view.animalDraw->batch(), data);
    }
    static void observeMotion(const WorldView &view, raid_test::MotionCheck &check) {
        if (ready(view))
            check.observe(*view.animalDraw->batch());
    }
    static bool samplePose(const WorldView &view, raid_test::PoseTrace &trace) {
        if (!ready(view))
            return false;
        trace.observe(campaignTime(view), view.live.actors(), *view.animalDraw->batch());
        return true;
    }
    static bool sixResident(const WorldView &view) {
        if (!view.active || !view.frame || !view.animalDraw || view.animalWarning ||
            view.renderer.pendingActors() || view.renderer.assetWarning()) return false;
        const auto *batch = view.animalDraw->batch();
        const auto *rows = view.animalDraw->rows();
        return batch && batch->size() == 6 && rows && rows->valid(view.live.actors());
    }
    static bool nativeEnabled(const WorldView &view) { return bool(view.animalDraw); }
    static bool revealing(const WorldView &view) { return view.reveal.moving(); }
    static void report(const WorldView &view) {
        const auto &hud = view.controls.live;
        const auto *batch = view.animalDraw ? view.animalDraw->batch() : nullptr;
        std::fprintf(
            stderr,
            "raid view available=%d busy=%d active=%d actors=%zu palettes=%zu pending=%zu warning=%d %s\n",
            int(hud.available), int(hud.busy), int(hud.active), view.live.actors().size(),
            batch ? batch->size() : size_t(0), view.renderer.pendingActors(),
            int(view.renderer.assetWarning()), hud.message.c_str());
    }
    static bool ready(const WorldView &view) {
        if (!view.active || !view.frame || !view.animalDraw || view.animalWarning ||
            view.renderer.pendingActors() || view.renderer.assetWarning())
            return false;
        const auto &source = view.live.actors();
        const auto *rows = view.animalDraw->rows();
        if (!rows || !rows->valid(source))
            return false;
        // Test the same projection on independent copies, without retaining renderer state.
        auto drawn = source;
        for (std::size_t i = 0; i < drawn.size(); ++i)
            if (!rows->apply(i, drawn[i]))
                return false;
        const auto *batch = view.animalDraw->batch();
        if (!batch || source.size() != drawn.size())
            return false;
        std::size_t warthogs = 0, sampled = 0;
        for (std::size_t i = 0; i < source.size(); ++i) {
            const auto &a = source[i], &b = drawn[i];
            if (a.id != b.id || a.model != b.model || a.sampleId != b.sampleId)
                return false;
            if (a.model == "warthog" && a.sampleId)
                ++warthogs;
            if (!a.sampleId) {
                if (b.motionId != a.motionId || b.motionIndex != a.motionIndex || b.bones != a.bones ||
                    b.x != a.x || b.y != a.y || b.z != a.z)
                    return false;
                continue;
            }
            if (b.motionId != a.sampleId || !b.bones.empty() || b.yaw != 0 || b.scale != 1 ||
                b.motionIndex >= batch->size())
                return false;
            const auto k = b.motionIndex;
            if (batch->id(k) != a.sampleId || !batch->count(k) || batch->offset(k) > batch->used() ||
                batch->count(k) > batch->used() - batch->offset(k))
                return false;
            const auto origin = batch->origin(k);
            if (!std::isfinite(origin[0]) || !std::isfinite(origin[1]) || !std::isfinite(origin[2]) ||
                b.x != static_cast<float>(origin[0]) || b.y != static_cast<float>(origin[1]) ||
                b.z != static_cast<float>(origin[2]))
                return false;
            for (std::size_t j = 0; j < batch->count(k); ++j)
                for (float v : batch->data()[batch->offset(k) + j].v)
                    if (!std::isfinite(v))
                        return false;
            for (std::size_t j = 0; j < i; ++j)
                if (drawn[j].sampleId && (drawn[j].sampleId == b.sampleId || drawn[j].motionIndex == k))
                    return false;
            ++sampled;
        }
        return warthogs == 6 && sampled == 6 && sampled == batch->size();
    }
    static std::string problem(const WorldView &view) {
        if (!view.active)
            return "world inactive";
        if (view.live.sessionStopped())
            return "campaign session stopped";
        if (!view.renderer.error.empty())
            return view.renderer.error;
        if (!view.animalDraw)
            return "native animals disabled";
        if (view.animalWarning)
            return "animal sampling unavailable";
        return {};
    }
};
namespace {
namespace fs = std::filesystem;
struct Storage {
    Profile profile;
    Storage() {
        auto id = std::chrono::steady_clock::now().time_since_epoch().count();
        profile.root = fs::temp_directory_path() / ("wild-raid-view-" + std::to_string(id));
        if (!fs::create_directory(profile.root))
            throw std::runtime_error("Cannot reserve private profile");
    }
    ~Storage() {
        std::error_code ec;
        fs::remove(profile.root / "slots", ec);
        fs::remove(profile.root, ec);
    }
};
struct Session {
    SDL_GPUDevice *device;
    std::unique_ptr<WorldView> world = std::make_unique<WorldView>();
    ~Session() {
        SDL_WaitForGPUIdle(device);
        world->shutdown();
        world->renderer.release();
    }
};
void reportMemory(const char *phase) {
#ifdef _WIN32
    PROCESS_MEMORY_COUNTERS_EX info{};
    info.cb = sizeof(info);
    if (!GetProcessMemoryInfo(GetCurrentProcess(), reinterpret_cast<PROCESS_MEMORY_COUNTERS *>(&info), sizeof(info)))
        throw std::runtime_error("Cannot sample process memory");
    std::printf("RAID_MEMORY phase=%s working_set=%llu private=%llu peak_working_set=%llu\n", phase,
                static_cast<unsigned long long>(info.WorkingSetSize),
                static_cast<unsigned long long>(info.PrivateUsage),
                static_cast<unsigned long long>(info.PeakWorkingSetSize));
#else
    std::printf("RAID_MEMORY phase=%s unavailable=1\n", phase);
#endif
}
void run(SDL_GPUDevice *device, const fs::path &snapshot, const char *output) {
    Storage storage;
    WildUI ui;
    WildMenu menu;
    Preferences settings;
    settings.reduced = true;
    const bool musicRun = SDL_getenv("WG_RAID_MUSIC_TEST") != nullptr;
    settings.musicOn = musicRun;
    settings.music = musicRun ? .6f : 0.f;
    settings.sfx = musicRun ? .7f : 0.f;
    settings.apply(menu);
    if (!ui.load())
        throw std::runtime_error("Cannot load WildUI");
    auto game = raid_test::loadRaid(snapshot);
    raid_test::RaidSurface surface(device);
    Session scope{device};
    auto &view = *scope.world;
    if (!view.renderer.init(device, SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM))
        throw std::runtime_error(view.renderer.error);
    if (musicRun) view.prepareMusic();
    view.begin(game, 1.f);
    auto deadline = SDL_GetTicks() + 45000;
    while (!view.ready()) {
        if (SDL_GetTicks() >= deadline)
            throw std::runtime_error("World load timeout");
        view.poll();
        SDL_Delay(1);
    }
    view.open(std::move(game), settings, false, storage.profile);
    if (!RaidViewProbe::nativeEnabled(view))
        throw std::runtime_error("Default native animal activation unavailable");
    SDL_Event play{};
    play.type = SDL_EVENT_KEY_DOWN;
    play.key.key = SDLK_G;
    play.key.down = true;
    bool sent = false;
    // Inspect the start publication. Do not accumulate simulation time while
    // waiting for assets. Only the test controls the supplied delta.
    const char *tracePath = SDL_getenv("WG_RAID_FRAME_TRACE");
    const bool frameProfile = tracePath && *tracePath;
    std::unique_ptr<FrameTrace> frameTrace;
    if (frameProfile) {
        frameTrace = std::make_unique<FrameTrace>();
        reportMemory("before-residency");
    }
    unsigned frames = 0;
    using Clock = std::chrono::steady_clock;
    const auto micros = [](auto end, auto begin) {
        return std::chrono::duration<double, std::micro>(end - begin).count();
    };
    auto render = [&](float delta = 0, raid_test::CostTrace *cost = nullptr) {
        if (SDL_GetTicks() >= deadline) {
            RaidViewProbe::report(view);
            throw std::runtime_error("Raid not ready");
        }
        // Even reduced motion has a short reveal that consumes input.
        if (!sent && !RaidViewProbe::revealing(view)) {
            view.event(play, 640, 360);
            sent = true;
        }
        const auto dayTime = RaidViewProbe::campaignTime(view);
        const auto calls0 = allocation_test::calls;
        const auto advanceStart = Clock::now();
        view.advance(delta);
        const auto advanceEnd = Clock::now();
        const auto advanceCalls = allocation_test::calls - calls0;
        if (auto problem = RaidViewProbe::problem(view); !problem.empty())
            throw std::runtime_error(problem);
        ui.begin();
        auto *cmd = SDL_AcquireGPUCommandBuffer(device);
        if (!cmd)
            throw std::runtime_error(SDL_GetError());
        const auto acquireEnd = Clock::now();
        const auto calls1 = allocation_test::calls;
        const auto prepareStart = Clock::now();
        bool ok = false;
        try {
            ok = view.prepare(cmd, ui, menu, 640, 360, 1.f / 60);
        } catch (...) {
            SDL_CancelGPUCommandBuffer(cmd);
            throw;
        }
        if (!ok) {
            SDL_CancelGPUCommandBuffer(cmd);
            throw std::runtime_error(view.renderer.error);
        }
        const auto prepareEnd = Clock::now();
        const auto calls2 = allocation_test::calls;
        surface.submit(cmd, view.renderer);
        const auto submitEnd = Clock::now();
        const auto submitCalls = allocation_test::calls - calls2;
        if (cost)
            cost->push(dayTime != RaidViewProbe::campaignTime(view), micros(advanceEnd, advanceStart),
                       micros(prepareEnd, prepareStart), micros(submitEnd, prepareEnd), advanceCalls,
                       calls2 - calls1, submitCalls);
        if (frameTrace) {
            auto ns = [](auto a, auto b) -> std::uint64_t {
                return static_cast<std::uint64_t>(std::chrono::duration_cast<std::chrono::nanoseconds>(a - b).count());
            };
            FrameSample sample{};
            sample.endNs = ns(submitEnd, Clock::time_point{});
            sample.sessionNs = ns(advanceEnd, advanceStart);
            sample.acquireNs = ns(acquireEnd, advanceEnd);
            sample.prepareNs = ns(prepareEnd, prepareStart);
            sample.submitNs = ns(submitEnd, prepareEnd);
            sample.scene = 2; sample.width = 640; sample.height = 360;
            sample.pending = static_cast<unsigned>(view.renderer.pendingActors());
            frameTrace->push(sample);
        }
        ++frames;
        if (frames == 100)
            RaidViewProbe::report(view);
        SDL_Delay(5);
    };
    do {
        render();
    } while (!RaidViewProbe::ready(view));
    if (musicRun) {
        RaidViewProbe::scoreToDawn(view);
        return;
    }
    if (frameProfile) {
        reportMemory("resident-six");
        RaidViewProbe::focus(view);
        frameTrace->resetInterval();
        const int initialDay = RaidViewProbe::campaignDay(view);
        const double initialTime = RaidViewProbe::campaignTime(view);
        double last = initialTime;
        unsigned increments = 0;
        for (unsigned i = 0; i < 180; ++i) {
            render(1.f / 60);
            const double now = RaidViewProbe::campaignTime(view);
            if (!std::isfinite(now) || now < last || RaidViewProbe::campaignDay(view) != initialDay)
                throw std::runtime_error("Invalid campaign clock in frame profile");
            if (now > last) ++increments;
            last = now;
            if (!RaidViewProbe::sixResident(view))
                throw std::runtime_error("Six animals no longer resident during frame profile");
        }
        if (increments < 2) throw std::runtime_error("Campaign did not advance during frame profile");
        reportMemory("after-motion");
        if (!frameTrace->write(tracePath, true)) throw std::runtime_error("Cannot create frame trace");
        std::printf("RAID_FRAME_PROFILE frames=180 elapsed=%.6f increments=%u trace=%s\n",
                    last - initialTime, increments, tracePath);
        return;
    }
    RaidViewProbe::focus(view);
    render();
    if (ui.vertices.empty())
        throw std::runtime_error("HUD unavailable");
    auto data = surface.pixels();
    if (data.size() != 640 * 360 * 4)
        throw std::runtime_error("Invalid readback");
    render();
    if (!RaidViewProbe::ready(view) || data != surface.pixels())
        throw std::runtime_error("Unstable frozen raid");
    RaidViewProbe::measureUpdate(view);
    RaidViewProbe::invalidUpdates(view);
    // Omit the six sampled actors from presentation only, keeping camera, items, lighting and clock.
    RaidViewProbe::hideAnimals(view, device, surface);
    const auto empty = surface.pixels();
    unsigned different = 0;
    for (size_t i = 0; i < data.size(); i += 4)
        if (!std::equal(data.begin() + i, data.begin() + i + 3, empty.begin() + i))
            ++different;
    if (different < 64)
        throw std::runtime_error("Raid actors not visible");
    if (output) {
        if (fs::exists(fs::u8path(output)))
            throw std::runtime_error("Capture exists");
        auto *image = SDL_CreateSurfaceFrom(640, 360, SDL_PIXELFORMAT_RGBA32, data.data(), 640 * 4);
        if (!image)
            throw std::runtime_error(SDL_GetError());
        bool saved = SDL_SavePNG(image, output);
        SDL_DestroySurface(image);
        if (!saved)
            throw std::runtime_error(SDL_GetError());
    }
    // Restore the exact frozen scene after the visibility-only test.
    render();
    if (!RaidViewProbe::ready(view) || data != surface.pixels())
        throw std::runtime_error("Frozen raid not restored");
    raid_test::MotionCheck motion;
    RaidViewProbe::startMotion(view, motion, data);
    const int initialDay = RaidViewProbe::campaignDay(view);
    const double initialTime = RaidViewProbe::campaignTime(view);
    const auto *flag = SDL_getenv("WG_RAID_PROFILE");
    const bool profiling = flag && std::string_view(flag) == "1";
    raid_test::PoseTrace poses;
    if (profiling)
        RaidViewProbe::samplePose(view, poses);
    double previous = initialTime;
    unsigned increments = 0, motionFrames = 0;
    while (true) {
        render(1.f / 60);
        ++motionFrames;
        if (RaidViewProbe::campaignDay(view) != initialDay)
            throw std::runtime_error("Raid day changed before clock observation");
        const double current = RaidViewProbe::campaignTime(view);
        if (!std::isfinite(current) || current < previous)
            throw std::runtime_error("Invalid campaign clock");
        if (current > previous)
            ++increments;
        previous = current;
        RaidViewProbe::observeMotion(view, motion);
        if (profiling)
            RaidViewProbe::samplePose(view, poses);
        if (current - initialTime >= .08 && increments >= 2 && RaidViewProbe::ready(view) && motion.changed())
            break;
    }
    motion.finish(surface.pixels());
    std::printf("RAID_MOTION day=%d initial=%.6f final=%.6f increments=%u frames=%u\n", initialDay,
                initialTime, previous, increments, motionFrames);
    if (profiling) {
        std::puts("RAID_PROFILE initial motion");
        poses.report();
        raid_test::CostTrace costs;
        double began = previous;
        unsigned extra = 0;
        while (extra < 180 && previous - began < 1.5) {
            render(1.f / 60, &costs);
            ++extra;
            const auto time = RaidViewProbe::campaignTime(view);
            if (!std::isfinite(time) || time < previous || RaidViewProbe::campaignDay(view) != initialDay)
                throw std::runtime_error("Invalid campaign clock during profile");
            previous = time;
            if (!RaidViewProbe::samplePose(view, poses)) {
                std::puts("RAID_PROFILE six-actor sample no longer available");
                break;
            }
        }
        std::printf("RAID_PROFILE extra=%u seconds=%.6f\n", extra, previous - began);
        poses.report();
        costs.report();
    }
    std::printf("RAID_VIEW frames=%u sampled=6 different=%u hud=%zu\n", frames, different,
                ui.vertices.size());
}
} // namespace
int main(int argc, char **argv) {
    if (argc < 2 || argc > 3 || (SDL_getenv("WG_NATIVE_MOTION_DIR") && *SDL_getenv("WG_NATIVE_MOTION_DIR")))
        return 2;
    SDL_SetMainReady();
    int result = 1;
    SDL_GPUDevice *device = nullptr;
    try {
        if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO))
            throw std::runtime_error(SDL_GetError());
        device = SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_DXBC, false, "direct3d12");
        if (!device)
            throw std::runtime_error(SDL_GetError());
        run(device, fs::u8path(argv[1]), argc == 3 ? argv[2] : nullptr);
        result = 0;
    } catch (const std::exception &e) {
        std::fprintf(stderr, "Raid view: %s\n", e.what());
    }
    if (device)
        SDL_DestroyGPUDevice(device);
    SDL_Quit();
    return result;
}
