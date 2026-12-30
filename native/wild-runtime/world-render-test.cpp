#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "profile.h"
#include "world-frame.h"
#include "world-controls.h"
#include "world-reveal.h"
#include "world-renderer.h"
#include <unordered_set>
#include "live-world.h"
#include "actor-assets.h"
#include "animation/tests/motion-file.h"
#include "animation/tests/motion-skin.h"
#include "animation/tests/motion-actor.h"
#include "animation/tests/impact-actor.h"
#include "animation/tests/recovery-file.h"
#include "animation/tests/recovery-actors.h"
#include "animation/tests/recovery-continuity.h"
#include "animation/tests/roll-stream.h"
#include "animation/tests/exit-stream.h"
#include "animation/tests/exit-images.h"
#include "animation/tests/group-images.h"
#include "animation/tests/group-stream.h"
#include "animation/tests/roll-images.h"
#include "motion/project-palette.h"
#include "animation/tests/raid-poses.h"
#include "tutorial-guardian-gestures.h"
#ifdef WILD_GUARDIAN_FACE_BANK
#include "guardian-face-sample.h"
#endif
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <random>
#include <future>
#include <stdexcept>
#include <string>
#include <vector>
#include <utility>
#include <set>
#include <windows.h>
#include <psapi.h>

// CTest: D3D12 y recursos junto al ejecutable: wild-labs.wgl,
// world/biome0..5.wgl y world/village0..4.wgl. Sin ventana ni swapchain.
namespace {
constexpr Uint32 W = 640, H = 360;
constexpr Uint32 PITCH = ((W * 4 + 255) / 256) * 64;
constexpr Uint32 BYTES = PITCH * H * 4;
namespace fs = std::filesystem;

// Sólo borra directorios recién creados y vacíos, nunca remove_all.
struct TempProfile {
    fs::path root;
    TempProfile() {
        const auto parent = fs::temp_directory_path();
        std::random_device random;
        for (int i = 0; i < 32; ++i) {
            auto stamp = std::chrono::steady_clock::now().time_since_epoch().count();
            fs::path candidate =
                parent / ("wild-world-qa-" + std::to_string(stamp) + "-" + std::to_string(random()));
            std::error_code ec;
            if (fs::create_directory(candidate, ec)) {
                root = candidate;
                return;
            }
            if (ec && ec != std::errc::file_exists)
                throw std::runtime_error("crear perfil temporal: " + ec.message());
        }
        throw std::runtime_error("no se pudo reservar un perfil temporal único");
    }
    ~TempProfile() {
        if (root.empty())
            return;
        std::error_code ec;
        fs::remove(root / "slots", ec); // Pendings destruidos antes que TempProfile
        ec.clear();
        fs::remove(root, ec);
        if (ec)
            std::fprintf(stderr, "Aviso: no se pudo retirar directorio temporal vacío: %s\n",
                         ec.message().c_str());
    }
};
struct Resources {
    SDL_GPUDevice *gpu = nullptr;
    SDL_GPUTexture *target = nullptr;
    SDL_GPUTransferBuffer *readback = nullptr;
    WorldRenderer renderer;
    bool sdl = false;
    ~Resources() {
        if (gpu) {
            SDL_WaitForGPUIdle(gpu);
            renderer.release();
            if (readback)
                SDL_ReleaseGPUTransferBuffer(gpu, readback);
            if (target)
                SDL_ReleaseGPUTexture(gpu, target);
            SDL_DestroyGPUDevice(gpu);
        }
        if (sdl)
            SDL_Quit();
    }
};
bool fail(const char *where, const std::string &detail = {}) {
    std::fprintf(stderr, "ERROR %s: %s\n", where, detail.empty() ? SDL_GetError() : detail.c_str());
    return false;
}
SDL_GPUCommandBuffer *render(Resources &r, const WorldCamera &camera, float seconds,
                             const wild::motion::PaletteBatch *poses = nullptr) {
    SDL_GPUCommandBuffer *cmd = SDL_AcquireGPUCommandBuffer(r.gpu);
    if (!cmd) {
        fail("command buffer");
        return nullptr;
    }
    if (!r.renderer.prepare(cmd, camera, int(W), int(H), seconds, poses)) {
        SDL_CancelGPUCommandBuffer(cmd);
        fail("prepare mundo", r.renderer.error);
        return nullptr;
    }
    SDL_GPUColorTargetInfo color{};
    color.texture = r.target;
    color.load_op = SDL_GPU_LOADOP_CLEAR;
    color.store_op = SDL_GPU_STOREOP_STORE;
    color.clear_color = {0, 0, 0, 1};
    SDL_GPURenderPass *pass = SDL_BeginGPURenderPass(cmd, &color, 1, nullptr);
    if (!pass) {
        SDL_CancelGPUCommandBuffer(cmd);
        fail("render pass");
        return nullptr;
    }
    r.renderer.draw(cmd, pass, int(W), int(H));
    SDL_EndGPURenderPass(pass);
    return cmd;
}
// Opt-in throughput probe. Two frames can be in flight, with no readback,
// presentation or artificial idle inside the measured orbit.
using Clock = std::chrono::steady_clock;
double elapsedMs(Clock::time_point since) {
    return std::chrono::duration<double, std::milli>(Clock::now() - since).count();
}
void reportMemory(const char *phase, double ms) {
    PROCESS_MEMORY_COUNTERS_EX m{};
    m.cb = sizeof(m);
    if (!GetProcessMemoryInfo(GetCurrentProcess(), reinterpret_cast<PROCESS_MEMORY_COUNTERS *>(&m), m.cb))
        throw std::runtime_error("GetProcessMemoryInfo");
    std::printf("PROFILE %s ms=%.2f private_MiB=%.2f peak_commit_MiB=%.2f peak_rss_MiB=%.2f\n", phase, ms,
                m.PrivateUsage / 1048576., m.PeakPagefileUsage / 1048576., m.PeakWorkingSetSize / 1048576.);
}
template<class Update>
bool profileFrames(Resources &r, WorldCamera camera, const char *label, Update update) {
    struct Queue {
        SDL_GPUDevice *gpu;
        SDL_GPUFence *pending[2]{};
        ~Queue() {
            for (auto *f : pending)
                if (f)
                    SDL_ReleaseGPUFence(gpu, f);
        }
    } queue{r.gpu};
    std::vector<double> times;
    times.reserve(360);
    camera.distance = 24;
    for (int i = 0; i < 390; ++i) {
        const auto start = Clock::now();
        auto &f = queue.pending[i % 2];
        if (f) {
            if (!SDL_WaitForGPUFences(r.gpu, true, &f, 1))
                return fail("profile wait");
            SDL_ReleaseGPUFence(r.gpu, f);
            f = nullptr;
        }
        const float time = i / 60.f;
        if (!update(camera, i, time))
            return fail("profile update", r.renderer.error);
        auto *cmd = render(r, camera, time);
        if (!cmd || !(f = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd)))
            return fail("profile submit");
        if (i >= 30)
            times.push_back(elapsedMs(start));
    }
    if (!SDL_WaitForGPUIdle(r.gpu))
        return fail("profile drain");
    std::sort(times.begin(), times.end());
    std::printf("PROFILE %s frames=%zu p50=%.3f p95=%.3f p99=%.3f max=%.3f over16=%zu over33=%zu\n",
                label, times.size(), times[179], times[341], times[356], times.back(),
                size_t(times.end() - std::upper_bound(times.begin(), times.end(), 1000. / 60)),
                size_t(times.end() - std::upper_bound(times.begin(), times.end(), 1000. / 30)));
    return true;
}
bool orbit(Resources &r, const WorldFrame &frame, WorldCamera camera) {
    std::vector<WorldActor> actors;
    for (const char *name : {"youngMale", "olderFemale", "buffalo", "lion"}) {
        const float x = camera.x + 2.5f * float(actors.size()) - 3.75f;
        actors.push_back({name, name, "walk", x, frame.heightAt(x, camera.z) + .025f, camera.z,
                          1.f, 0.f, 1.f, 0.f, {}});
    }
    return profileFrames(r, camera, "orbit", [&](WorldCamera &view, int i, float time) {
        view.yaw = .5f + float(i - 30) * .01745329252f;
        for (auto &a : actors) a.time = time;
        return r.renderer.update(actors, frame.night, &frame.items);
    });
}
bool capture(Resources &r, const WorldCamera &camera, std::vector<uint8_t> &out, float seconds = 0.f,
             const wild::motion::PaletteBatch *poses = nullptr, bool settle = true) {
    // Compare effects and poses against the same geometry. Stream changes
    // between two stills would otherwise be counted as animation pixels.
    // Keep the first-frame measurement and timed orbits on the live path.
    const auto start = Clock::now();
    auto *cmd = render(r, camera, seconds, poses);
    while (cmd && settle && r.renderer.geometryStats().pending) {
        if (!SDL_SubmitGPUCommandBuffer(cmd)) return fail("geometry warmup");
        if (elapsedMs(start) > 5000) return fail("geometry streaming timeout");
        SDL_Delay(1);
        cmd = render(r, camera, seconds, poses);
    }
    if (!cmd)
        return false;
    if (r.renderer.geometryStats().errors) {
        SDL_CancelGPUCommandBuffer(cmd);
        return fail("geometry streaming error");
    }
    SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cmd);
    if (!copy) {
        SDL_CancelGPUCommandBuffer(cmd);
        return fail("copy pass");
    }
    SDL_GPUTextureRegion source{};
    source.texture = r.target;
    source.w = W;
    source.h = H;
    source.d = 1;
    SDL_GPUTextureTransferInfo destination{};
    destination.transfer_buffer = r.readback;
    destination.pixels_per_row = PITCH;
    destination.rows_per_layer = H;
    SDL_DownloadFromGPUTexture(copy, &source, &destination);
    SDL_EndGPUCopyPass(copy);
    SDL_GPUFence *fence = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd);
    if (!fence)
        return fail("enviar y adquirir fence");
    const auto waitStart = Clock::now();
    bool ready = false;
    while (!(ready = SDL_QueryGPUFence(r.gpu, fence)) && elapsedMs(waitStart) < 15000)
        SDL_Delay(1);
    SDL_ReleaseGPUFence(r.gpu, fence);
    if (!ready)
        return fail("readback timeout", "fence sin señal durante 15 s");
    auto *data = static_cast<const uint8_t *>(SDL_MapGPUTransferBuffer(r.gpu, r.readback, false));
    if (!data)
        return fail("mapear readback");
    out.resize(size_t(W) * H * 4);
    for (Uint32 y = 0; y < H; ++y)
        std::memcpy(out.data() + size_t(y) * W * 4, data + size_t(y) * PITCH * 4, size_t(W) * 4);
    SDL_UnmapGPUTransferBuffer(r.gpu, r.readback);
    return true;
}
size_t changed(const std::vector<uint8_t> &a, const std::vector<uint8_t> &b) {
    size_t n = 0;
    for (size_t p = 0; p < a.size(); p += 4) {
        int diff = 0;
        for (int c = 0; c < 3; ++c)
            diff = std::max(diff, std::abs(int(a[p + c]) - int(b[p + c])));
        if (diff >= 4)
            ++n;
    }
    return n;
}
// Exercise the opt-in upload on the same device, resources and fixed camera.
// A pump can submit at most one batch; there is no GPU idle inside this loop.
bool incrementalParity(Resources &r, const WorldFrame &frame, const WorldCamera &camera,
                       const std::vector<uint8_t> &synchronous) {
    using Status = WorldRenderer::LoadStatus;
    constexpr uint32_t budget = 4u * 1024u * 1024u;
    constexpr double deadlineMs = 30000;
    const auto directory = std::filesystem::u8path(SDL_GetBasePath());
    auto fresh = [&] {
        return WorldRenderer::readAssets(frame, directory, std::make_shared<std::atomic_bool>(false));
    };
    auto await = [&](Status expected, const char *phase) {
        const auto started = Clock::now();
        size_t polls = 0;
        for (;;) {
            auto status = r.renderer.pollLoad(budget);
            ++polls;
            if (status == expected) {
                std::printf("ASYNC %s polls=%zu elapsed_ms=%.2f budget=%u\n", phase, polls,
                            elapsedMs(started), budget);
                return true;
            }
            if (status == Status::Failed || status == Status::Uncertain || status == Status::Cancelled ||
                status == Status::Ready || elapsedMs(started) > deadlineMs) {
                std::fprintf(stderr, "ASYNC %s status=%d polls=%zu elapsed_ms=%.2f error=%s\n", phase,
                             int(status), polls, elapsedMs(started), r.renderer.error.c_str());
                return false;
            }
            SDL_Delay(1);
        }
    };
    r.renderer.close();
    if (!r.renderer.beginLoad(frame, fresh()))
        return fail("async begin cancel", r.renderer.error);
    if (r.renderer.pollLoad(0) != Status::Creating ||
        r.renderer.pollLoad(budget) != Status::Creating || r.renderer.pollLoad(0) != Status::Creating)
        return fail("partial creation", r.renderer.error);
    r.renderer.cancelLoad();
    if (r.renderer.pollLoad(0) != Status::Cancelled)
        return fail("partial creation not discarded", r.renderer.error);
    if (!r.renderer.beginLoad(frame, fresh()))
        return fail("begin after partial creation", r.renderer.error);
    if (!await(Status::Uploading, "first upload"))
        return false;
    // No half-uploaded scene may be prepared for rendering.
    SDL_GPUCommandBuffer *cmd = SDL_AcquireGPUCommandBuffer(r.gpu);
    if (!cmd)
        return fail("async pre-ready command");
    const bool published = r.renderer.prepare(cmd, camera, int(W), int(H), 0.f);
    SDL_CancelGPUCommandBuffer(cmd);
    if (published)
        return fail("async scene published before ready");
    r.renderer.cancelLoad();
    r.renderer.close(); // Must retain in-flight resources until the following polls retire them.
    if (!await(Status::Cancelled, "cancel-retired"))
        return false;
    r.renderer.close();
    if (!r.renderer.beginLoad(frame, fresh()))
        return fail("async reentry", r.renderer.error);
    if (!await(Status::Ready, "ready-after-reentry"))
        return false;
    std::vector<uint8_t> asynchronous;
    if (!capture(r, camera, asynchronous, 0.f))
        return false;
    if (asynchronous.size() != synchronous.size())
        return fail("async readback size mismatch");
    size_t differing = 0;
    int maximum = 0;
    for (size_t i = 0; i < asynchronous.size(); ++i) {
        int delta = std::abs(int(asynchronous[i]) - int(synchronous[i]));
        maximum = std::max(maximum, delta);
        if (delta)
            ++differing;
    }
    std::printf("ASYNC parity differing_channels=%zu max_delta=%d\n", differing, maximum);
    if (asynchronous != synchronous)
        return fail("async pixels differ from synchronous");
    return true;
}
size_t variation(const std::vector<uint8_t> &a) {
    // Cuenta píxeles distintos del primero; no exige un color golden de driver.
    size_t n = 0;
    for (size_t p = 0; p < a.size(); p += 4) {
        int diff = 0;
        for (int c = 0; c < 3; ++c)
            diff = std::max(diff, std::abs(int(a[p + c]) - int(a[c])));
        if (diff >= 4)
            ++n;
    }
    return n;
}
// Publish a moving camera and different pose while the file is in flight.
// Keep rendering the real scene, then check the first visible frame uses the
// latest sample instead of replaying the pose that triggered the request.
bool reveal(Resources &r, const WorldCamera &camera, const WorldActor &actor, float night,
            const std::vector<uint8_t> &bare, std::vector<uint8_t> &out, bool first) {
    double worstUpdate = 0, worstFrame = 0;
    int pendingFrames = 0;
    const auto start = Clock::now();
    for (;;) {
        WorldActor sample = actor;
        if (!pendingFrames && first)
            sample.time += .18f;
        const auto begin = Clock::now();
        if (!r.renderer.update({sample}, night) || r.renderer.assetWarning())
            return fail("actor update", r.renderer.error);
        worstUpdate = std::max(worstUpdate, elapsedMs(begin));
        const auto pending = r.renderer.pendingActors();
        auto view = camera;
        if (pending && pendingFrames)
            view.yaw += .2f;
        if (!capture(r, view, out))
            return false;
        worstFrame = std::max(worstFrame, elapsedMs(begin));
        if (!pending)
            break;
        if (pending != 1 || !first || elapsedMs(start) > 10000)
            return fail("actor pending", actor.model);
        if (!pendingFrames) {
            const bool marker = actor.model == "buffalo" || actor.model == "rhino" ||
                                actor.model == "warthog" || actor.model == "hyena" || actor.model == "lion";
            if ((changed(bare, out) > 0) != marker)
                return fail("pending marker", actor.model);
        } else if (changed(bare, out) < 200)
            return fail("camera stalled", actor.model);
        ++pendingFrames;
    }
    if (first && !pendingFrames)
        return fail("synchronous first use", actor.model);
    if (first && SDL_getenv("WG_WORLD_PROFILE"))
        std::printf("STREAM %s frames=%d max_update_ms=%.3f max_readback_frame_ms=%.3f ready_ms=%.2f\n",
                    actor.model.c_str(), pendingFrames, worstUpdate, worstFrame, elapsedMs(start));
    return true;
}
bool saveParityPng(const fs::path &folder, const std::string &name, std::vector<uint8_t> &pixels) {
    const auto file = folder / name;
    if (fs::exists(file))
        return fail("captura ya existe", file.u8string());
    SDL_Surface *surface = SDL_CreateSurfaceFrom(W, H, SDL_PIXELFORMAT_RGBA32, pixels.data(), W * 4);
    if (!surface)
        return fail("crear imagen");
    const bool ok = SDL_SavePNG(surface, file.u8string().c_str());
    SDL_DestroySurface(surface);
    return ok || fail("guardar PNG");
}
bool checkSky(Resources &r, WorldCamera camera, const char *directory) {
    // Keep every mesh beyond the far plane. A screen-space gradient must fail
    // the rotation check even when geometry would otherwise cover the horizon.
    camera.y += 1000;
    camera.pitch = .12f;
    camera.yaw = .5f;
    std::vector<uint8_t> day, night, turned, translated;
    if (!r.renderer.update({}, 0.f) || !capture(r, camera, day) || !r.renderer.update({}, 1.f) ||
        !capture(r, camera, night))
        return false;
    camera.yaw = .85f;
    if (!r.renderer.update({}, 0.f) || !capture(r, camera, turned))
        return false;
    camera.x += 8;
    if (!capture(r, camera, translated))
        return false;
    const auto lighting = changed(day, night), rotation = changed(day, turned),
               shift = changed(turned, translated);
    std::printf("sky: day/night=%zu yaw=%zu translation=%zu\n", lighting, rotation, shift);
    if (lighting < W * H / 2 || rotation < W * H / 100 || shift > 10)
        return fail("sky direction, lighting or translation");
    if (!directory)
        return true;
    const auto dir = fs::u8path(directory);
    return saveParityPng(dir, "sky-day.png", day) && saveParityPng(dir, "sky-night.png", night) &&
           saveParityPng(dir, "sky-yaw.png", turned);
}

