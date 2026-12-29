#pragma once
#include <SDL3/SDL.h>
#include <filesystem>
#include <string>
#include <stdexcept>
#include <algorithm>
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
#include "campaign-physics/frame-reader.h"
#include "campaign-physics/frame-session.h"
#endif

#if defined(WILD_V8_HOST) || defined(WILD_CPP_HOST)
#include "campaign-physics/local-transport.h"
#include "resources/sdl-root.h"
#ifdef WILD_CPP_HOST
#include "campaign/native-session.h"
#include "world-frame.h"
using CampaignHost = wild::campaign::NativeSession;
#else
#include "campaign-physics/shell/v8-session.h"
using CampaignHost = wild::campaign::V8Session;
#endif
class LivePipe : public wild::campaign::LocalTransport<CampaignHost> {
    Uint64 openNs = 0;
  public:
#ifdef WILD_CPP_HOST
    LivePipe() : LocalTransport([](const CampaignHost &session) -> std::shared_ptr<const WorldFrame> {
        if (const auto *change = session.expansion())
            return std::make_shared<WorldFrame>(captureExpansion(*change));
        return {};
    }) {}
#endif
    static constexpr bool useCampaignFrames() noexcept { return true; }
    bool framed() const noexcept { return running(); }
    Uint64 openNanoseconds() const { return openNs; }
    void open() {
        const auto started = SDL_GetTicksNS();
        const auto *path = wild::resource::basePath();
        if (!path) throw std::runtime_error("Missing application path");
#ifdef WILD_CPP_HOST
        SDL_Log("Wild Engine NativeSession WGP1");
#endif
        openAt(std::filesystem::u8path(path) / "engine");
        openNs = SDL_GetTicksNS() - started;
    }
};
#else
// Private local pipe. One outstanding command at a time; the UI and the GPU
// never wait for the simulation to advance, prepare a route or return a save.
class LivePipe {
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
    wild::campaign::FrameReader reader_;
    bool framed_ = false;
#endif
    SDL_Process *host = nullptr;
    SDL_IOStream *input = nullptr, *output = nullptr;
    std::string outgoing, incoming;
    size_t written = 0;
    Uint64 deadline = 0, openNs = 0;
    static constexpr size_t limit = 96u * 1024 * 1024;
    [[noreturn]] void fail(const char *what) {
        close();
        throw std::runtime_error(what);
    }

    void writePending(int attempts) {
        for (int batch = 0; batch < attempts && written < outgoing.size(); ++batch) {
            auto count = SDL_WriteIO(input, outgoing.data() + written,
                                     std::min<size_t>(32768, outgoing.size() - written));
            if (!count) {
                if (SDL_GetIOStatus(input) == SDL_IO_STATUS_NOT_READY)
                    break;
                fail("Campaign engine input closed");
            }
            written += count;
        }
    }

