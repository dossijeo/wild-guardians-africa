#pragma once
#include <SDL3/SDL.h>
#include <filesystem>
#include <string>
#include <stdexcept>
#include <algorithm>

// Private local pipe. One outstanding command at a time; the UI and the GPU
// never wait for the simulation to advance, prepare a route or return a save.
class LivePipe {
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
        const auto exe = (base / "node.exe").u8string(), app = (base / "campaign.cjs").u8string();
        const char *args[] = {exe.c_str(), "--no-warnings", app.c_str(), nullptr};
        SDL_Environment *env = SDL_CreateEnvironment(true);
        if (!env)
            fail("Cannot create session environment");
        for (const char *key : {"NODE_OPTIONS", "NODE_PATH", "NODE_V8_COVERAGE", "NODE_REDIRECT_WARNINGS"})
            SDL_UnsetEnvironmentVariable(env, key);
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
        outgoing = std::move(text);
        outgoing.push_back('\n');
        written = 0;
        deadline = SDL_GetTicks() + 45000;
        // Start writing now, even when this command was queued just after poll().
        // A short write or NOT_READY leaves the exact remainder for the next poll.
        writePending(1);
    }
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