bool checkWater(Resources &r, const WorldFrame &frame, const char *directory) {
    const std::string stem = "biome" + std::to_string(frame.biome);
    // The central 64x64 region in these two fixed starts is open water/lava.
    const bool animated = frame.biome == 3 || frame.biome == 4;
    if (!animated && !directory)
        return true;
    WorldCamera camera;
    float best = -1;
    for (const auto &chunk : frame.chunks) {
        const auto &v = chunk.water;
        for (size_t i = 0; i + 8 < v.size(); i += 9) {
            const float x = (v[i] + v[i + 3] + v[i + 6]) / 3, y = (v[i + 1] + v[i + 4] + v[i + 7]) / 3,
                        z = (v[i + 2] + v[i + 5] + v[i + 8]) / 3;
            const float depth = y - frame.heightAt(x, z);
            const float score = std::min(depth, 2.f) - .01f * std::hypot(x - frame.x, z - frame.z);
            if (depth > 0 && score > best) {
                best = score;
                camera = {x, y, z, .5f, .8f, 14.f};
            }
        }
    }
    if (best == -1) {
        std::printf("%s: no visible fluid sample\n", stem.c_str());
        return !animated;
    }
    std::vector<uint8_t> first, later;
    if (!r.renderer.update({}, 0.f) || !capture(r, camera, first) || !capture(r, camera, later, 3.f))
        return false;
    int motion = 0;
    for (Uint32 y = H / 2 - 32; y < H / 2 + 32; ++y)
        for (Uint32 x = W / 2 - 32; x < W / 2 + 32; ++x) {
            const auto id = 4 * (y * W + x);
            for (int channel = 0; channel < 3; ++channel) {
                if (std::abs(int(first[id + channel]) - int(later[id + channel])) >= 4) {
                    ++motion;
                    break;
                }
            }
        }
    std::printf("%s: fluid center changed=%d\n", stem.c_str(), motion);
    if (animated && motion < 64)
        return fail("static water or lava");
    if (!directory)
        return true;
    const auto folder = fs::u8path(directory);
    return saveParityPng(folder, stem + "-fluid.png", first) &&
           saveParityPng(folder, stem + "-fluid3.png", later);
}
bool sameCamera(const WorldCamera &a, const WorldCamera &b) {
    return a.x == b.x && a.y == b.y && a.z == b.z && a.yaw == b.yaw && a.pitch == b.pitch &&
           a.distance == b.distance;
}
bool checkWorldReveal(Resources &r, const WorldFrame &frame, const Campaign &game) {
    WorldControls controls;
    controls.open(frame, game, Preferences{});
    controls.resize(W, H);
    const WorldCamera final = controls.camera;
    if (!sameCamera(final, worldRevealCamera(final, 1.f)))
        return fail("final camera differs");
    const char *output = SDL_getenv("WG_REVEAL_CAPTURE_DIR");
    if (output && *output && !fs::is_directory(fs::u8path(output)))
        return fail("capture directory missing");
    bool passed = true;
    for (int night = 0; night < 2; ++night) {
        if (!r.renderer.update({}, float(night)))
            return fail("update", r.renderer.error);
        std::vector<uint8_t> reference, zero, mid, end, sky;
        auto firstCamera = worldRevealCamera(final, 0.f);
        auto skyCamera = firstCamera;
        skyCamera.y += 1000.f; // Same orientation; scene geometry is beyond the far plane.
        if (!capture(r, final, reference) || !capture(r, worldRevealCamera(final, 0.f), zero) ||
            !capture(r, worldRevealCamera(final, .5f), mid) ||
            !capture(r, worldRevealCamera(final, 1.f), end) || !capture(r, skyCamera, sky))
            return false;
        const auto first = changed(zero, mid), second = changed(mid, end);
        const auto skyDiff = changed(zero, sky);
        std::printf("REVEAL %s 0_to_mid=%zu mid_to_final=%zu sky_diff=%zu final_equal=%s\n",
                    night ? "night" : "day", first, second, skyDiff, end == reference ? "yes" : "no");
        if (output && *output) {
            auto dir = fs::u8path(output);
            const std::string prefix = night ? "reveal-night-" : "reveal-day-";
            if (!saveParityPng(dir, prefix + "0.png", zero) || !saveParityPng(dir, prefix + "05.png", mid) ||
                !saveParityPng(dir, prefix + "1.png", end))
                return false;
        }
        if (end != reference)
            passed = fail("final pixels differ from original camera");
        if (!first || !second)
            passed = fail("no observable camera transition");
        if (skyDiff > W * H / 20)
            passed = fail("initial frame differs from sky reference");
    }
    return passed;
}
// Isolated opt-in diagnostic. Asset metadata is checked before invoking the
// renderer so its Dig->Harvest fallback cannot make this test pass.
bool checkDigCapture(Resources &r, const fs::path &directory) {
    if (!fs::is_directory(directory) || !fs::is_empty(directory))
        return fail("WG_DIG_CAPTURE_DIR must be an existing empty directory");
    TempProfile temp;
    Profile profile{temp.root};
    auto pending = profile.prepareStart(0, 0, true);
    const Campaign game = pending->preview();
    WorldFrame frame = generateWorld(game);
    populateWorld(frame, game);
    if (frame.chunks.empty() || !r.renderer.load(frame))
        return fail("Dig world", r.renderer.error);
    WorldCamera camera;
    camera.x = frame.x + 23.f;
    camera.z = frame.z - 5.f;
    const float ground = frame.heightAt(camera.x, camera.z);
    camera.y = ground + 0.9f;
    camera.yaw = .5f;
    camera.pitch = .30f;
    camera.distance = 3.5f;
    const char *basePath = SDL_GetBasePath();
    if (!basePath) return fail("SDL_GetBasePath");
    const auto assets = fs::u8path(basePath) / "world" / "actors";
    for (const char *id : {"youngMale", "youngFemale", "olderMale", "olderFemale"}) {
        double duration = 0;
        {
            ActorPackage package;
            ActorUpload upload;
            std::string error;
            if (!readActorPackage(assets / (std::string(id) + ".wga"), package, upload, error))
                return fail("Dig package", error);
            const auto clip = std::find_if(package.clips.begin(), package.clips.end(),
                                           [](const ActorClip &c) { return c.name == "Dig"; });
            const auto idle = std::find_if(package.clips.begin(), package.clips.end(),
                                           [](const ActorClip &c) { return c.name == "Idle"; });
            if (clip == package.clips.end() || idle == package.clips.end() || clip->attachments.size() != 4)
                return fail("Dig and four attachments required", id);
            std::set<std::string> seen;
            for (const auto &mesh : package.meshes)
                if (!mesh.rigged && std::find(clip->attachments.begin(), clip->attachments.end(),
                                              mesh.attachment) != clip->attachments.end())
                    seen.insert(mesh.attachment);
            if (seen.size() != 4)
                return fail("Dig attachment meshes missing", id);
            duration = clip->duration;
        }
        WorldActor actor{"dig-example", id, "Dig", camera.x, ground, camera.z, 1.9f, 0.f, 1.f, 0.f, {}};
        const auto start = Clock::now();
        std::vector<uint8_t> first, later, idle;
        do {
            if (!r.renderer.update({actor}, 0.f) || r.renderer.assetWarning() || !capture(r, camera, first))
                return fail("Dig preparation", r.renderer.error);
            if (!r.renderer.pendingActors()) break;
            if (elapsedMs(start) > 15000) return fail("Dig model timeout", id);
        } while (true);
        actor.time = float(duration * .5);
        if (!r.renderer.update({actor}, 0.f) || !capture(r, camera, later))
            return fail("Dig second pose", r.renderer.error);
        actor.clip = "Idle";
        actor.time = .25f;
        if (!r.renderer.update({actor}, 0.f) || !capture(r, camera, idle))
            return fail("Dig return to idle", r.renderer.error);
        const size_t motion = changed(first, later), back = changed(later, idle);
        std::printf("DIG %s duration=%.3f changed=%zu idle_change=%zu attachments=4\n", id, duration, motion, back);
        if (!saveParityPng(directory, std::string(id) + "-dig-0.png", first) ||
            !saveParityPng(directory, std::string(id) + "-dig-mid.png", later) ||
            !saveParityPng(directory, std::string(id) + "-idle.png", idle)) return false;
        if (!motion || !back) return fail("Dig movement or idle not visible", id);
    }
    r.renderer.close();
    return true;
}
void checkMotionStreaming(Resources &r, const WorldFrame &frame, const WorldCamera &close,
                          const wild::animation::MotionAsset &asset, wild::motion::AnimalSampler &sampler,
                          const std::vector<uint8_t> &bare) {
    const auto *id = asset.species.c_str();
    const auto *context = &frame;
    auto surface = [](void *context, double x, double z) -> double {
        return (*static_cast<const WorldFrame **>(context))
            ->heightAt(static_cast<float>(x), static_cast<float>(z));
    };
    wild::motion::PaletteExchange exchange(1, asset.rig.jointCount());
    WorldActor actor{};
    actor.id = std::string(id) + "-stream-direct";
    actor.model = asset.species;
    actor.motionId = 1;
    actor.yaw = 0;
    actor.scale = 1;
    std::uint64_t sequence = 0, after = 0;
    auto sample = [&](bool walking, double phase) {
        wild::motion::AnimalState animal{};
        animal.id = 1;
        animal.status = walking ? "walking" : "entering";
        animal.x = close.x;
        animal.z = close.z;
        animal.heading = 1.f;
        const char *clip = walking ? "Walking" : "Running";
        const double duration = wild::animation::actionDuration(asset.species, clip);
        if (!std::isfinite(duration) || duration <= 0)
            throw std::runtime_error("Invalid streaming action");
        animal.motionPhase = phase * duration;
        if (!sampler.sample(animal, 0, surface, &context))
            throw std::runtime_error("Streaming sample failed");
        const auto row = sampler.actorPalette();
        if (!row.data || !row.count || !exchange.publish(++sequence, &row, 1))
            throw std::runtime_error("Streaming publish failed");
    };
    std::vector<uint8_t> firstResident;
    const auto start = Clock::now();
    double worstUpdate = 0, worstFrame = 0;
    int pendingFrames = 0;
    double phase = .15;
    for (;;) {
        if (pendingFrames)
            phase = std::fmod(.57 + .11 * (pendingFrames - 1), 1.0);
        sample(pendingFrames == 0, phase);
        const auto borrowed = exchange.acquire();
        if (!borrowed.batch)
            throw std::runtime_error("Streaming acquire failed");
        struct Release {
            wild::motion::PaletteExchange &e;
            ~Release() { e.release(); }
        } release{exchange};
        if (borrowed.sequence != sequence || !wild::motion::projectPalette(borrowed, after, &actor, 1))
            throw std::runtime_error("Streaming projection failed");
        after = borrowed.sequence;
        const auto begin = Clock::now();
        if (!r.renderer.update({actor}, frame.night) || r.renderer.assetWarning())
            throw std::runtime_error("Streaming renderer update failed");
        worstUpdate = std::max(worstUpdate, elapsedMs(begin));
        const auto pending = r.renderer.pendingActors();
        auto view = close;
        if (pending && pendingFrames)
            view.yaw += .2f;
        std::vector<uint8_t> pixels;
        if (!capture(r, view, pixels, 0.f, borrowed.batch))
            throw std::runtime_error("Streaming capture failed");
        worstFrame = std::max(worstFrame, elapsedMs(begin));
        if (!pending) {
            if (!pendingFrames)
                throw std::runtime_error("First use unexpectedly synchronous");
            firstResident = std::move(pixels);
            break;
        }
        if (pending != 1 || elapsedMs(start) > 10000)
            throw std::runtime_error("Streaming pending timeout");
        if (!pendingFrames && changed(bare, pixels) == 0)
            throw std::runtime_error("Missing pending marker");
        if (pendingFrames && changed(bare, pixels) < 200)
            throw std::runtime_error("Streaming camera stalled");
        ++pendingFrames;
    }
    const auto readyMs = elapsedMs(start);
    auto running =
        wild::animation::makeGroundedActor(sampler, id, frame, phase, close.x, close.z, 1.f, false);
    auto walking = wild::animation::makeGroundedActor(sampler, id, frame, .15, close.x, close.z, 1.f, true);
    std::vector<uint8_t> expected, oldPose;
    if (!r.renderer.update({running}, frame.night) || !capture(r, close, expected, 0.f) ||
        !r.renderer.update({walking}, frame.night) || !capture(r, close, oldPose, 0.f))
        throw std::runtime_error("Streaming reference capture failed");
    if (firstResident != expected || changed(firstResident, oldPose) == 0)
        throw std::runtime_error("First resident pose is stale or differs");
    std::printf("STREAM_DIRECT %s frames=%d max_update_ms=%.3f max_readback_frame_ms=%.3f ready_ms=%.2f\n",
                id, pendingFrames, worstUpdate, worstFrame, readyMs);
}