  public:
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
    wild::campaign::FrameSession frames;
    static bool useCampaignFrames() noexcept {
#ifdef WILD_RAID_VIEW_TEST
        const auto *dir = SDL_getenv("WG_CAMPAIGN_ENGINE");
        return dir && *dir;
#else
        return true;
#endif
    }
    bool framed() const noexcept { return framed_; }
    // Called only by SessionOwner, on the thread that drained this reply.
    // Publish before the next request can recycle the reader's binary storage.
    std::shared_ptr<const wild::campaign::FrameBody> captureFrame(const nlohmann::json &reply) {
        if (!framed_ || reply.contains("error"))
            return {};
        decodeFrame(reply);
        return frames.publish();
    }
#endif
    LivePipe() = default;
    LivePipe(const LivePipe &) = delete;
    LivePipe &operator=(const LivePipe &) = delete;
    ~LivePipe() { close(); }
    bool running() const { return host != nullptr; }
    bool busy() const { return deadline != 0; }
    void close() {
        if (host) {
            if (!SDL_WaitProcess(host, false, nullptr)) {
                if (SDL_KillProcess(host, true))
                    SDL_WaitProcess(host, true, nullptr);
            }
            SDL_DestroyProcess(host);
        }
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
        reader_.reset();
        frames = {};
        framed_ = false;
#endif
        host = nullptr;
        input = output = nullptr;
        deadline = 0;
        written = 0;
        outgoing.clear();
        incoming.clear();
    }
    Uint64 openNanoseconds() const { return openNs; }
    void open() {
        close();
        const auto started = SDL_GetTicksNS();
        const auto path = SDL_GetBasePath();
        if (!path)
            fail("Missing application path");
        auto base = std::filesystem::u8path(path) / "engine";
        const auto exe = (base / "node.exe").u8string();
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
        framed_ = useCampaignFrames();
#ifdef WILD_RAID_VIEW_TEST
        if (framed_)
            base = std::filesystem::u8path(SDL_getenv("WG_CAMPAIGN_ENGINE"));
#endif
#endif
#if defined(WILD_CAMPAIGN_FRAMES) && !defined(WILD_RAID_VIEW_TEST)
        const auto motion = std::filesystem::u8path(path) / "motion-packs";
        if (!std::filesystem::is_regular_file(base / "node.exe") ||
            !std::filesystem::is_regular_file(base / "campaign.cjs") ||
            !std::filesystem::is_regular_file(base / "wild-campaign-physics.mjs") ||
            !std::filesystem::is_regular_file(base / "wild-campaign-physics.wasm") ||
            !std::filesystem::is_directory(motion))
            fail("Missing local campaign engine or physics resources");
        const auto enginePath = base.u8string(), motionPath = motion.u8string();
#endif
        const auto app = (base / "campaign.cjs").u8string();
        const char *args[] = {exe.c_str(), "--no-warnings", app.c_str(), nullptr};
        SDL_Environment *env = SDL_CreateEnvironment(true);
        if (!env)
            fail("Cannot create session environment");
        for (const char *key : {"NODE_OPTIONS", "NODE_PATH", "NODE_V8_COVERAGE", "NODE_REDIRECT_WARNINGS"})
            SDL_UnsetEnvironmentVariable(env, key);
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
        if (framed_ && !SDL_SetEnvironmentVariable(env, "WG_CAMPAIGN_FRAMES", "1", true)) {
            SDL_DestroyEnvironment(env);
            fail("Cannot select campaign frame protocol");
        }
#endif
#if defined(WILD_CAMPAIGN_FRAMES) && !defined(WILD_RAID_VIEW_TEST)
        if (!SDL_SetEnvironmentVariable(env, "WG_CAMPAIGN_PHYSICS", enginePath.c_str(), true) ||
            !SDL_SetEnvironmentVariable(env, "WG_MOTION_PACKS", motionPath.c_str(), true)) {
            SDL_DestroyEnvironment(env);
            fail("Cannot configure local campaign physics resources");
        }
#endif
        const auto p = SDL_CreateProperties();
        const bool ok =
            SDL_SetPointerProperty(p, SDL_PROP_PROCESS_CREATE_ARGS_POINTER, args) &&
            SDL_SetPointerProperty(p, SDL_PROP_PROCESS_CREATE_ENVIRONMENT_POINTER, env) &&
            SDL_SetNumberProperty(p, SDL_PROP_PROCESS_CREATE_STDIN_NUMBER, SDL_PROCESS_STDIO_APP) &&
            SDL_SetNumberProperty(p, SDL_PROP_PROCESS_CREATE_STDOUT_NUMBER, SDL_PROCESS_STDIO_APP) &&
            SDL_SetNumberProperty(p, SDL_PROP_PROCESS_CREATE_STDERR_NUMBER, SDL_PROCESS_STDIO_NULL);
        if (ok)
            host = SDL_CreateProcessWithProperties(p);
        SDL_DestroyProperties(p);
        SDL_DestroyEnvironment(env);
        if (!host || !(input = SDL_GetProcessInput(host)) || !(output = SDL_GetProcessOutput(host)))
            fail("Cannot open local simulation engine");
        openNs = SDL_GetTicksNS() - started;
    }
    void send(std::string text) {
        if (!host || busy() || text.size() > limit || text.find('\n') != std::string::npos)
            throw std::runtime_error("Invalid campaign request");
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
        if (framed_)
            reader_.reset();
#endif
        outgoing = std::move(text);
        outgoing.push_back('\n');
        written = 0;
        deadline = SDL_GetTicks() + 45000;
        // Start writing now, even when this command was queued just after poll().
        // A short write or NOT_READY leaves the exact remainder for the next poll.
        writePending(1);
    }
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
    void decodeFrame(const nlohmann::json &reply) {
        if (framed_ && !reply.contains("error"))
            frames.accept(reply, reader_.binary());
    }
#endif
    bool poll(std::string &response) {
        if (!busy())
            return false;
        if (SDL_GetTicks() >= deadline)
            fail("Campaign engine timeout");
        writePending(32);
        char data[32768];
        for (int batch = 0; batch < 32; ++batch) {
            auto count = SDL_ReadIO(output, data, sizeof(data));
            if (!count) {
                if (SDL_GetIOStatus(output) == SDL_IO_STATUS_NOT_READY)
                    return false;
                fail("Campaign engine output closed");
            }
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
            if (framed_) {
                if (!reader_.append(data, count))
                    fail("Invalid campaign output frame");
                if (!reader_.ready())
                    continue;
                reader_.swapJson(response);
                outgoing.clear();
                written = 0;
                deadline = 0;
                return true;
            }
#endif
            incoming.append(data, count);
            if (incoming.size() > limit)
                fail("Excessive session response");
            if (incoming.back() == '\n') {
                response = std::move(incoming);
                incoming.clear();
                outgoing.clear();
                written = 0;
                deadline = 0;
                return true;
            }
        }
        return false;
    }
};
#endif
