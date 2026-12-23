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
#include "wild-ui.h"
#include "wild-menu.h"
#include "world-view.h"
#include "animation/tests/raid-campaign.h"
#include "animation/tests/raid-surface.h"
#include "animation/tests/count-new.h"
#include "animation/tests/raid-motion-check.h"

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
void run(SDL_GPUDevice *device, const fs::path &snapshot, const char *output) {
    Storage storage;
    WildUI ui;
    WildMenu menu;
    Preferences settings;
    settings.reduced = true;
    settings.musicOn = false;
    settings.sfx = 0;
    settings.apply(menu);
    if (!ui.load())
        throw std::runtime_error("Cannot load WildUI");
    auto game = raid_test::loadRaid(snapshot);
    raid_test::RaidSurface surface(device);
    Session scope{device};
    auto &view = *scope.world;
    if (!view.renderer.init(device, SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM))
        throw std::runtime_error(view.renderer.error);
    view.begin(game, 1.f);
    auto deadline = SDL_GetTicks() + 45000;
    while (!view.ready()) {
        if (SDL_GetTicks() >= deadline)
            throw std::runtime_error("World load timeout");
        view.poll();
        SDL_Delay(1);
    }
    view.open(std::move(game), settings, false, storage.profile);
    SDL_Event play{};
    play.type = SDL_EVENT_KEY_DOWN;
    play.key.key = SDLK_G;
    play.key.down = true;
    bool sent = false;
    // Inspect the start publication. Do not accumulate simulation time while
    // waiting for assets. Only the test controls the supplied delta.
    unsigned frames = 0;
    auto render = [&](float delta = 0) {
        if (SDL_GetTicks() >= deadline) {
            RaidViewProbe::report(view);
            throw std::runtime_error("Raid not ready");
        }
        // Even reduced motion has a short reveal that consumes input.
        if (!sent && !RaidViewProbe::revealing(view)) {
            view.event(play, 640, 360);
            sent = true;
        }
        view.advance(delta);
        if (auto problem = RaidViewProbe::problem(view); !problem.empty())
            throw std::runtime_error(problem);
        ui.begin();
        auto *cmd = SDL_AcquireGPUCommandBuffer(device);
        if (!cmd)
            throw std::runtime_error(SDL_GetError());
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
        surface.submit(cmd, view.renderer);
        ++frames;
        if (frames == 100)
            RaidViewProbe::report(view);
        SDL_Delay(5);
    };
    do {
        render();
    } while (!RaidViewProbe::ready(view));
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
        if (current - initialTime >= .08 && increments >= 2 && RaidViewProbe::ready(view) && motion.changed())
            break;
    }
    motion.finish(surface.pixels());
    std::printf("RAID_MOTION day=%d initial=%.6f final=%.6f increments=%u frames=%u\n", initialDay,
                initialTime, previous, increments, motionFrames);
    std::printf("RAID_VIEW frames=%u sampled=6 different=%u hud=%zu\n", frames, different,
                ui.vertices.size());
}
} // namespace
int main(int argc, char **argv) {
    if (argc < 2 || argc > 3 || !SDL_getenv("WG_NATIVE_MOTION_DIR"))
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