bool checkRaidRender(Resources &r, const std::filesystem::path &packs, const std::filesystem::path &snapshot,
                     const std::filesystem::path &dir) {
    try {
        auto scene = wild::animation::loadRaidScene(snapshot);
        wild::animation::RaidPoses poses(scene, packs);
        if (poses.actors.size() != 6 || poses.reference.size() != 6)
            return fail("raid expected six animals");
        if (!dir.empty() && !std::filesystem::is_directory(dir))
            return fail("raid capture directory missing", dir.u8string());
        if (!r.renderer.load(scene.frame))
            return fail("raid load", r.renderer.error);
        std::uint64_t sequence = 0, after = 0;
        for (int group = 0; group < 2; ++group) {
            WorldCamera camera{};
            camera.x = group == 0 ? 80.f : 78.5f;
            camera.z = group == 0 ? 15.f : 33.f;
            const float ground = scene.frame.heightAt(camera.x, camera.z);
            if (!std::isfinite(ground))
                return fail("raid camera outside terrain");
            camera.y = ground + 1.3f;
            camera.yaw = group == 0 ? .24f : -.21f;
            camera.pitch = group == 0 ? .55f : .76f;
            camera.distance = group == 0 ? 10.5f : 15.f;
            std::vector<uint8_t> bare, direct, reference;
            if (!r.renderer.update({}, scene.frame.night) || !capture(r, camera, bare, 0.f))
                return fail("raid bare capture", r.renderer.error);
            int pendingFrames = 0;
            const auto start = Clock::now();
            for (;;) {
                if (!poses.publish(++sequence, true))
                    return fail("raid palette publish");
                const auto borrowed = poses.exchange.acquire();
                if (!borrowed.batch)
                    return fail("raid palette acquire");
                struct Release {
                    wild::motion::PaletteExchange &e;
                    ~Release() { e.release(); }
                } release{poses.exchange};
                if (!wild::motion::projectPalette(borrowed, after, poses.actors.data(), poses.actors.size()))
                    return fail("raid palette projection");
                after = borrowed.sequence;
                if (!r.renderer.update(poses.actors, scene.frame.night) || r.renderer.assetWarning())
                    return fail("raid actor update", r.renderer.error);
                const auto pending = r.renderer.pendingActors();
                if (!capture(r, camera, direct, 0.f, borrowed.batch))
                    return false;
                if (!pending) {
                    // With all models resident, isolate each actor's contribution in its own view.
                    std::vector<uint8_t> pixels;
                    for (std::size_t i = 0; i < poses.actors.size(); ++i) {
                        const auto &row = scene.snapshot.at("raid").at("animals").at(i);
                        if (row.at("status") != (group == 0 ? "attacking" : "entering"))
                            continue;
                        auto reduced = poses.actors;
                        reduced.erase(reduced.begin() + i);
                        if (!r.renderer.update(reduced, scene.frame.night) || r.renderer.pendingActors() ||
                            r.renderer.assetWarning() || !capture(r, camera, pixels, 0.f, borrowed.batch))
                            return fail("raid actor exclusion", r.renderer.error);
                        const auto contribution = changed(direct, pixels);
                        std::printf("RAID_ACTOR %s pixels=%zu\n", poses.actors[i].id.c_str(), contribution);
                        if (!contribution)
                            return fail("raid actor hidden", poses.actors[i].id);
                    }
                    if (!r.renderer.update(poses.actors, scene.frame.night) || r.renderer.pendingActors() ||
                        r.renderer.assetWarning() || !capture(r, camera, pixels, 0.f, borrowed.batch) ||
                        pixels != direct)
                        return fail("raid capture unstable");
                    break;
                }
                if (elapsedMs(start) > 10000)
                    return fail("raid pending timeout");
                if (pendingFrames == 0 && changed(bare, direct) == 0)
                    return fail("raid marker absent");
                ++pendingFrames;
            }
            if (!r.renderer.update(poses.reference, scene.frame.night) || r.renderer.pendingActors() ||
                r.renderer.assetWarning() || !capture(r, camera, reference, 0.f))
                return fail("raid reference capture", r.renderer.error);
            const auto visible = changed(bare, direct);
            if (direct != reference || visible < 100)
                return fail("raid palette mismatch or invisible");
            std::printf("RAID_DIRECT group=%d pending=%d visible=%zu identical=1\n", group, pendingFrames,
                        static_cast<std::size_t>(visible));
            if (!dir.empty() &&
                !saveParityPng(dir, group == 0 ? "raid-attacking.png" : "raid-entering.png", direct))
                return false;
        }
        return true;
    } catch (const std::exception &error) {
        return fail("raid render exception", error.what());
    }
}

#include "animation/tests/group-render.inl"
#include "animation/tests/exit-render.inl"

bool checkMotionRender(Resources& r, const WorldFrame& frame, const std::filesystem::path& packs) {
    try {
        const char* base = SDL_GetBasePath();
        if (!base) return fail("motion SDL_GetBasePath");
        const char* output = SDL_getenv("WG_MOTION_CAPTURE_DIR");
        const auto folder = output ? std::filesystem::u8path(output) : std::filesystem::path{};
        if (output && !std::filesystem::is_directory(folder))
            return fail("motion capture directory missing", folder.u8string());
        const char *rollOutput = SDL_getenv("WG_ROLL_CAPTURE_DIR");
        const auto rollFolder = rollOutput ? fs::u8path(rollOutput) : fs::path{};
        if (rollOutput && (!fs::is_directory(rollFolder) || !fs::is_empty(rollFolder)))
            return fail("roll capture directory must exist and be empty", rollFolder.u8string());
        if (rollOutput && output && fs::equivalent(rollFolder, folder))
            return fail("roll and motion capture directories must differ");
        const char* exitOutput = SDL_getenv("WG_EXIT_CAPTURE_DIR");
        const auto exitFolder = exitOutput ? fs::u8path(exitOutput) : fs::path{};
        if (exitOutput && (!rollOutput || !fs::is_directory(exitFolder) || !fs::is_empty(exitFolder) ||
                           fs::equivalent(exitFolder, rollFolder) || (output && fs::equivalent(exitFolder, folder))))
            return fail("exit captures require roll output and a separate empty directory", exitFolder.u8string());
        WorldCamera close;
        close.x = frame.x + 23.f;
        close.z = frame.z;
        close.yaw = .5f;
        close.distance = 8.5f;
        close.pitch = .43f;
        const float y = frame.heightAt(close.x, close.z);
        close.y = y + 1.25f;
        if (!r.renderer.update({}, frame.night)) return fail("motion bare update", r.renderer.error);
        std::vector<uint8_t> bare, first, second, repeat;
        if (!capture(r, close, bare)) return false;
        // Keep a fixed, wider view so the displacement during roll stays in frame.
        WorldCamera rollView = close;
        rollView.distance = 12.5f;
        rollView.y -= .5f;
        std::vector<uint8_t> rollBare;
        if (rollOutput && !capture(r, rollView, rollBare)) return false;
        for (const char* id : {"buffalo", "rhino", "hyena", "lion", "warthog"}) {
            const auto asset = wild::animation::loadMotionFile(packs / (std::string(id) + ".wgm2"));
            const auto support = wild::animation::loadSupportFile(packs / (std::string(id) + ".wgs1"));
            if (asset.species != id) return fail("motion species mismatch", id);
            wild::animation::checkSkinOrder(asset, std::filesystem::u8path(base) / "world" / "actors" /
                                                     (std::string(id) + ".wga"));
            wild::motion::AnimalSampler sampler(asset, support);
            checkMotionStreaming(r, frame, close, asset, sampler, bare);
            for (const std::string gait : {"raw", "walk", "run"}) {
                const auto make = [&](double phase) {
                    if (gait == "raw")
                        return wild::animation::makeMotionActor(asset, phase, close.x, y + .025f, close.z, 1.f);
                    return wild::animation::makeGroundedActor(sampler, id, frame, phase, close.x, close.z,
                                                              1.f, gait == "walk");
                };
                const auto suffix = gait == "raw" ? std::string(id) : std::string(id) + "-" + gait;
                const auto a = make(.15);
                if (!reveal(r, close, a, frame.night, bare, first, false)) return false;
                const auto b = make(.57);
                if (!r.renderer.update({b}, frame.night) || !capture(r, close, second))
                    return fail("motion second phase", r.renderer.error);
                const auto again = make(.15);
                if (!r.renderer.update({again}, frame.night) || !capture(r, close, repeat))
                    return fail("motion repeated phase", r.renderer.error);
                if (changed(bare, first) < 100) return fail("motion actor not visible", id);
                if (changed(first, second) < 30) return fail("motion phases indistinguishable", id);
                if (first != repeat) return fail("motion first phase not deterministic", id);
                std::printf("MOTION %s %s joints=%zu visible=%zu movement=%zu repeat=identical\n", id,
                            gait.c_str(), asset.jointNames.size(), changed(bare, first), changed(first, second));
                if (output && (!saveParityPng(folder, suffix + "-15.png", first) ||
                               !saveParityPng(folder, suffix + "-57.png", second))) return false;
            }
            for (const bool walking : {true, false}) {
                const char* gait = walking ? "walk" : "run";
                const auto impact = wild::animation::makeImpactActors(asset, support, frame, close.x, close.z,
                                                                       1.f, walking);
                std::vector<uint8_t> baseline, hit, hitRepeat, expired, clean;
                auto grab = [&](const WorldActor& actor, std::vector<uint8_t>& pixels) {
                    if (!r.renderer.update({actor}, frame.night) || r.renderer.assetWarning())
                        return fail("impact actor update", r.renderer.error);
                    return capture(r, close, pixels);
                };
                if (!grab(impact.baseline, baseline) || !grab(impact.hit, hit) ||
                    !grab(impact.repeat, hitRepeat) || !grab(impact.expired, expired) ||
                    !grab(impact.clean, clean)) return false;
                const auto visible = changed(bare, baseline), delta = changed(baseline, hit);
                if (visible < 100 || changed(bare, hit) < 100) return fail("impact actor not visible", id);
                if (delta < 30) return fail("impact pose indistinguishable", id);
                if (hit != hitRepeat) return fail("impact pose not deterministic", id);
                if (expired != clean || clean != baseline) return fail("impact residue after expiry", id);
                if (SDL_getenv("WG_WORLD_PROFILE"))
                    std::printf("IMPACT %s %s visible=%zu changed=%zu repeat=identical expired=clean\n",
                                id, gait, visible, delta);
                if (output && (!saveParityPng(folder, std::string(id) + "-" + gait + "-baseline.png", baseline) ||
                               !saveParityPng(folder, std::string(id) + "-" + gait + "-hit.png", hit))) return false;
            }
            const auto launch = wild::animation::recoveryLaunch(asset, packs, frame, close.x, close.z, 1.f);
            const auto recovery = wild::animation::loadRecovery(asset, packs);
            const auto samples = wild::animation::loadSupportFile(packs / (std::string(id) + ".recovery.wgs1"));
            const auto recoveryActors = wild::animation::makeRecoveryActors(asset, launch, recovery, samples, frame);
            wild::animation::checkRecoveryContinuity(recoveryActors, asset);
            {
                std::array<std::vector<uint8_t>, 6> images;
                auto captureRecovery = [&](std::size_t index, std::vector<uint8_t> &pixels) {
                    if (!r.renderer.update({recoveryActors[index]}, frame.night) || r.renderer.assetWarning() ||
                        !capture(r, close, pixels, 0.f))
                        throw std::runtime_error(std::string("Recovery capture failed: ") + id);
                };
                for (std::size_t i = 0; i < images.size(); ++i) {
                    captureRecovery(i, images[i]);
                    if (changed(bare, images[i]) < 100)
                        throw std::runtime_error(std::string("Recovery actor not visible: ") + id);
                }
                std::vector<uint8_t> repeatRecovery;
                captureRecovery(3, repeatRecovery);
                const auto transition = changed(images[1], images[2]);
                const auto repeated = changed(images[3], repeatRecovery);
                const auto rise = changed(images[1], images[4]);
                if (images[1] != images[2] || images[3] != repeatRecovery || rise < 30)
                    throw std::runtime_error(std::string("Recovery frame comparison failed: ") + id);
                std::printf("%s recovery visible=%zu fall-zero=%zu repeat065=%zu rise=%zu\n", id,
                            static_cast<std::size_t>(changed(bare, images[1])), static_cast<std::size_t>(transition),
                            static_cast<std::size_t>(repeated), static_cast<std::size_t>(rise));
                if (output) {
                    const char *names[] = {"running", "fallen", "zero", "065", "220", "405"};
                    for (std::size_t i : {std::size_t(0), std::size_t(1), std::size_t(3), std::size_t(4), std::size_t(5)})
                        if (!saveParityPng(folder, std::string(id) + "-recovery-" + names[i] + ".png", images[i]))
                            throw std::runtime_error(std::string("Recovery PNG failed: ") + id);
                }
                // Reorder the second batch to catch confusion between actor and joint offsets.
                auto verifyExternal = [&](const auto &source, bool pair) {
                    const auto joints = asset.rig.jointCount();
                    const auto count = source.size();
                    auto external = source;
                    std::vector<wild::motion::ActorPalette> rows(count);
                    std::vector<wild::motion::JointMatrix> storage(count * joints);
                    for (size_t i = 0; i < count; ++i) {
                        const auto &src = source[i];
                        if (src.bones.size() != joints * 16)
                            throw std::runtime_error("Invalid source palette");
                        auto *matrices = storage.data() + i * joints;
                        std::memcpy(matrices, src.bones.data(), joints * sizeof(*matrices));
                        const auto index = pair ? count - 1 - i : i;
                        rows[index] = {100 + i, {src.x, src.y, src.z}, matrices, joints};
                        external[i].bones.clear();
                        external[i].clip.clear();
                        external[i].motionId = 100 + i;
                        external[i].motionIndex = Uint32(index);
                    }
                    wild::motion::PaletteExchange exchange(count, count * joints);
                    if (!exchange.publish(1, rows.data(), count))
                        throw std::runtime_error("Palette publish failed");
                    const auto borrowed = exchange.acquire();
                    if (!borrowed.batch || borrowed.sequence != 1)
                        throw std::runtime_error("Palette acquire failed");
                    struct Release {
                        wild::motion::PaletteExchange &e;
                        ~Release() { e.release(); }
                    } release{exchange};
                    std::vector<uint8_t> pixels;
                    if (pair) {
                        std::vector<uint8_t> expected;
                        if (!r.renderer.update({source[0], source[1]}, frame.night) ||
                            !capture(r, close, expected))
                            throw std::runtime_error("Two-actor reference capture failed");
                        for (const auto *second : std::array<const WorldActor *, 2>{&external[1], &source[1]}) {
                            if (!r.renderer.update({external[0], *second}, frame.night) ||
                                !capture(r, close, pixels, 0.f, borrowed.batch) || pixels != expected)
                                throw std::runtime_error("External pair or mixed palette differs");
                        }
                    } else {
                        for (size_t i = 0; i < count; ++i)
                            if (!r.renderer.update({external[i]}, frame.night) ||
                                !capture(r, close, pixels, 0.f, borrowed.batch) || pixels != images[i])
                                throw std::runtime_error("External recovery palette differs");
                    }
                };
                verifyExternal(recoveryActors, false);
                std::array<WorldActor, 2> pair{recoveryActors[1], recoveryActors[4]};
                pair[0].id += "-a";
                pair[1].id += "-b";
                pair[0].x -= 1.f;
                pair[1].x += 1.f;
                verifyExternal(pair, true);
                // Publish every physical step. The reader samples only the six reference poses.
                {
                    std::vector<wild::physics::TerrainTile> tiles;
                    tiles.reserve(frame.chunks.size());
                    for (const auto &chunk : frame.chunks)
                        tiles.push_back({chunk.cx, chunk.cz, chunk.heights.data(), chunk.heights.size()});
                    const wild::physics::TerrainView terrain{tiles.data(), tiles.size()};
                    wild::motion::RecoveryInstance instance(asset, launch.links, recovery, samples);
                    wild::motion::PaletteExchange exchange(1, asset.rig.jointCount());
                    WorldActor actor{};
                    actor.id = std::string(id) + "-direct";
                    actor.model = asset.species;
                    actor.motionId = 1;
                    actor.yaw = 0;
                    actor.scale = 1;
                    const auto *context = &frame;
                    auto surface = [](void *context, double x, double z) -> double {
                        return (*static_cast<const WorldFrame **>(context))
                            ->heightAt(static_cast<float>(x), static_cast<float>(z));
                    };
                    std::uint64_t sequence = 0, after = 0;
                    auto publish = [&](int image) {
                        const auto row = instance.actorPalette(actor.motionId);
                        if (!row.data || !row.count || !exchange.publish(++sequence, &row, 1))
                            throw std::runtime_error("Direct recovery palette publish failed");
                        if (image < 0)
                            return;
                        const auto borrowed = exchange.acquire();
                        if (!borrowed.batch)
                            throw std::runtime_error("Direct recovery palette acquire failed");
                        struct Release {
                            wild::motion::PaletteExchange &e;
                            ~Release() { e.release(); }
                        } release{exchange};
                        if (borrowed.sequence != sequence || !wild::motion::projectPalette(borrowed, after, &actor, 1))
                            throw std::runtime_error("Direct recovery projection failed");
                        after = borrowed.sequence;
                        std::vector<uint8_t> pixels;
                        if (!r.renderer.update({actor}, frame.night) || r.renderer.assetWarning() || !actor.bones.empty() ||
                            !capture(r, close, pixels, 0.f, borrowed.batch) || pixels != images[image])
                            throw std::runtime_error("Direct recovery capture differs");
                    };
                    if (instance.actorPalette(1).data)
                        throw std::runtime_error("Inactive recovery published a palette");
                    if (!instance.start(launch.standing(), launch.frame, launch.fitted))
                        throw std::runtime_error("Direct recovery start failed");
                    if (instance.actorPalette(0).data)
                        throw std::runtime_error("Recovery accepted a zero ID");
                    publish(0);
                    for (int step = 1; step <= 150; ++step) {
                        if (!instance.fallStep(terrain))
                            throw std::runtime_error("Direct recovery fall failed");
                        publish(step == 150 ? 1 : -1);
                    }
                    if (!instance.beginRise(surface, &context))
                        throw std::runtime_error("Direct recovery begin rise failed");
                    publish(2);
                    for (int step = 1; step <= 243; ++step) {
                        if (!instance.riseStep(surface, &context))
                            throw std::runtime_error("Direct recovery rise failed");
                        publish(step == 39 ? 3 : step == 132 ? 4 : step == 243 ? 5 : -1);
                    }
                    instance.reset();
                    if (instance.actorPalette(1).data)
                        throw std::runtime_error("Stale recovery after reset");
                    std::printf("DIRECT %s published=%llu poses=6 identical\n", id,
                                static_cast<unsigned long long>(sequence));
                }
                std::printf("PALETTE %s six poses, reversed pair and mixed pair identical\n", id);
            }
            if (rollOutput) {
                std::array<std::vector<uint8_t>, 6> images;
                std::vector<uint8_t> repeatTurn;
                const std::array<const char *, 6> labels{"start", "fallen", "turn", "rise", "mid", "end"};
                std::size_t next = 0;
                std::uint64_t last = 0;
                WorldActor actor{};
                actor.id = std::string(id) + "-roll";
                actor.model = asset.species;
                actor.motionId = 1;
                actor.yaw = 0;
                actor.scale = 1;
                wild::animation::streamRoll(asset, packs, frame, close.x, close.z, launch, recovery, samples,
                    [&](const char *label, const wild::motion::PaletteFrame &row) {
                        if (next >= labels.size() || std::strcmp(label, labels[next]) != 0 || !row.batch ||
                            row.batch->size() != 1 || row.batch->id(0) != 1 ||
                            !wild::motion::projectPalette(row, last, &actor, 1))
                            throw std::runtime_error("Invalid roll stream sequence or projection");
                        last = row.sequence;
                        if (!actor.bones.empty() || !r.renderer.update({actor}, frame.night) ||
                            r.renderer.assetWarning() || !capture(r, rollView, images[next], 0.f, row.batch))
                            throw std::runtime_error("Roll capture failed");
                        if (next == 2 && (!r.renderer.update({actor}, frame.night) ||
                                          !capture(r, rollView, repeatTurn, 0.f, row.batch)))
                            throw std::runtime_error("Roll repeat capture failed");
                        ++next;
                    },
                    [&](const wild::motion::PoseView& pose, wild::animation::Surface surface, void* context) {
                        if (exitOutput)
                            captureExit(r, frame, rollView, actor, asset, support, pose, surface, context,
                                        rollBare, images.back(), exitFolder);
                    });
                if (next != labels.size()) throw std::runtime_error("Incomplete roll stream");
                wild::animation::checkRollImages(asset.species, rollBare, images, repeatTurn);
                for (std::size_t i = 0; i < labels.size(); ++i)
                    if (!saveParityPng(rollFolder, std::string(id) + "-roll-" + labels[i] + ".png", images[i]))
                        throw std::runtime_error("Roll PNG failed");
            }
        }
        if (const char* path = SDL_getenv("WG_GROUP_CAPTURE_DIR")) {
            if (!*path || !checkGroupRender(r, frame, packs, close, fs::u8path(path))) return false;
        }
        return true;
    } catch (const std::exception& e) {
        return fail("motion render", e.what());
    }
}
} // namespace
int main(int argc, char **argv) {
    SDL_SetMainReady();
    Resources r;
    try {
        if (!SDL_Init(SDL_INIT_VIDEO)) {
            fail("SDL_Init");
            return 1;
        }
        r.sdl = true;
        r.gpu = SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_DXBC, false, "direct3d12");
        if (!r.gpu) {
            fail("crear D3D12");
            return 1;
        }
        const char *driver = SDL_GetGPUDeviceDriver(r.gpu);
        if (!driver || std::strcmp(driver, "direct3d12")) {
            fail("backend distinto de D3D12");
            return 1;
        }
        if (!r.renderer.init(r.gpu, SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM)) {
            fail("init mundo", r.renderer.error);
            return 1;
        }
        SDL_GPUTextureCreateInfo desc{};
        desc.type = SDL_GPU_TEXTURETYPE_2D;
        desc.format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
        desc.usage = SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
        desc.width = W;
        desc.height = H;
        desc.layer_count_or_depth = 1;
        desc.num_levels = 1;
        desc.sample_count = SDL_GPU_SAMPLECOUNT_1;
        r.target = SDL_CreateGPUTexture(r.gpu, &desc);
        if (!r.target) {
            fail("destino RGBA");
            return 1;
        }
        SDL_GPUTransferBufferCreateInfo transfer{};
        transfer.usage = SDL_GPU_TRANSFERBUFFERUSAGE_DOWNLOAD;
        transfer.size = BYTES;
        r.readback = SDL_CreateGPUTransferBuffer(r.gpu, &transfer);
        if (!r.readback) {
            fail("readback");
            return 1;
        }
        const bool field = argc == 4 && std::strcmp(argv[1], "--grow-field") == 0;
        const bool crowd = argc == 4 && std::strcmp(argv[1], "--grow-crowd") == 0;
        const bool friends = (argc == 4 || argc == 5) && std::strcmp(argv[1], "--friends") == 0;
        const bool neighbours = friends || ((argc == 4 || argc == 5) && std::strcmp(argv[1], "--neighbours") == 0);
        const bool input = argc == 4 && std::strcmp(argv[1], "--grow-input") == 0;
        const bool multiply = argc == 4 && std::strcmp(argv[1], "--multiply") == 0;
        const bool farm = argc == 4 && std::strcmp(argv[1], "--farm") == 0;
        const bool town = argc == 4 && std::strcmp(argv[1], "--town") == 0;
        const bool raidLife = (argc == 4 || argc == 5) && std::strcmp(argv[1], "--raid-life") == 0;
        if (raidLife || neighbours || (argc == 4 && (field || crowd || input || multiply || farm || town || std::strcmp(argv[1], "--grow") == 0))) {
            using J = nlohmann::json;
            const auto folder = fs::u8path(argv[3]);
            if (!fs::is_directory(folder) || !fs::is_empty(folder)) return 1;
            TempProfile temp;
            Profile profile{temp.root};
            Campaign game;
            if (raidLife) {
                const auto bytes = wild::animation::motion_file_detail::readBounded(fs::u8path(argv[2]), 32u*1024u*1024u);
                game.snapshot.assign(bytes.begin(), bytes.end());
                const auto state = J::parse(game.snapshot);
                if (state.at("biome") != "sabana" || state.at("culture") != "mapungubwe")
                    throw std::runtime_error("Expected a Sabana/Mapungubwe raid fixture");
                game.seed = state.at("seed");
                game.day = state.at("day");
                game.time = state.at("time");
            } else game = profile.prepareStart(std::stoi(argv[2]), 0, true)->preview();
            auto frame = generateWorld(game);
            populateWorld(frame, game);
            if (!r.renderer.load(frame)) return 1;
            LivePipe host;
            host.open();
            WorldControls controls;
            if (input) {
                controls.resize(W, H);
                controls.open(frame, game, Preferences{});
            }
            VisualPublication views;
            views.begin(1);
            LiveWorld live;
            uint64_t sequence = 0;
            auto send = [&](const J &request) {
                host.send(request.dump());
                const auto deadline = SDL_GetTicks() + 30000;
                std::string text;
                while (!host.poll(text)) {
                    if (SDL_GetTicks() > deadline) throw std::runtime_error("campaign timeout");
                    SDL_Delay(1);
                }
                auto response = J::parse(text);
                if (response.contains("error")) throw std::runtime_error(response.dump());
                if (crowd && response.contains("rests") && sequence % 100 == 0)
                    std::printf("REST at=%.2f workers=%zu\n",response.at("elapsed").get<double>(),response.at("rests").size());
                if (crowd && response.contains("exchange") && response.at("elapsed").get<double>()-response.at("exchange").at("at").get<double>() < .01)
                    std::printf("EXCHANGE %s\n",response.at("exchange").dump().c_str());
                views.publish(1, ++sequence, std::move(text));
                if (!live.projectPublished(game, frame, controls, views, views.read(1), 1))
                    throw std::runtime_error("campaign projection failed");
                live.interpolatePublished(frame, controls.live.speed == 5 ? 1.f/60.f : .25f);
                return response;
            };
            auto center = J::parse(game.snapshot).at("villages").at(0).at("center");
            auto reply = send({{"action","start"},{"snapshot",game.snapshot}});
            if (raidLife) {
                const std::string mode = argc == 5 ? argv[4] : "observe";
                const bool cycle = mode == "cycle";
                bool evacuated = false, cleared = false, hired = false, resumed = false;
                std::unordered_set<std::string> seen;
                const auto base = reply.at("placed").at("structures").at(0);
                if (mode == "shield")
                    for (int i = 0; i < 120; ++i) reply = send({{"action","advance"},{"seconds",.15}});
                if (mode == "shield" || mode == "defend") {
                    reply = send({{"action","shield"},{"x",base.at("x")},{"z",base.at("z").get<float>()+1}});
                    if (reply.at("note") != "") throw std::runtime_error("Shield rejected");
                }
                for (int tick = 0; tick < (cycle ? 2900 : 400); ++tick) {
                    if (tick == 6 && mode == "defend") {
                        reply = send({{"action","attack"},{"targetId",reply.at("defense").at("beasts").at(0).at(0)}});
                        if (reply.at("note") != "") throw std::runtime_error("Attack rejected");
                    }
                    reply = send({{"action","advance"},{"seconds",.15}});
                    if (mode == "shield" && reply.at("placed").at("structures").at(0).at("hp") != base.at("hp"))
                        throw std::runtime_error("Centre damaged during shield test");
                    if (reply.at("raid").get<bool>())
                        for (const auto &a : live.actors())
                            if (a.lift || a.glance) throw std::runtime_error("Raid glance");
                    if (cycle) {
                        const bool raid = reply.at("raid");
                        if (raid && seen.count("village-drop")) evacuated = true;
                        if (evacuated && !raid && !cleared) {
                            cleared = true;
                            std::printf("Raid ended day=%d time=%.2f\n",game.day,game.time);
                        }
                        if (cleared && !hired && reply.at("hiring").get<bool>()) {
                            reply = send({{"action","hire"},{"crew",{1,1,1,1}}});
                            if (reply.at("note") != "" || reply.at("hiring").get<bool>())
                                throw std::runtime_error("Dawn hiring rejected: "+reply.at("note").dump());
                            hired = true;
                            std::printf("Dawn hiring day=%d time=%.2f\n",game.day,game.time);
                        }
                        if (hired && !raid) {
                            for (const auto &e : live.worldEffects())
                                if (e.kind == "village-drop" || e.kind == "village-impact" || e.kind == "village-rush")
                                    throw std::runtime_error("Stale raid feedback after dawn");
                            for (const auto &a : live.actors()) {
                                if (a.clip != "plant" && a.clip != "water" && a.clip != "harvest" && a.clip != "carry") continue;
                                if (a.lift || a.glance || frame.night > .01f) throw std::runtime_error("Invalid return to work");
                                std::printf("Work resumed day=%d time=%.2f clip=%s\n",game.day,game.time,a.clip.c_str());
                                resumed = true;
                                break;
                            }
                        }
                    }
                    for (const auto &e : live.worldEffects()) {
                        if (e.kind != "shield" && e.kind != "attack" && e.kind.rfind("village-",0)) continue;
                        if (e.age < (e.kind == "shield" ? .8f : .12f) || seen.count(e.kind)) continue;
                        WorldCamera view;
                        view.x = e.x; view.y = e.y + 1.f; view.z = e.z;
                        view.pitch = .5f; view.yaw = .45f; view.distance = e.kind == "shield" ? 16.f : 9.f;
                        auto draw = [&](std::vector<uint8_t> &pixels) {
                            const auto deadline = SDL_GetTicks()+30000;
                            do {
                                if (!r.renderer.update(live.actors(),frame.night,&frame.items) || !capture(r,view,pixels))
                                    throw std::runtime_error(r.renderer.error);
                                if (SDL_GetTicks() > deadline) throw std::runtime_error("Raid upload timeout");
                            } while (r.renderer.pendingActors());
                        };
                        auto others = live.worldEffects();
                        others.erase(std::remove_if(others.begin(),others.end(),[&](const auto &a){return a.kind == e.kind;}),others.end());
                        std::vector<uint8_t> off,on;
                        r.renderer.effects(others);
                        draw(off);
                        r.renderer.effects(live.worldEffects());
                        draw(on);
                        const auto delta = changed(off,on);
                        if (delta < 10) continue;
                        seen.insert(e.kind);
                        std::printf("RAID %s time=%.2f actors=%zu changed=%zu\n",e.kind.c_str(),game.time,live.actors().size(),delta);
                        if (!saveParityPng(folder,e.kind+"-off.png",off) || !saveParityPng(folder,e.kind+"-on.png",on))
                            throw std::runtime_error("Raid PNG");
                    }
                    if (mode == "shield" && seen.count("village-block")) break;
                    if (resumed) break;
                    if (reply.at("result") != nullptr || !reply.at("pauses").empty()) break;
                }
                if (mode == "shield" && !seen.count("village-block")) throw std::runtime_error("Missing block");
                if (cycle && !resumed) throw std::runtime_error("No return to work after evacuation");
                if (mode == "evacuate" && !seen.count("village-drop")) throw std::runtime_error("Missing crate drop");
                if (seen.empty() || (mode == "defend" && (!seen.count("shield") || !seen.count("attack"))))
                    throw std::runtime_error("Missing raid feedback");
                host.close();
                r.renderer.close();
                return 0;
            }
            reply = send({{"action","recommended"}});
            const float x = center.at("x"), z = center.at("z");
            for (int i=0; i<32 && !reply.at("hiring").get<bool>(); ++i) {
                float angle = i * 2.4f + (neighbours && argc == 5 ? std::stof(argv[4]) : 0.f);
                reply = send({{"action","plant"},{"crop",0},{"x",x+5.f*std::sin(angle)},{"z",z+5.f*std::cos(angle)}});
            }
            if (!reply.at("hiring").get<bool>()) throw std::runtime_error("no planting site");
            reply = send({{"action","hire"},{"crew",(crowd || neighbours) ? J::array({3,3,3,3}) : J::array({1,1,0,0})}});
            if (neighbours) {
                for (int i=0; i<1950; ++i) {
                    reply = send({{"action","advance"},{"seconds",.15}});
                    if (reply.contains("exchange") && (!friends || reply.at("exchange").at("affinity") >= .14)) break;
                }
                if (!reply.contains("exchange") || (friends && reply.at("exchange").at("affinity") < .14))
                    throw std::runtime_error("No compatible meeting in this layout");
                const auto pair = reply.at("exchange");
                auto partner = [&](const char *role) -> const WorldActor & {
                    for (const auto &a : live.actors()) if (a.id == pair.at(role)) return a;
                    throw std::runtime_error("Missing neighbour");
                };
                const auto a = partner("from"), b = partner("to");
                const float distance = std::hypot(a.x-b.x,a.z-b.z);
                std::printf("PAIR %s distance=%.2f workers=%d\n",pair.dump().c_str(),distance,game.workers);
                for (const auto *p : {&a,&b})
                    std::printf("PERSON %s sociability=%.2f curiosity=%.2f energy=%.2f\n",
                                p->id.c_str(),p->sociability(),p->curiosity(),p->energy());
                WorldCamera view;
                view.x = (a.x+b.x)*.5f; view.y = (a.y+b.y)*.5f+.95f; view.z = (a.z+b.z)*.5f;
                view.yaw = std::atan2(b.x-a.x,b.z-a.z)+1.5707963f;
                auto draw = [&](const std::vector<WorldActor> &actors, const std::string &name, float time) {
                    std::vector<uint8_t> image;
                    const auto deadline = SDL_GetTicks()+15000;
                    do {
                        if (!r.renderer.update(actors,frame.night,&frame.items) || !capture(r,view,image,time))
                            throw std::runtime_error(r.renderer.error);
                        if (SDL_GetTicks()>deadline) throw std::runtime_error("Neighbour upload timeout");
                    } while (r.renderer.pendingActors());
                    if (!saveParityPng(folder,name+".png",image)) throw std::runtime_error("Neighbour PNG");
                };
                for (int i=0; i<=65; ++i) {
                    if (i) reply = send({{"action","advance"},{"seconds",.04}});
                    const auto &first = partner("from"), &second = partner("to");
                    if (i == 10 && !(first.lift > 0 && second.lift == 0)) throw std::runtime_error("Glance onset");
                    if (i == 25 && !(first.lift > 0 && second.lift < 0)) throw std::runtime_error("Glance response");
                    if (i == 60 && (reply.contains("exchange") || first.lift || second.lift))
                        throw std::runtime_error("Glance did not settle");
                    if (i%5 == 0) std::printf("t=%.2f turns=%.3f,%.3f tilt=%.3f,%.3f\n",i*.04f,first.glance,second.glance,first.lift,second.lift);
                    r.renderer.effects(live.worldEffects());
                    for (bool wide : {false,true}) {
                        view.distance = wide ? 24.f : 4.7f;
                        view.pitch = wide ? .72f : .17f;
                        const std::string label = wide ? "wide-" : "near-";
                        draw(live.actors(), label+std::to_string(1000+i), i*.04f);
                        if (i != 25) continue;
                        auto plain = live.actors();
                        for (auto &p : plain) {
                            p.lift = p.glance = p.restTurn = p.restTilt = p.torsoTurn = p.torsoTilt = 0;
                            p.gazeX = p.gazeY = p.smile = p.mouth = 0;
                        }
                        draw(plain,label+"off",i*.04f);
                        if (wide) for (bool enabled : {false,true}) {
                            const auto &actors = enabled ? live.actors() : plain;
                            const auto name = enabled ? "social-on" : "social-off";
                            const auto start = Clock::now();
                            if (!profileFrames(r,view,name,[&](WorldCamera &,int,float){
                                return r.renderer.update(actors,frame.night,&frame.items);
                            })) return 1;
                            reportMemory(name,elapsedMs(start));
                        }
                    }
                    if (i == 30) {
                        const int plants = game.plants;
                        reply = send({{"action","plant"},{"crop",0},{"x",x-6},{"z",z-6}});
                        if (game.plants != plants+1) throw std::runtime_error("Planting during exchange rejected");
                        std::printf("Planting accepted at %.2f\n",game.time);
                    }
                }
                // Reopen a private copy through the packaged host; never replay the greeting.
                const auto saved = send({{"action","save"}}).at("save").get<std::string>();
                const auto bonds = J::parse(saved).at("villageBonds");
                if (bonds.empty() || bonds.size() > 256) throw std::runtime_error("Missing or unbounded ties");
                const auto copy = profile.saveCopy(saved);
                host.close();
                host.open();
                const auto snapshot = profile.load(copy.id).snapshot;
                profile.erase(copy.id);
                const auto loaded = send({{"action","start"},{"snapshot",snapshot}});
                if (loaded.contains("exchange") || loaded.at("elapsed") != reply.at("elapsed") ||
                    loaded.at("placed") != reply.at("placed") || loaded.at("money") != reply.at("money"))
                    throw std::runtime_error("Campaign changed on social reload");
                const auto again = send({{"action","save"}}).at("save").get<std::string>();
                if (J::parse(again).at("villageBonds") != bonds) throw std::runtime_error("Lost ties on reload");
                std::printf("BONDS restored=%zu bytes=%zu\n",bonds.size(),bonds.dump().size());
                host.close();
                r.renderer.close();
                return 0;
            }
            if (crowd) {
                if (game.workers != 12) throw std::runtime_error("Crowd hire: " + reply["note"].dump());
                for (int i = 1; i <= 12; ++i) {
                    const float angle = i * .5f;
                    reply = send({{"action","plant"},{"crop",0},{"x",x+5.f*std::sin(angle)},
                                  {"z",z+5.f*std::cos(angle)}});
                }
                std::printf("Crowd workers=%d plants=%d\n", game.workers, game.plants);
            }
            auto target = reply.at("defense").at("crops").at(0);
            WorldCamera camera;
            camera.x=target.at(1); camera.z=target.at(2);
            camera.y=frame.heightAt(camera.x,camera.z)+1.15f;
            camera.yaw=.35f;
            if (farm || town) {
                std::unordered_set<std::string> seen;
                const std::unordered_set<std::string> required = town ?
                    std::unordered_set<std::string>{"village-center","village-wall","village-hire","village-arrival","village-bless","village-repair"} :
                    std::unordered_set<std::string>{"village-soil","village-seed","village-splash","village-leaf",
                                                    "village-lift","village-step","village-delivery"};
                camera.pitch = town ? .57f : .41f;
                auto contacts = [&](const std::string &kind) {
                    return std::count_if(live.worldEffects().begin(),live.worldEffects().end(),
                                         [&](const auto &e){return e.kind == kind;});
                };
                if (town && (contacts("village-center") != 1 || contacts("village-hire") != 1))
                    throw std::runtime_error("Missing placement or hiring confirmation");
                bool restored = false;
                for (int tick = 0; tick < 1950; ++tick) {
                    if (town && tick == 9) {
                        const J wall = {{"action","wall"},{"material",1},{"startX",x},{"startZ",z-6},
                                        {"x",x+4.4},{"z",z-6}};
                        reply = send(wall);
                        const auto count = contacts("village-wall");
                        if (!count) throw std::runtime_error("Wall not built: "+reply.at("note").dump());
                        reply = send(wall);
                        if (reply.at("note") == "" || contacts("village-wall") != count)
                            throw std::runtime_error("Rejected wall replayed");
                    }
                    if (town && !restored && seen.count("village-arrival") && tick > 250) {
                        // Test-only checkpoint in memory. Exercise the actual commands after reopening.
                        auto saved = send({{"action","save"}});
                        auto copy = nlohmann::ordered_json::parse(saved.at("save").get<std::string>());
                        auto &building = copy.at("structures").at(0);
                        building["hp"] = building.at("maxHp").get<int>()/2;
                        copy.at("awakenings")["progress"] = 100;
                        copy.at("awakenings")["enabled"] = true;
                        host.close();
                        host.open();
                        reply = send({{"action","start"},{"snapshot",copy.dump()}});
                        if (reply.contains("village")) throw std::runtime_error("Restored stale contacts");
                        reply = send({{"action","repair"},{"targetId",building.at("id").get<std::string>()}});
                        if (reply.at("note") != "" || contacts("village-repair"))
                            throw std::runtime_error("Invalid repair request: "+reply.at("note").dump());
                        reply = send({{"action","bless"},{"targetId",target.at(0)}});
                        if (contacts("village-bless") != 1 || contacts("blessing") != 1)
                            throw std::runtime_error("Blessing not applied: "+reply.at("note").dump());
                        restored = true;
                    }
                    reply = send({{"action","advance"},{"seconds",.15}});
                    for (const auto &e : live.worldEffects()) {
                        if (!required.count(e.kind) || e.age < (town ? .26f : .12f) || !seen.insert(e.kind).second) continue;
                        camera.distance = e.kind == "village-center" ? 12.f : town ? 7.f : 5.f;
                        camera.x = e.x; camera.y = e.y + .78f; camera.z = e.z;
                        camera.yaw = e.kind == "village-step" ? 1.5f : .35f;
                        std::vector<uint8_t> off, on;
                        auto captureState = [&](std::vector<uint8_t> &pixels) {
                            const auto deadline = SDL_GetTicks() + 15000;
                            do {
                                if (!r.renderer.update(live.actors(),frame.night,&frame.items) || !capture(r,camera,pixels))
                                    throw std::runtime_error(r.renderer.error);
                                if (SDL_GetTicks() > deadline) throw std::runtime_error("Farm upload timeout");
                            } while (r.renderer.pendingActors());
                        };
                        auto filtered = live.worldEffects();
                        filtered.erase(std::remove_if(filtered.begin(),filtered.end(),[&](const auto &item){
                            return town ? item.kind == e.kind : item.kind.rfind("village-",0) == 0;
                        }),filtered.end());
                        r.renderer.effects(filtered);
                        captureState(off);
                        r.renderer.effects(live.worldEffects());
                        captureState(on);
                        const auto delta = changed(off,on);
                        std::printf("%s time=%.2f location=%.2f,%.2f changed=%zu\n",e.kind.c_str(),game.time,e.x,e.z,delta);
                        if (delta < 12) throw std::runtime_error("Invisible contact: " + e.kind);
                        if (!saveParityPng(folder,e.kind+"-off.png",off) || !saveParityPng(folder,e.kind+"-on.png",on))
                            throw std::runtime_error("Farm PNG");
                    }
                    if (seen.count(town ? "village-repair" : "village-delivery")) break;
                }
                for (const auto &kind : required)
                    if (!seen.count(kind)) throw std::runtime_error(std::string("Missing contact: ")+kind);
                host.close();
                r.renderer.close();
                return 0;
            }
            if (input) {
                // Feed the gameplay controls rather than moving the render camera between samples.
                for (int i = 0; i < 180; ++i) reply = send({{"action","advance"},{"seconds",.15}});
                auto &view = controls.camera;
                view = camera;
                view.distance = 9.f;
                view.pitch = .36f;
                const auto initial = view;
                std::string planter;
                bool watered = false;
                J first;
                std::vector<uint8_t> image;
                for (int i = 0; i <= 175; ++i) {
                    if (i) reply = send({{"action","advance"},{"seconds",.04}});
                    if (i == 75 || i == 95) {
                        reply = send({{"action","growth"},{"targetId",target.at(0)}});
                        const auto &gesture = reply.at("gesture");
                        std::printf("frame=%d gesture=%s note=%s\n", i, gesture.dump().c_str(), reply.at("note").dump().c_str());
                        if (i == 75) {
                            if (gesture.is_null() || gesture.at("kind") != "growth")
                                throw std::runtime_error("Grow input cast not confirmed");
                            first = gesture;
                        } else if (gesture != first || reply.at("note") == "") {
                            throw std::runtime_error("Overlapping request restarted Grow");
                        }
                    }
                    if (i == 78 || i == 90) {
                        SDL_Event key{};
                        key.type = i == 78 ? SDL_EVENT_KEY_DOWN : SDL_EVENT_KEY_UP;
                        key.key.key = SDLK_E;
                        controls.event(key);
                    }
                    if (i == 85) {
                        SDL_Event wheel{};
                        wheel.type = SDL_EVENT_MOUSE_WHEEL;
                        wheel.wheel.y = -1.f;
                        controls.event(wheel);
                    }
                    controls.update(.04f);
                    if (i >= 90 && (std::abs(view.yaw - initial.yaw - .48f) > .001f ||
                                    view.distance <= initial.distance || std::hypot(view.x-initial.x,view.z-initial.z) > .01f))
                        throw std::runtime_error("Camera input blocked or overwritten");
                    int spirits = 0, trails = 0;
                    for (const auto &a : live.actors()) {
                        if (a.id == "summoned-guardian") ++spirits;
                        if (a.clip == "plant" && i < 75) planter = a.id;
                        if (a.id == planter && a.clip == "water" && i >= 75 && i < 95) watered = true;
                        if (a.clip != "idle" && (a.lift || a.glance)) throw std::runtime_error("Interrupted task");
                    }
                    for (const auto &e : live.worldEffects()) if (e.kind == "cast-growth") ++trails;
                    if (spirits != int(!reply.at("gesture").is_null()) || trails != spirits)
                        throw std::runtime_error("Duplicate or stale Grow");
                    r.renderer.effects(live.worldEffects());
                    const auto deadline = SDL_GetTicks() + 15000;
                    do {
                        if (!r.renderer.update(live.actors(),frame.night,&frame.items) || !capture(r,view,image,i*.04f))
                            throw std::runtime_error(r.renderer.error);
                        if (SDL_GetTicks() > deadline) throw std::runtime_error("Grow input upload timeout");
                    } while (r.renderer.pendingActors());
                    if (!saveParityPng(folder, std::to_string(1000+i)+".png", image)) throw std::runtime_error("PNG");
                }
                if (!watered || !reply.at("gesture").is_null()) throw std::runtime_error("Task or exit not observed");
                std::printf("Grow input: %s plant -> water, yaw=%.3f distance=%.3f\n",planter.c_str(),view.yaw,view.distance);
                for (int i = 0; i < 1400; ++i) {
                    reply = send({{"action","advance"},{"seconds",.15}});
                    if (std::none_of(live.worldEffects().begin(),live.worldEffects().end(),
                                     [](const auto &e){ return e.kind == "growth"; })) break;
                }
                reply = send({{"action","growth"},{"targetId",target.at(0)}});
                std::printf("recast at %.2f gesture=%s note=%s\n",game.time,reply.at("gesture").dump().c_str(),
                            reply.at("note").dump().c_str());
                if (reply.at("gesture").is_null() || reply.at("gesture").at("at") <= first.at("at"))
                    throw std::runtime_error("Second Grow not confirmed");
                host.close();
                r.renderer.close();
                return 0;
            }
            auto record = [&](const std::string &label) {
                r.renderer.effects(live.worldEffects());
                const auto deadline=SDL_GetTicks()+15000;
                std::vector<uint8_t> image;
                for (bool wide : {false,true}) {
                    camera.distance=wide?24.f:9.f; camera.pitch=wide?(crowd ? 1.1f : .72f):.36f;
                    do {
                        if (!r.renderer.update(live.actors(),frame.night,&frame.items) || !capture(r,camera,image))
                            throw std::runtime_error(r.renderer.error);
                        if (SDL_GetTicks()>deadline) throw std::runtime_error("actor upload timeout");
                    } while (r.renderer.pendingActors());
                    if (!saveParityPng(folder,label+(wide?"-wide.png":"-near.png"),image)) throw std::runtime_error("PNG");
                }
                std::printf("%s elapsed=%.2f actors=%s gesture=%s\n",label.c_str(),game.time,reply["actors"].dump().c_str(),reply["gesture"].dump().c_str());
            };
            bool mature = false;
            auto nearby = [&] {
                return std::count_if(live.actors().begin(), live.actors().end(), [&](const auto &a) {
                    return a.id.rfind("worker-", 0) == 0 && std::hypot(a.x-camera.x,a.z-camera.z) < 11.f;
                });
            };
            for(int i=0;i<(field || crowd ? 1800 : 360);++i){
                reply=send({{"action","advance"},{"seconds",.15}});
                if (crowd) {
                    if (nearby() >= 8) break;
                    continue;
                }
                if (field) {
                    for (const auto &item : frame.items) {
                        if (item.mesh.rfind("crop:", 0) == 0 && item.mesh.back() >= '4' &&
                            std::hypot(item.x-camera.x,item.z-camera.z) < .1f) {
                            std::printf("Grow target %s at %.2f\n", item.mesh.c_str(), game.time);
                            mature = true;
                            break;
                        }
                    }
                    if (mature) break;
                    continue;
                }
                if(i>225 && std::any_of(live.actors().begin(),live.actors().end(),[&](const auto &a){
                    return a.clip=="idle" && std::hypot(a.x-camera.x,a.z-camera.z)<7;
                }))break;
            }
            if (field && !mature) throw std::runtime_error("No late-stage crop: " + reply["placed"]["plants"].dump());
            if (crowd) {
                if (nearby() < 8) throw std::runtime_error("Workers did not reach the field");
                // The first planting may already have been harvested by the time the crew arrives.
                target = reply.at("defense").at("crops").at(0);
                camera.x = target.at(1); camera.z = target.at(2);
                camera.y = frame.heightAt(camera.x,camera.z) + 1.15f;
            }
            record("before");
            if (crowd) controls.live.speed = 5;
            bool glanced=false;
            const char *spell = multiply ? "multiply" : "growth";
            reply=send({{"action",spell},{"targetId",target.at(0)}});
            if(reply["gesture"].is_null() || reply["gesture"].at("kind") != spell)
                throw std::runtime_error("Cast rejected: "+reply["note"].dump());
            record("cast");
            const auto cast = reply.at("gesture");
            for(int i=1;i<=(crowd ? 30 : 16);i++){
                reply=send({{"action","advance"},{"seconds",crowd ? controls.live.speed / 60. : .15}});
                if (field && i == 2) {
                    const auto count = reply.at("placed").at("plants").size();
                    for (int site = 1; site <= 16; ++site) {
                        const float angle = site * .4f;
                        reply = send({{"action","plant"},{"crop",0},{"x",camera.x+3.f*std::sin(angle)},
                                      {"z",camera.z+3.f*std::cos(angle)}});
                        if (reply.at("placed").at("plants").size() > count) break;
                    }
                    if (reply.at("placed").at("plants").size() != count + 1 || reply.at("gesture") != cast)
                        throw std::runtime_error("Plant during Grow failed: " + reply["note"].dump());
                    std::printf("Plant accepted during Grow at %.2f\n", game.time);
                }
                int watching=0;
                for(const auto &a:live.actors())if(a.lift>0){
                    if(a.clip!="idle")throw std::runtime_error("Task interrupted by Grow");
                    ++watching;
                }
                if(watching>1)throw std::runtime_error("Synchronized Grow observers");
                glanced |= watching==1;
                if (crowd && i == 9) {
                    record("peak");
                    // Pair the exact same campaign poses with and without the visual cast.
                    auto plain = live.actors();
                    plain.erase(std::remove_if(plain.begin(), plain.end(), [](const auto &a) {
                        return a.id == "summoned-guardian";
                    }), plain.end());
                    for (auto &a : plain) a.glance = a.lift = a.torsoTurn = a.torsoTilt = 0;
                    std::printf("Crowd nearby=%d plants=%d speed=%d\n", int(nearby()), game.plants, controls.live.speed);
                    if (nearby() < 8 || live.actors().size() != plain.size()+1 || game.plants < 3)
                        throw std::runtime_error("Crowd scenario did not reach target load");
                    auto original = plain;
                    std::unordered_set<Uint32> identities;
                    for (auto &a : original) {
                        if (a.faceTraits) identities.insert(a.faceTraits);
                        a.faceTraits = 0;
                    }
                    if (identities.size() < 8) throw std::runtime_error("Missing individual faces");
                    std::printf("FACE identities=%zu\n",identities.size());
                    r.renderer.effects({});
                    for (bool enabled : {false,true}) {
                        const auto &actors = enabled ? plain : original;
                        const auto name = enabled ? "identity-on" : "identity-off";
                        const auto start = Clock::now();
                        if (!profileFrames(r,camera,name,[&](WorldCamera &,int,float){
                            return r.renderer.update(actors,frame.night,&frame.items);
                        })) return 1;
                        reportMemory(name,elapsedMs(start));
                    }
                    for (bool active : {false, true}) {
                        const auto &actors = active ? live.actors() : plain;
                        const char *label = active ? "grow-on" : "grow-off";
                        if (active) r.renderer.effects(live.worldEffects());
                        else r.renderer.effects({});
                        const auto begin = Clock::now();
                        if (!profileFrames(r, camera, label, [&](WorldCamera &, int, float) {
                            return r.renderer.update(actors, frame.night, &frame.items);
                        })) return 1;
                        reportMemory(label, elapsedMs(begin));
                    }
                }
                if (crowd ? (i==4 || i==15 || i==30) : (i==2 || i==5 || i==8 || i==16))
                    record("step-"+std::to_string(i));
            }
            std::printf("%s observer: %s\n",multiply ? "Multiply" : "Grow",glanced?"yes":"none available");
            if (!reply.at("gesture").is_null() || std::any_of(live.actors().begin(), live.actors().end(),
                [](const auto &a) { return a.id == "summoned-guardian" || a.lift || a.glance; }))
                throw std::runtime_error("Grow gesture outlived the cast");
            host.close();
            r.renderer.close();
            return 0;
        }
        if (argc >= 2 && std::strcmp(argv[1], "--raid-motion") == 0) {
            if (argc != 4 && argc != 5)
                return 1;
            const auto directory = argc == 5 ? fs::u8path(argv[4]) : fs::path{};
            if (!directory.empty() && !fs::is_directory(directory))
                return 1;
            const bool ok = checkRaidRender(r, fs::u8path(argv[2]), fs::u8path(argv[3]), directory);
            r.renderer.close();
            return ok ? 0 : 1;
        }
        if (const char *digDir = SDL_getenv("WG_DIG_CAPTURE_DIR")) {
            if (!*digDir || !checkDigCapture(r, fs::u8path(digDir))) return 1;
            std::puts("PASS Dig offscreen capture");
            return 0;
        }
        std::vector<uint8_t> previous;
        for (int biome = 0; biome < 6; ++biome) {
            TempProfile temp;
            Profile profile;
            profile.root = temp.root;
            auto pending = profile.prepareStart(biome, biome % 5, true);
            const Campaign game = pending->preview();
            WorldFrame frame = generateWorld(game);
            populateWorld(frame, game);
            if (frame.biome != biome || frame.culture != biome % 5 || frame.items.empty() ||
                frame.chunks.empty()) {
                std::fprintf(stderr, "ERROR bioma %d: identidad incorrecta o mundo vacío\n", biome);
                return 1;
            }
            const bool measure = biome == 0 && SDL_getenv("WG_WORLD_PROFILE");
            const auto start = Clock::now();
            if (!r.renderer.load(frame)) {
                fail("load mundo", r.renderer.error);
                return 1;
            }
            if (argc >= 2 && std::strcmp(argv[1], "--motion") == 0) {
                const bool ok = argc == 3 && checkMotionRender(r, frame, fs::u8path(argv[2]));
                r.renderer.close();
                return ok ? 0 : 1;
            }
            if (argc == 2 && std::strcmp(argv[1], "--reveal") == 0) {
                const bool ok = checkWorldReveal(r, frame, game);
                r.renderer.close();
                return ok ? 0 : 1;
            }
            WorldCamera camera;
            camera.x = frame.x;
            camera.y = frame.heightAt(frame.x, frame.z) + .18f;
            camera.z = frame.z;
            camera.yaw = .5f;
            camera.pitch = .68f;
            camera.distance = 38.f;
            std::vector<uint8_t> first, moved;
            if (!capture(r, camera, first, 0.f, nullptr, !measure))
                return 1;
            if (measure)
                reportMemory("first-frame", elapsedMs(start));
            if (!measure) {
                // Both paths must give identical pixels at a fixed time. Try again after cancellation.
                const auto dir = std::filesystem::u8path(SDL_GetBasePath());
                auto stop = std::make_shared<std::atomic_bool>(true);
                try {
                    WorldRenderer::readAssets(frame, dir, stop);
                    throw std::logic_error("Cancelled world published");
                } catch (const std::runtime_error &) {
                    SDL_ClearError();
                }
                stop->store(false);
                r.renderer.close();
                auto draft = std::async(std::launch::async, [&] {
                    return WorldRenderer::readAssets(frame, dir, stop);
                });
                if (!r.renderer.load(frame, draft.get()) || !capture(r, camera, moved) || moved != first) {
                    fail("Cambio de imagen al preparar el mundo en segundo plano", r.renderer.error);
                    return 1;
                }
            }
            if (!measure && !incrementalParity(r, frame, camera, first)) return 1;
            if (biome == 0) {
                // Isolate skinning: same camera, illumination, water and wind.
                // Both samples must differ from a static pose at the same spot.
                WorldCamera close = camera;
                close.x += 23;
                close.distance = 8.5f;
                close.pitch = .43f;
                float y = frame.heightAt(close.x, close.z);
                close.y = y + 1.25f;
                std::vector<uint8_t> bare, initial, animated;
                if (!capture(r, close, bare))
                    return 1;
                WorldEffect shield{"shield", close.x, y, close.z, 1.95f, 1.f, 20.f};
                r.renderer.effects({shield});
                if (!capture(r, close, initial) || changed(bare, initial) < 200) {
                    fail("Missing shield dome", r.renderer.error);
                    return 1;
                }
                shield.age = shield.duration;
                r.renderer.effects({shield});
                if (!capture(r, close, animated) || changed(bare, animated) != 0) {
                    fail("Expired shield still visible", r.renderer.error);
                    return 1;
                }
                r.renderer.effects({});
                for (const char *gesture : {"Spell_Grow", "Spell_Multiply", "Spell_Shield", "Spell_Attack"}) {
                    WorldActor spirit{"spirit", "guardian", gesture, close.x, y + 1.6f, close.z,
                                      0,        .60f,       2.4f,    0,       {}};
                    if (!reveal(r, close, spirit, frame.night, bare, initial,
                                spirit.clip == "Spell_Grow")) {
                        fail(gesture, r.renderer.error);
                        return 1;
                    }
                    spirit.time = 1.07f;
                    if (!r.renderer.update({spirit}, frame.night) || !capture(r, close, animated) ||
                        changed(bare, initial) < 100 || changed(initial, animated) < 30) {
                        fail(gesture, "Missing Guardian gesture");
                        return 1;
                    }
                }
                // The HUD is specified in output pixels even when the world supersamples.
                auto sameOutsidePortrait = [](const auto &a, const auto &b) {
                    for (Uint32 z = 0; z < H; ++z) for (Uint32 x = 0; x < W; ++x) {
                        if (x >= 12 && x < 150 && z >= 214 && z < 352) continue;
                        const size_t p = (z * W + x) * 4;
                        if (std::memcmp(&a[p], &b[p], 4)) return false;
                    }
                    return true;
                };
                r.renderer.tutorialPortrait(12, 214, 138, .25f);
                if (!r.renderer.update({},frame.night) || !capture(r,close,initial)) return 1;
#ifdef WILD_GUARDIAN_FACE_BANK
                // Same camera, time and untouched portrait: isolate facial deformation.
                const auto *faces = r.renderer.tutorialFaceUnit();
                if (!faces) {
                    fail("Missing optional tutorial face bank", r.renderer.error);
                    return 1;
                }
                const char *output = SDL_getenv("WG_WORLD_PARITY_DIR");
                if (output && !saveParityPng(fs::u8path(output), "face-rest.png", initial)) return 1;
                GuardianFaceFrame blink;
                blink.blink = 1;
                r.renderer.tutorialFace(blink);
                if (!r.renderer.update({}, frame.night) || !capture(r, close, animated) || !changed(initial, animated)) {
                    fail("Missing tutorial blink", r.renderer.error);
                    return 1;
                }
                if (output && !saveParityPng(fs::u8path(output), "face-blink.png", animated)) return 1;
                for (const auto &voice : {std::pair<const char *, const char *>{"ES_01", "es"},
                                          {"EN_01", "en"}}) {
                    const auto face = faces->sample(voice.first, voice.second, .4, .25, true, false,
                                                    false, false);
                    if (!face) return 1;
                    r.renderer.tutorialPortrait(12, 214, 138, .25f);
                    r.renderer.tutorialFace(*face);
                    if (!r.renderer.update({}, frame.night) || !capture(r, close, animated)) return 1;
                    const auto differences = changed(initial, animated);
                    std::printf("FACE %s changed_pixels=%zu\n", voice.first, differences);
                    if (!differences) {
                        fail("Face sample produced no visible change", voice.first);
                        return 1;
                    }
                    if (!sameOutsidePortrait(initial, animated)) return 1;
                    if (output && !saveParityPng(fs::u8path(output), std::string("face-") + voice.first + ".png", animated))
                        return 1;
                    // The next portrait starts neutral; speech must not persist.
                    r.renderer.tutorialPortrait(12, 214, 138, .25f);
                    if (!r.renderer.update({}, frame.night) || !capture(r, close, animated) ||
                        animated != initial) {
                        fail("Stale tutorial face", voice.first);
                        return 1;
                    }
                }
#endif
                // Hold the camera, vortex and model clock fixed. Only speech may change the portrait.
                const auto *cues = r.renderer.tutorialGestures();
                if (!cues) {
                    fail("Missing tutorial voice rig", r.renderer.error);
                    return 1;
                }
#ifdef WILD_GUARDIAN_FACE_BANK
                if (const char *dir = SDL_getenv("WG_GUIDE_CAPTURE")) {
                    const auto folder = fs::u8path(dir);
                    if (!fs::is_directory(folder) || !fs::is_empty(folder)) return 1;
                    for (int i = 0; i < 175; ++i) {
                        const double t = i / 25.;
                        r.renderer.tutorialPortrait(140,0,360,float(t));
                        if (auto gesture = cues->sample("ES_01","es",t,t,true,false))
                            r.renderer.tutorialGesture(*gesture);
                        if (auto expression = faces->sample("ES_01","es",t,t,true,false,false,false))
                            r.renderer.tutorialFace(*expression);
                        if (!r.renderer.update({},frame.night) || !capture(r,close,animated) ||
                            !saveParityPng(folder,std::to_string(1000+i)+".png",animated)) return 1;
                    }
                    r.renderer.tutorialPortrait(12,214,138,.25f);
                }
#endif
                const auto explain = cues->sample("ES_01", "es", .25, 2.9, true, false);
                if (!explain || explain->gestureWeight <= 0)
                    return 1;
                r.renderer.tutorialGesture(*explain);
                if (!r.renderer.update({}, frame.night) || !capture(r, close, animated) ||
                    changed(initial, animated) < 60) {
                    fail("Missing speech pose", r.renderer.error);
                    return 1;
                }
                r.renderer.tutorialPortrait(12, 214, 138, .25f);
                if (!r.renderer.update({}, frame.night) || !capture(r, close, animated) || animated != initial) {
                    fail("Stale speech pose", r.renderer.error);
                    return 1;
                }
                // The idle pose repeats at 12 seconds. Only the vortex should move.
                r.renderer.tutorialPortrait(12, 214, 138, 12.25f);
                if (!capture(r, close, animated) || changed(initial, animated) < 60) {
                    fail("Missing luminous vortex", r.renderer.error);
                    return 1;
                }
                r.renderer.tutorialPortrait(12, 214, 138, 1.8f);
                if (!capture(r,close,animated) || changed(bare,initial)<450 || changed(initial,animated)<60) {
                    fail("Missing animated tutorial guide", r.renderer.error);
                    return 1;
                }
                if (!sameOutsidePortrait(initial, bare)) {
                    fail("Tutorial guide outside HUD", r.renderer.error);
                    return 1;
                }
                r.renderer.tutorialPortrait(0,0,0,0);
                if (!capture(r,close,animated) || changed(bare,animated)!=0) return 1;
                WorldRenderer::GuideFlight flight{close.x, y + 1.6f, close.z,       close.yaw, 2.4f,
                                                  3.8f,    1,        close.x + 2.f, y,         close.z};
                r.renderer.tutorialFlight(flight);
                if (!r.renderer.update({}, frame.night) || !capture(r, close, initial))
                    return 1;
                r.renderer.tutorialGesture(*explain);
                if (!r.renderer.update({}, frame.night) || !capture(r, close, animated) ||
                    changed(initial, animated) < 60) {
                    fail("Missing speech in flight", r.renderer.error);
                    return 1;
                }
                const auto speaking = animated;
#ifdef WILD_GUARDIAN_FACE_BANK
                const auto inFlight = faces->sample("ES_01", "es", .4, .25, true, false, false, false);
                if (!inFlight) return 1;
                r.renderer.tutorialFace(*inFlight);
                if (!r.renderer.update({}, frame.night) || !capture(r, close, animated)) return 1;
                const auto motion = changed(speaking, animated);
                std::printf("FACE flight changed_pixels=%zu\n", motion);
                if (!motion) {
                    fail("Missing facial motion in flight", r.renderer.error);
                    return 1;
                }
                if (output && !saveParityPng(fs::u8path(output), "face-flight.png", animated)) return 1;
                r.renderer.tutorialPortrait(0, 0, 0, 0);
                r.renderer.tutorialFlight(flight);
                r.renderer.tutorialGesture(*explain);
                if (!r.renderer.update({}, frame.night) || !capture(r, close, animated) || animated != speaking)
                    return 1;
                // A spell uses the same WGA. Only the tutorial portrait may change.
                WorldActor caster{"caster", "guardian", "Spell_Grow", close.x, y + 1.6f, close.z,
                                  0, .60f, 2.4f, 0, {}};
                r.renderer.tutorialPortrait(12, 214, 138, .25f);
                std::vector<uint8_t> casting;
                if (!r.renderer.update({caster}, frame.night) || !capture(r, close, casting)) return 1;
                r.renderer.tutorialFace(blink);
                if (!r.renderer.update({caster}, frame.night) || !capture(r, close, animated) ||
                    !changed(casting, animated)) return 1;
                if (!sameOutsidePortrait(casting, animated)) {
                    fail("Tutorial face leaked into spell", r.renderer.error);
                    return 1;
                }
                r.renderer.tutorialPortrait(0, 0, 0, 0);
                r.renderer.tutorialGesture(*explain);
#endif
                flight.targetX -= 4.f;
                r.renderer.tutorialFlight(flight);
                if (!r.renderer.update({}, frame.night) || !capture(r, close, animated) ||
                    changed(bare, initial) < 450 || changed(speaking, animated) < 60) {
                    fail("Missing directional guardian pose during speech", r.renderer.error);
                    return 1;
                }
                r.renderer.tutorialPortrait(0, 0, 0, 0);
                r.renderer.tutorialFlight(flight);
                if (!r.renderer.update({}, frame.night) || !capture(r, close, animated) ||
                    changed(bare, initial) < 450 || changed(initial, animated) < 60) {
                    fail("Missing directional guardian pose", r.renderer.error);
                    return 1;
                }
                r.renderer.tutorialPortrait(0, 0, 0, 0);
                if (!r.renderer.update({}, frame.night) || !capture(r, close, animated) ||
                    changed(bare, animated) != 0)
                    return 1;
                for (const char *model : {"youngMale", "youngFemale", "olderMale", "olderFemale", "buffalo",
                                          "rhino", "hyena", "lion", "warthog"}) {
                    WorldActor a{"example", model, "walk", close.x, y + .025f, close.z,
                                 1.f,       0.f,   1.f,    0.f,     {}};
                    const auto begin = Clock::now();
                    if (!reveal(r, close, a, frame.night, bare, initial, true)) {
                        fail(model, r.renderer.error);
                        return 1;
                    }
                    if (measure)
                        reportMemory(model, elapsedMs(begin));
                    a.time = .27f;
                    if (!r.renderer.update({a}, frame.night) || !capture(r, close, animated)) {
                        fail(model, r.renderer.error);
                        return 1;
                    }
                    auto present = changed(bare, initial), motion = changed(initial, animated);
                    if (const char *folder = SDL_getenv("WG_ACTOR_CAPTURE")) {
                        auto file = std::filesystem::u8path(folder) / (std::string(model) + ".png");
                        auto *image =
                            SDL_CreateSurfaceFrom(W, H, SDL_PIXELFORMAT_RGBA32, animated.data(), W * 4);
                        if (!image || !SDL_SavePNG(image, file.u8string().c_str())) {
                            SDL_DestroySurface(image);
                            fail("actor capture", SDL_GetError());
                            return 1;
                        }
                        SDL_DestroySurface(image);
                        if (a.model.find("Male") == std::string::npos && a.model.find("Female") == std::string::npos) {
                            WorldCamera study = close;
                            study.distance = 5.4f;
                            study.pitch = .23f;
                            for (bool night : {false, true}) {
                                std::vector<uint8_t> pixels;
                                if (!r.renderer.update({a}, night ? 1.f : 0.f) || !capture(r, study, pixels) ||
                                    !saveParityPng(fs::u8path(folder), a.model+(night ? "-night.png" : "-day.png"), pixels))
                                    return 1;
                            }
                            if (!r.renderer.update({a}, frame.night)) return 1;
                        }
                    }
                    std::printf("%s: visible=%zu animated=%zu\n", model, present, motion);
                    if (present < 100 || motion < 30)
                        return 1;
                    if (!measure && (a.model.find("Male") != std::string::npos ||
                                     a.model.find("Female") != std::string::npos)) {
                        WorldCamera portrait = close;
                        portrait.distance = 4.f;
                        portrait.pitch = .12f;
                        a.clip = "idle";
                        a.yaw = portrait.yaw;
                        {
                            auto study = portrait;
                            study.distance = 2.25f;
                            study.pitch = .06f;
                            auto face = a;
                            face.faceTraits = 0x80808080u;
                            if (face.model == "youngFemale") {
                                auto eyes = study;
                                eyes.pitch = .01f;
                                eyes.y = y + 1.33f;
                                eyes.distance = 1.10f;
                                std::vector<uint8_t> open, prior;
                                for (int step : {0, 1, 2, 3, 4, 0}) {
                                    face.blink = step*.25f;
                                    std::vector<uint8_t> view;
                                    if (!r.renderer.update({face},frame.night) || !capture(r,eyes,view))
                                        return 1;
                                    if (!step && !open.empty()) {
                                        if (view != open) return 1;
                                        break;
                                    }
                                    if (!step) open = view;
                                    else if (changed(prior,view)<20) return 1;
                                    if (const char *dir = SDL_getenv("WG_ACTOR_CAPTURE"))
                                        if (!saveParityPng(fs::u8path(dir),"youngFemale-lids-"+
                                                std::to_string(step*25)+".png",view)) return 1;
                                    if (const char *dir = SDL_getenv("WG_ACTOR_CAPTURE")) {
                                        auto side = eyes;
                                        side.yaw += .88f;
                                        if (!capture(r,side,prior) ||
                                            !saveParityPng(fs::u8path(dir),"youngFemale-oblique-"+
                                                std::to_string(step*25)+".png",prior)) return 1;
                                    }
                                    prior = std::move(view);
                                }
                            }
                            for (const std::string mood : {"joy","fatigue","concern","relief"}) {
                                auto actor = face;
                                actor.expressMood(mood=="joy",mood=="fatigue",mood=="concern",mood=="relief",false);
                                std::vector<uint8_t> image;
                                if (!r.renderer.update({actor},frame.night) || !capture(r,study,image)) return 1;
                                if (const char *dir = SDL_getenv("WG_ACTOR_CAPTURE"))
                                    if (!saveParityPng(fs::u8path(dir),a.model+"-"+mood+".png",image)) return 1;
                            }
                            std::vector<uint8_t> neutral, pixels;
                            for (const std::string expr : {"neutral","eyes","smile","surprise","effort","fear"}) {
                                face.gazeX = expr == "eyes" ? .95f : 0;
                                face.gazeY = expr == "surprise" ? .8f : 0;
                                face.smile = expr == "smile" ? 1.f : expr == "fear" ? -.55f : expr == "effort" ? -.22f : 0;
                                face.mouth = expr == "smile" || expr == "effort" ? .18f : expr == "surprise" ? .38f : expr == "fear" ? .55f : 0;
                                if (!r.renderer.update({face},frame.night) || !capture(r,study,pixels)) return 1;
                                if (expr == "neutral") neutral = pixels;
                                else if (changed(neutral,pixels)<10) {
                                    fail("Missing facial expression",a.model+"/"+expr);
                                    return 1;
                                }
                                if (const char *dir = SDL_getenv("WG_ACTOR_CAPTURE"))
                                    if (!saveParityPng(fs::u8path(dir),a.model+"-"+expr+".png",pixels)) return 1;
                            }
                        }
                        if (const char *dir = SDL_getenv("WG_ACTOR_CAPTURE")) {
                            auto study = portrait;
                            study.distance = 2.25f;
                            study.pitch = .06f;
                            for (bool night : {false,true}) {
                                std::vector<uint8_t> pixels;
                                if (!r.renderer.update({a},night ? 1.f : 0.f) || !capture(r,study,pixels) ||
                                    !saveParityPng(fs::u8path(dir),a.model+(night ? "-night.png" : "-day.png"),pixels))
                                    return 1;
                            }
                        }
                        std::vector<uint8_t> rest, look, back;
                        auto sample = [&](float turn, float lift, std::vector<uint8_t> &pixels) {
                            a.glance = turn;
                            a.lift = lift;
                            return r.renderer.update({a}, frame.night) && capture(r, portrait, pixels);
                        };
                        if (!sample(0, 0, rest) || !sample(.56f, .22f, look) || !sample(0, 0, back) ||
                            changed(rest, look) < 50 || rest != back) {
                            fail("Idle glance or recovery", model);
                            return 1;
                        }
                        std::printf("GLANCE %s changed=%zu restored=1\n", model, changed(rest, look));
                        std::vector<uint8_t> half, closed;
                        a.blink = .5f;
                        if (!sample(0,0,half)) return 1;
                        a.blink = 1;
                        if (!sample(0,0,closed)) return 1;
                        a.blink = 0;
                        if (!sample(0,0,back) || rest != back || changed(rest,half) < 5 || changed(half,closed) < 5) {
                            fail("Missing blink or failed reopening",model);
                            return 1;
                        }
                        std::printf("BLINK %s changed=%zu reopened=1\n", model, changed(rest,closed));
                        // Exercise multiple identities on the same resident asset and pose.
                        for (Uint32 traits : {0x35d94bedu,0xd0399526u,0xc6ef4828u,0x2a1beaceu}) {
                            a.faceTraits = traits;
                            std::vector<uint8_t> face, shut;
                            if (!sample(0,0,face) || changed(rest,face)<50 ||
                                !std::equal(rest.begin()+W*H*3,rest.end(),face.begin()+W*H*3)) return 1;
                            a.blink = 1;
                            if (!sample(0,0,shut) || changed(face,shut)<20) return 1;
                            a.blink = 0;
                            if (!sample(0,0,back) || face != back) return 1;
                            if (const char *dir = SDL_getenv("WG_ACTOR_CAPTURE")) {
                                const auto label = a.model+"-"+std::to_string(traits);
                                if (!saveParityPng(fs::u8path(dir),label+".png",face) ||
                                    !saveParityPng(fs::u8path(dir),label+"-blink.png",shut)) return 1;
                            }
                        }
                        a.faceTraits = 0;
                        std::printf("IDENTITY %s variants=4 blink=ok lower-quarter=identical\n",model);
                        if (const char *dir = SDL_getenv("WG_ACTOR_CAPTURE")) {
                            if (!saveParityPng(fs::u8path(dir), a.model+"-half.png", half) ||
                                !saveParityPng(fs::u8path(dir), a.model+"-closed.png", closed)) return 1;
                        }
                        // Compare the same head turn with and without the delayed shoulder motion.
                        std::vector<uint8_t> shoulders, carrying, carryingAgain;
                        a.torsoTurn = .16f;
                        a.torsoTilt = .05f;
                        if (!sample(.56f,.22f,shoulders) || changed(look,shoulders) < 30) {
                            fail("Missing shoulder motion",model);
                            return 1;
                        }
                        a.clip = "carry";
                        if (!sample(.56f,.22f,carrying)) return 1;
                        a.torsoTurn = a.torsoTilt = 0;
                        if (!sample(0,0,carryingAgain) || carrying != carryingAgain) {
                            fail("Gesture changed crate grip",model);
                            return 1;
                        }
                        a.clip = "idle";
                        std::printf("TORSO %s changed=%zu carry=identical\n",model,changed(look,shoulders));
                        if (const char *dir = SDL_getenv("WG_ACTOR_CAPTURE"))
                            if (!saveParityPng(fs::u8path(dir), a.model+"-shoulders.png", shoulders)) return 1;
                        a.restTurn = .09f;
                        a.restTilt = -.04f;
                        std::vector<uint8_t> shifted;
                        if (!sample(0,0,shifted)) return 1;
                        if (const char *dir = SDL_getenv("WG_ACTOR_CAPTURE")) {
                            if (!saveParityPng(fs::u8path(dir), a.model+"-shift.png", shifted)) return 1;
                            if (!saveParityPng(fs::u8path(dir), a.model+"-rest.png", rest) ||
                                !saveParityPng(fs::u8path(dir), a.model+"-look.png", look)) return 1;
                        }
                        if (changed(rest,shifted) < 20 ||
                            !std::equal(rest.begin()+W*H*3,rest.end(),shifted.begin()+W*H*3)) {
                            fail("Rest pose missing or changed lower body",model);
                            return 1;
                        }
                        std::printf("REST %s changed=%zu lower-quarter=identical\n",model,changed(rest,shifted));
                    }
                }
                if (measure && !orbit(r, frame, camera))
                    return 1;
                if (!r.renderer.update({}, frame.night))
                    return 1;
            }
            camera.yaw += .35f;
            if (!capture(r, camera, moved))
                return 1;
            const auto v = variation(first), m = changed(first, moved),
                       b = previous.empty() ? 0 : changed(previous, first);
            std::printf("bioma=%d cultura=%d chunks=%zu items=%zu variación=%zu giro=%zu cambio_bioma=%zu\n",
                        biome, biome % 5, frame.chunks.size(), frame.items.size(), v, m, b);
            if (v < 200 || m < 200 || (!previous.empty() && b < 200)) {
                std::fprintf(stderr, "ERROR bioma %d: imagen uniforme o cambio insuficiente\n", biome);
                return 1;
            }
            // Opt-in captures: same time, focus, pose and resources for both
            // lighting states. A yaw variant supplies a diagnostic comparison.
            const char *raw = SDL_getenv("WG_WORLD_PARITY_DIR");
            if (biome == 0 && !checkSky(r, camera, raw))
                return 1;
            if (raw) {
                const fs::path folder = fs::u8path(raw);
                if (!fs::is_directory(folder)) {
                    fail("directorio QA inexistente", folder.u8string());
                    return 1;
                }
                WorldCamera horizon = camera;
                horizon.yaw = .5f;
                horizon.pitch = .12f;
                if (biome == 4) {
                    // Above the canyon rim instead of inside the cliff.
                    horizon.pitch = .64f;
                }
                std::vector<uint8_t> day, night, turn;
                if (!r.renderer.update({}, 0.f) || !capture(r, horizon, day)) {
                    fail("captura día", r.renderer.error);
                    return 1;
                }
                if (!r.renderer.update({}, 1.f) || !capture(r, horizon, night)) {
                    fail("captura noche", r.renderer.error);
                    return 1;
                }
                horizon.yaw += .35f;
                if (!r.renderer.update({}, 0.f) || !capture(r, horizon, turn)) {
                    fail("captura giro", r.renderer.error);
                    return 1;
                }
                const std::string stem = "biome" + std::to_string(biome);
                if (!saveParityPng(folder, stem + "-day.png", day) ||
                    !saveParityPng(folder, stem + "-night.png", night) ||
                    !saveParityPng(folder, stem + "-yaw.png", turn))
                    return 1;
            }
            if (!checkWater(r, frame, raw))
                return 1;
            previous = std::move(first);
            if (!SDL_WaitForGPUIdle(r.gpu)) {
                fail("idle antes de cerrar");
                return 1;
            }
            if (biome == 1) {
                WorldActor transient{"short", "rhino", "walk", frame.x, camera.y, frame.z,
                                     0.f, 0.f, 1.f, 0.f, {}};
                if (r.renderer.update({transient, transient}, frame.night) || r.renderer.error.empty())
                    return 1;
                WorldActor twin = transient;
                twin.id = "twin";
                twin.x += 2.f;
                if (!r.renderer.update({transient, twin}, frame.night) || r.renderer.pendingActors() != 2)
                    return 1;
                // Both actors disappear before the job can publish. A different
                // request must not bring them back or reuse their old pose.
                if (!r.renderer.update({}, frame.night) || r.renderer.pendingActors())
                    return 1;
                WorldActor next{"next", "youngMale", "walk", frame.x, camera.y, frame.z,
                                0.f, 0.f, 1.f, 0.f, {}};
                const auto start = Clock::now();
                do {
                    if (!r.renderer.update({next}, frame.night) || r.renderer.assetWarning() ||
                        elapsedMs(start) > 10000)
                        return 1;
                    SDL_Delay(1);
                } while (r.renderer.pendingActors());
                if (!r.renderer.update({next, transient, twin}, frame.night) ||
                    r.renderer.pendingActors() != 2)
                    return 1; // One ready worker, one new job shared by both rhinos.
                // Close while the second job is live.
            }
            r.renderer.close();
            if (r.renderer.pendingActors() || r.renderer.assetWarning()) {
                fail("Closed world still reports actor requests", r.renderer.error);
                return 1;
            }
            const auto retirement = Clock::now();
            auto state = r.renderer.pollLoad(0);
            const bool draining = state == WorldRenderer::LoadStatus::Cancelling;
            while (state == WorldRenderer::LoadStatus::Cancelling && elapsedMs(retirement) < 10000) {
                SDL_Delay(1);
                state = r.renderer.pollLoad(0);
            }
            std::printf("ASYNC close biome=%d deferred=%d elapsed_ms=%.2f\n", biome, int(draining),
                        elapsedMs(retirement));
            if (state != WorldRenderer::LoadStatus::Idle && state != WorldRenderer::LoadStatus::Cancelled) {
                fail("Scene failed to retire", r.renderer.error);
                return 1;
            }
            if (!SDL_WaitForGPUIdle(r.gpu)) {
                fail("idle tras cerrar");
                return 1;
            }
        }
        std::puts("WorldRenderer: seis biomas y giro verificados offscreen");
        return 0;
    } catch (const std::exception &e) {
        std::fprintf(stderr, "ERROR excepción: %s\n", e.what());
        return 1;
    }
}
