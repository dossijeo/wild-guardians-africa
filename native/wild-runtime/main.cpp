#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include "field-gamepad.h"
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <windows.h>
#include <commdlg.h>
#include <atomic>
#include "license-view.h"

#include <cstdio>
#include <cstring>
#include <string>
#include <future>
#include <algorithm>

#include "menu-renderer.h"
#include "wild-ui.h"
#include "wild-menu.h"
#include "slot-strip.h"
#include "journey.h"
#include "media.h"
#include "labs.h"
#include "world-view.h"
#include "night-smoke.h"
#include "loading-screen.h"
#include "frame-trace.h"
#include "acquire-trace.h"
#ifdef WILD_VALIDATION_PROFILE_ONLY
#include "wait-fence-trace.h"
#endif
#include "fence-observation.h"

namespace {

// CPU timestamps only. No fence, query or file operation in the frame loop.
struct SessionTrace {
    std::string path;
    std::unique_ptr<FrameTrace> frames;
    std::string acquirePath;
    std::unique_ptr<AcquireTrace> acquire;
    SessionTrace() {
        const char *target = SDL_getenv("WG_FRAME_TRACE");
        if (target && *target) {
            path = target;
            frames = std::make_unique<FrameTrace>();
        }
        const char *split = SDL_getenv("WG_ACQUIRE_TRACE");
        if (split && *split) {
            if (frames && path != split) {
                acquirePath = split;
                acquire = std::make_unique<AcquireTrace>();
            } else {
                std::fprintf(stderr, "WG_ACQUIRE_TRACE requires a distinct WG_FRAME_TRACE path\n");
            }
        }
    }
    ~SessionTrace() {
        if (!frames)
            return;
        if (acquire) {
            try {
                if (!acquire->write(acquirePath.c_str()))
                    std::fprintf(stderr, "Cannot create acquisition trace: %s\n", acquirePath.c_str());
            } catch (const std::exception &) {
                std::fprintf(stderr, "Cannot create acquisition trace: %s\n", acquirePath.c_str());
            }
        }
        try {
            if (frames->write(path.c_str(), true))
                return;
        } catch (const std::exception &) {
        }
        std::fprintf(stderr, "Cannot create new frame trace: %s\n", path.c_str());
    }
    Uint64 now() const { return frames ? SDL_GetTicksNS() : 0; }
};

// Optional separate output. Times are CPU observations, never GPU timestamps.
struct GpuFenceSession {
    std::string path;
    SDL_GPUDevice *device = nullptr;
    std::unique_ptr<FenceObservation<SDL_GPUFence *>> observations;
    bool menu = false;
#ifdef WILD_VALIDATION_PROFILE_ONLY
    std::string boundaryPath;
    std::unique_ptr<WaitFenceTrace> boundaries;
#endif
    explicit GpuFenceSession(SDL_GPUDevice *gpu) : device(gpu) {
        const char *target = SDL_getenv("WG_GPU_FENCE_TRACE");
        if (target && *target) {
            path = target;
            observations = std::make_unique<FenceObservation<SDL_GPUFence *>>();
            const char *menuFlag = SDL_getenv("WG_GPU_FENCE_MENU_TRACE");
            menu = menuFlag && std::strcmp(menuFlag, "1") == 0;
        }
#ifdef WILD_VALIDATION_PROFILE_ONLY
        const char *boundary = SDL_getenv("WG_GPU_WAIT_FENCE_TRACE");
        if (boundary && *boundary) {
            const char *frame = SDL_getenv("WG_FRAME_TRACE");
            const char *acquire = SDL_getenv("WG_ACQUIRE_TRACE");
            if (observations && menu && frame && *frame && acquire && *acquire &&
                path != boundary && std::strcmp(frame, boundary) != 0 && std::strcmp(acquire, boundary) != 0) {
                boundaryPath = boundary;
                boundaries = std::make_unique<WaitFenceTrace>();
            } else {
                std::fprintf(stderr, "WG_GPU_WAIT_FENCE_TRACE requires distinct frame/acquire/fence paths and menu tracing\n");
            }
        }
#endif
    }
    void poll() {
        if (!observations)
            return;
        observations->poll([&](SDL_GPUFence *f) { return SDL_QueryGPUFence(device, f); },
                           [&](SDL_GPUFence *f) { SDL_ReleaseGPUFence(device, f); },
                           [] { return SDL_GetTicksNS(); });
    }
    void abandon() {
        if (observations)
            observations->abandon([&](SDL_GPUFence *f) { SDL_ReleaseGPUFence(device, f); });
    }
    ~GpuFenceSession() {
        if (!observations)
            return;
#ifdef WILD_VALIDATION_PROFILE_ONLY
        if (boundaries) {
            try {
                if (!boundaries->write(boundaryPath.c_str()))
                    std::fprintf(stderr, "Cannot create wait-fence trace: %s\n", boundaryPath.c_str());
            } catch (const std::exception &) {
                std::fprintf(stderr, "Cannot create wait-fence trace: %s\n", boundaryPath.c_str());
            }
        }
#endif
        abandon();
        std::fprintf(stderr,
                     "WG_FENCE_OBSERVATION skipped=%llu abandoned=%llu overwritten=%llu invalid_clock=%llu\n",
                     static_cast<unsigned long long>(observations->skippedCount()),
                     static_cast<unsigned long long>(observations->abandonedCount()),
                     static_cast<unsigned long long>(observations->overwrittenCount()),
                     static_cast<unsigned long long>(observations->invalidClockCount()));
        try {
#ifdef _WIN32
            std::FILE *f = _wfopen(std::filesystem::u8path(path).c_str(), L"wbx");
#else
            std::FILE *f = std::fopen(path.c_str(), "wbx");
#endif
            if (!f) {
                std::fprintf(stderr, "Cannot create GPU fence trace: %s\n", path.c_str());
                return;
            }
            bool ok =
                std::fputs(
                    "submit_begin_ns,submit_return_ns,observed_ns,observation_delay_ns,frame,width,height\n",
                    f) >= 0;
            for (size_t i = 0; ok && i < observations->size(); ++i) {
                const auto &s = observations->at(i);
                ok = std::fprintf(f, "%llu,%llu,%llu,%llu,%llu,%u,%u\n",
                                  static_cast<unsigned long long>(s.submitBegin),
                                  static_cast<unsigned long long>(s.submitEnd),
                                  static_cast<unsigned long long>(s.observed),
                                  static_cast<unsigned long long>(s.observed - s.submitEnd),
                                  static_cast<unsigned long long>(s.frame), s.width, s.height) >= 0;
            }
            if (std::fclose(f) != 0)
                ok = false;
            if (!ok)
                std::fprintf(stderr, "Cannot write GPU fence trace: %s\n", path.c_str());
        } catch (const std::exception &e) {
            std::fprintf(stderr, "GPU fence trace: %s\n", e.what());
        }
    }
};

bool fail(const char *operation) {
    std::fprintf(stderr, "ERROR %s: %s\n", operation, SDL_GetError());
    return false;
}

struct App {
    SDL_Window *window = nullptr;
    SDL_GPUDevice *gpu = nullptr;
    MenuRenderer menu;
    UiRenderer uiRenderer;
    WildUI ui;
    WildMenu wildMenu;
    WildMenu displayedMenu;
    WildJourney journey;
    WildMedia media;
    bool campaignFilm = false;
    WildLabs labs;
    bool labsReady = false, suspended = false, automated = false;
    Profile profile;
    Preferences saved;
    LoadingScreen loading;
    WorldView world;
    LicenseView license;

    // A windowed size is in output pixels. Borderless mode follows the
    // current monitor without changing the OS display mode or refresh rate.
    void outputs() {
        SDL_Rect area{};
        const auto display = SDL_GetDisplayForWindow(window);
        const float density = std::max(1.f, SDL_GetWindowPixelDensity(window));
        auto &sizes = wildMenu.outputSizes;
        sizes = {{0,0},{0,1}};
        if (!SDL_GetDisplayUsableBounds(display,&area)) return;
        for (const auto w : {960, 1280, 1366, 1600, 1920, 2560, 3200, 3840}) {
            const int h = w == 1366 ? 768 : w * 9 / 16;
            if (w <= area.w * density && h + 40 * density <= area.h * density)
                sizes.emplace_back(w,h);
        }
    }
    bool changeOutput() {
        auto &m = wildMenu;
        outputs();
        auto &list = m.outputSizes;
        if (std::find(list.begin(),list.end(),std::make_pair(m.outputW,m.outputH)) == list.end())
            m.outputW = m.outputH = 0;
        const bool full = !m.outputW && m.outputH;
        if (bool(SDL_GetWindowFlags(window) & SDL_WINDOW_FULLSCREEN) != full &&
            (!SDL_SetWindowFullscreen(window,full) || !SDL_SyncWindow(window))) return false;
        if (full) return true;
        if (SDL_GetWindowFlags(window) & SDL_WINDOW_MAXIMIZED)
            if (!SDL_RestoreWindow(window) || !SDL_SyncWindow(window)) return false;
        const float scale = std::max(1.f, SDL_GetWindowPixelDensity(window));
        int w = int(std::round((m.outputW ? m.outputW : 1280) / scale));
        int h = int(std::round((m.outputH ? m.outputH : 720) / scale));
        const auto display = SDL_GetDisplayForWindow(window);
        SDL_Rect area{};
        if (!m.outputW && SDL_GetDisplayUsableBounds(display,&area)) {
            const float fit = std::min({1.f, float(area.w)/w, float(area.h-48)/h});
            w = std::max(320,int(w*fit));
            h = std::max(320,int(h*fit));
        }
        const int center = SDL_WINDOWPOS_CENTERED_DISPLAY(display);
        return SDL_SetWindowSize(window,w,h) && SDL_SetWindowPosition(window,center,center) &&
               SDL_SyncWindow(window);
    }
    void toggleFullscreen() {
        const bool on = (SDL_GetWindowFlags(window) & SDL_WINDOW_FULLSCREEN) != 0;
        if (!SDL_SetWindowFullscreen(window, !on)) {
            SDL_Log("Fullscreen: %s", SDL_GetError());
            return;
        }
        if (!automated && !viewer()) {
            wildMenu.outputW = 0;
            wildMenu.outputH = on ? 0 : 1;
            storeSettings();
        }
    }

    bool viewer() const {
        return loading.active || license.active || labs.active || media.active || world.active;
    }
    void audio() {
        media.reducedMotion(wildMenu.reduced);
        media.settings(wildMenu.musicOn && !world.active, wildMenu.music, wildMenu.sfx,
                       suspended || loading.active || (world.active && !campaignFilm));
        loading.suspend(suspended);
        world.suspend(suspended);
    }
    void refresh() {
        auto &m = wildMenu;
        m.slots.clear();
        m.unlocked = 0;
        try {
            for (const auto &c : profile.list(m.slotsError)) {
                m.slots.push_back({c.id, c.day, c.biome, c.culture, c.money});
                m.unlocked = std::max(m.unlocked, c.unlocked);
            }
        } catch (const std::exception &e) {
            SDL_Log("Slots: %s", e.what());
            m.slotsError = true;
        }
    }
    void configure() {
        if (!automated) {
#if defined(WILD_VALIDATION_PROFILE_ONLY) || (defined(WILD_CAMPAIGN_FRAMES) && !defined(WILD_WINDOWS_BETA))
            // A validation executable never falls back to the player's profile,
            // even if WG_NATIVE_PROFILE is set or the stage was not prepared.
            const char *base = SDL_GetBasePath();
            if (!base)
                throw std::runtime_error("Validation stage has no application path");
            const auto stage = std::filesystem::canonical(std::filesystem::u8path(base));
            const auto testProfile = stage / "private-profile";
            const auto marker = stage / "validation-stage.json";
            if (!std::filesystem::is_directory(std::filesystem::symlink_status(testProfile)) ||
                !std::filesystem::is_regular_file(std::filesystem::symlink_status(marker)) ||
                std::filesystem::canonical(testProfile) != testProfile)
                throw std::runtime_error("Validation stage or private profile is invalid");
            profile.root = testProfile;
#else
            if (const auto *location = SDL_getenv("WG_NATIVE_PROFILE"); location && *location)
                profile.root = std::filesystem::absolute(std::filesystem::u8path(location));
            else if (char *dir = SDL_GetPrefPath("Wild Guardians", "Wild Native")) {
                profile.root = std::filesystem::u8path(dir);
                SDL_free(dir);
            }
#endif
            try {
                saved = profile.read();
            } catch (const std::exception &e) {
                SDL_Log("Preferences: %s", e.what());
                wildMenu.showError("No se pudieron leer los ajustes. Se usarán los iniciales.");
            }
            saved.apply(wildMenu);
            outputs();
            if ((saved.outputW || saved.outputH) && !changeOutput()) {
                wildMenu.outputW = wildMenu.outputH = 0;
                changeOutput();
            }
            refresh();
        }
        audio();
    }
    void storeSettings() {
        const auto next = Preferences::from(wildMenu);
        if (automated || next == saved)
            return;
        audio();
        try {
            profile.write(next);
            saved = next;
        } catch (const std::exception &e) {
            SDL_Log("Preferences: %s", e.what());
            saved.apply(wildMenu);
            audio();
            wildMenu.showError(saved.english ? "Could not save your settings."
                                             : "No se pudieron guardar los ajustes.");
        }
    }
    std::filesystem::path chooseSave() {
        wchar_t file[32768] = {};
        OPENFILENAMEW dialog{};
        dialog.lStructSize = sizeof(dialog);
        dialog.hwndOwner = (HWND)SDL_GetPointerProperty(SDL_GetWindowProperties(window),
                                                        SDL_PROP_WINDOW_WIN32_HWND_POINTER, nullptr);
        dialog.lpstrFilter = L"Wild Guardians (*.json)\0*.json\0\0";
        dialog.lpstrTitle = wildMenu.english ? L"Import saved game" : L"Importar partida";
        dialog.lpstrFile = file;
        dialog.nMaxFile = 32768;
        dialog.Flags = OFN_EXPLORER | OFN_NOCHANGEDIR | OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST;
        if (!GetOpenFileNameW(&dialog) && CommDlgExtendedError() != 0)
            throw std::runtime_error("File dialog failed");
        return file;
    }
    void command(const std::filesystem::path &drop = {}) {
        auto &m = wildMenu;
        const auto id = std::exchange(m.action, std::string{});
        const bool en = m.english;
        if (id.empty() || automated)
            return;
        try {
            if (id == "start" || id == "random" || id == "load" || id == "import") {
                std::filesystem::path path;
                if (id == "import") {
                    path = drop.empty() ? chooseSave() : drop;
                    if (path.empty())
                        return;
                }
                using Source = LoadingScreen::Source;
                loading.begin(profile,
                              id == "start"    ? Source::Village
                              : id == "random" ? Source::New
                              : id == "load"   ? Source::Slot
                                               : Source::Import,
                              Preferences::from(m), m.slotId, path, id == "start");
                audio();
            } else if (id == "erase" || id == "retry") {
                if (id == "erase")
                    profile.erase(m.slotId);
                refresh();
                if (m.screen == "library")
                    m.show("library", m.slotsError ? "retry" : "crops");
                else if (id == "erase")
                    m.show("continue", "back");
                else
                    m.show("continue", m.continueFocus());
            } else if (id == "ga" || id == "banga" || id == "bangaAuthors") {
                if (!license.open(id, en))
                    throw std::runtime_error("License unavailable");
            } else if (id == "crops" || id == "walls" || id == "destruction") {
                if (!labsReady) {
                    labsReady = labs.init(gpu, SDL_GetGPUSwapchainTextureFormat(gpu, window));
                    if (labsReady && !profile.root.empty())
                        labs.storage(profile.root / "labs");
                }
                if (!labsReady || !labs.open(id, en))
                    throw std::runtime_error(labs.error);
            } else if (id.rfind("act-", 0) == 0) {
                const int act = std::stoi(id.substr(4));
                if (act > m.unlocked || !media.open(act, en))
                    throw std::runtime_error(media.error);
            }
            m.cancelPointer();
        } catch (const std::exception &e) {
            SDL_Log("Action %s failed: %s", id.c_str(), e.what());
            if (id == "import")
                m.showError(en ? "Invalid save or slot already in use."
                               : "Guardado incompatible o ranura ocupada.");
            else if (id == "load" || id == "erase" || id == "start")
                m.showError(en ? "Could not access the save." : "No se pudo acceder a la partida.");
            else
                m.showError(en ? "Could not open this resource." : "No se pudo abrir este recurso.");
        }
    }
    void loadingFailed(const std::exception &e) {
        SDL_Log("Campaign preparation: %s", e.what());
        loading.cancel();
        loading.stopAmbient();
        world.close();
        refresh();
        audio();
        wildMenu.cancelPointer();
        if (loading.source == LoadingScreen::Source::Import)
            wildMenu.showError(wildMenu.english ? "Invalid save or slot already in use."
                                                : "Guardado incompatible o ranura ocupada.");
        else
            wildMenu.showError(wildMenu.english ? "Could not prepare the campaign."
                                                : "No se pudo preparar la partida.");
    }
    void completeLoading(double now) {
        const bool fresh =
            loading.source == LoadingScreen::Source::New || loading.source == LoadingScreen::Source::Village;
        auto state = loading.finish();
        auto &m = wildMenu;
        m.slotId = state.id;
        // Update the single affected row. Re-enumerating all saves here would
        // synchronously re-read every snapshot on the presentation thread.
        auto row =
            std::find_if(m.slots.begin(), m.slots.end(), [&](const auto &s) { return s.id == state.id; });
        WildSlot entry{state.id, state.day, state.biome, state.culture, state.money};
        if (row == m.slots.end())
            m.slots.insert(m.slots.begin(), entry);
        else
            *row = entry;
        m.unlocked = std::max(m.unlocked, state.unlocked);
        if (!fresh) {
            m.show("continue", "load-" + m.slotId);
            journey.go("continue", now, true);
        }
        m.cancelPointer();
        world.open(std::move(state), Preferences::from(m), fresh,profile);
        audio();
    }
    bool initialized = false;
    bool claimed = false;
    bool idleWaited = false;

    bool waitIdle() {
        if (!gpu || idleWaited)
            return true;
        idleWaited = true;
        return SDL_WaitForGPUIdle(gpu) || fail("SDL_WaitForGPUIdle");
    }

    ~App() {
        if (gpu) {
            waitIdle();
            world.shutdown();
            world.renderer.release();
            loading.release();
            media.release();
            labs.release();
            uiRenderer.release();
            menu.release();
            if (claimed)
                SDL_ReleaseWindowFromGPUDevice(gpu, window);
            SDL_DestroyGPUDevice(gpu);
        }
        if (window)
            SDL_DestroyWindow(window);
        if (initialized)
            SDL_Quit();
    }
};

bool initialize(App &app) {
    SDL_SetMainReady();
    if (!SDL_Init(SDL_INIT_VIDEO))
        return fail("SDL_Init");
    app.initialized = true;
    app.window =
        SDL_CreateWindow("Wild Guardians", 1280, 720, SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIGH_PIXEL_DENSITY);
    if (!app.window)
        return fail("SDL_CreateWindow");

    app.gpu = SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_DXBC, false, "direct3d12");
    if (!app.gpu)
        return fail("SDL_CreateGPUDevice direct3d12");
    const char *driver = SDL_GetGPUDeviceDriver(app.gpu);
    if (!driver || std::strcmp(driver, "direct3d12") != 0) {
        std::fprintf(stderr, "ERROR backend inesperado: %s\n", driver ? driver : "null");
        return false;
    }
    std::printf("backend=%s\n", driver);
    SDL_PropertiesID properties = SDL_GetGPUDeviceProperties(app.gpu);
    if (!properties)
        return fail("SDL_GetGPUDeviceProperties");
    const char *adapter = SDL_GetStringProperty(properties, SDL_PROP_GPU_DEVICE_NAME_STRING, nullptr);
    std::printf("adapter=%s\n", adapter ? adapter : "no comunicado por SDL");
    if (!(SDL_GetGPUShaderFormats(app.gpu) & SDL_GPU_SHADERFORMAT_DXBC)) {
        std::fprintf(stderr, "ERROR Direct3D12 no admite DXBC\n");
        return false;
    }
    SDL_ClearError();
    if (!SDL_ClaimWindowForGPUDevice(app.gpu, app.window)) {
        const char *error = SDL_GetError();
        if (!error || !*error)
            SDL_SetError("No se pudo asociar la ventana al dispositivo D3D12");
        return fail("SDL_ClaimWindowForGPUDevice");
    }
    app.claimed = true;

#ifdef WILD_VALIDATION_PROFILE_ONLY
    // Isolated presentation diagnostic; production and unset mode remain unchanged.
    const char *presentOption = SDL_getenv("WG_GPU_PRESENT_MODE");
    if (!presentOption || std::strcmp(presentOption, "default") == 0) {
        std::printf("gpu_present_mode=default (SDL documents VSYNC; no getter)\n");
    } else {
        SDL_GPUPresentMode mode;
        if (std::strcmp(presentOption, "mailbox") == 0)
            mode = SDL_GPU_PRESENTMODE_MAILBOX;
        else if (std::strcmp(presentOption, "immediate") == 0)
            mode = SDL_GPU_PRESENTMODE_IMMEDIATE;
        else {
            std::fprintf(stderr, "ERROR WG_GPU_PRESENT_MODE: use default, mailbox or immediate\n");
            return false;
        }
        std::printf("gpu_present_mode_requested=%s\n", presentOption);
        if (!SDL_WindowSupportsGPUPresentMode(app.gpu, app.window, mode)) {
            std::fprintf(stderr, "ERROR SDL presentation mode unsupported: %s\n", presentOption);
            return false;
        }
        const auto originalFormat = SDL_GetGPUSwapchainTextureFormat(app.gpu, app.window);
        if (originalFormat == SDL_GPU_TEXTUREFORMAT_INVALID) {
            std::fprintf(stderr, "ERROR cannot query original swapchain format\n");
            return false;
        }
        SDL_ClearError();
        if (!SDL_SetGPUSwapchainParameters(app.gpu, app.window, SDL_GPU_SWAPCHAINCOMPOSITION_SDR, mode)) {
            const char *detail = SDL_GetError();
            std::fprintf(stderr, "ERROR SDL_SetGPUSwapchainParameters(%s): %s\n", presentOption,
                         detail && *detail ? detail : "SDL returned no details");
            return false;
        }
        if (SDL_GetGPUSwapchainTextureFormat(app.gpu, app.window) != originalFormat) {
            std::fprintf(stderr, "ERROR diagnostic presentation changed swapchain format\n");
            return false;
        }
        std::printf("gpu_present_mode=%s (SDL accepted; no getter)\n", presentOption);
    }
    // Validation-only diagnostic. The unset/default case makes no SDL call.
    const char *flightOption = SDL_getenv("WG_GPU_FRAMES_IN_FLIGHT");
    if (!flightOption || std::strcmp(flightOption, "default") == 0) {
        std::printf("gpu_frames_in_flight=default (SDL documents default 2; no getter)\n");
    } else {
        Uint32 requested = 0;
        if (std::strcmp(flightOption, "1") == 0)
            requested = 1;
        else if (std::strcmp(flightOption, "2") == 0)
            requested = 2;
        else {
            std::fprintf(stderr, "ERROR WG_GPU_FRAMES_IN_FLIGHT: use default, 1 or 2\n");
            return false;
        }
        SDL_ClearError();
        if (!SDL_SetGPUAllowedFramesInFlight(app.gpu, requested)) {
            const char *detail = SDL_GetError();
            std::fprintf(stderr, "ERROR SDL_SetGPUAllowedFramesInFlight(%u): %s\n", requested,
                         detail && *detail ? detail : "SDL returned no details");
            return false;
        }
        std::printf("gpu_frames_in_flight=%u (SDL accepted; no getter)\n", requested);
    }
#endif

    // Decode the independent HUD while the main thread loads the menu and
    // creates its GPU resources. The future joins on every early return.
    auto atlas = std::async(std::launch::async | std::launch::deferred, [&ui = app.ui]() -> std::string {
        if (ui.load(true)) return {};
        const char *why = SDL_GetError();
        return why && *why ? why : "Invalid UI atlas";
    });
    WildAssets assets;
    if (!assets.load())
        return false;
    if (!app.menu.init(app.gpu, SDL_GetGPUSwapchainTextureFormat(app.gpu, app.window), assets))
        return fail("carga de recursos o creación del renderer");
    if (const auto message = atlas.get(); !message.empty()) {
        SDL_SetError("%s", message.c_str());
        return fail("carga del atlas de interfaz");
    }
    if (!app.uiRenderer.init(app.gpu, SDL_GetGPUSwapchainTextureFormat(app.gpu, app.window),
                             app.ui.pixels.data(), app.ui.width, app.ui.height))
        return fail("creación del renderer de interfaz");
    std::vector<uint8_t>().swap(app.ui.pixels);
    if (!app.media.init(app.gpu, SDL_GetGPUSwapchainTextureFormat(app.gpu, app.window))) {
        std::fprintf(stderr, "ERROR media: %s\n", app.media.error.c_str());
        return false;
    }
    if (!app.loading.init(app.gpu, SDL_GetGPUSwapchainTextureFormat(app.gpu, app.window)))
        return fail("diorama de carga");
    if (!app.world.renderer.init(app.gpu, SDL_GetGPUSwapchainTextureFormat(app.gpu, app.window))) {
        SDL_Log("World init: %s", app.world.renderer.error.c_str());
        return false;
    }
    app.configure();
#ifdef WILD_GAMEPLAY_MUSIC
    app.world.prepareMusic();
#endif
    SDL_SetWindowMinimumSize(app.window, 320, 320);
    int w = 0, h = 0;
    if (!SDL_GetWindowSizeInPixels(app.window, &w, &h))
        return fail("tamaño de ventana");
    if (w > 0 && h > 0)
        app.wildMenu.resize(w, h);
    return true;
}

void drawOverlay(void *context, SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, Uint32 w, Uint32 h) {
    auto &app = *static_cast<App *>(context);
    if (app.world.active && !app.campaignFilm) {
        app.world.renderer.draw(cmd, pass, int(w), int(h));
        if (const float opacity = app.world.gardenOpacity(); opacity > 0.f)
            app.loading.draw(cmd, pass, int(w), int(h), opacity);
    }
    if (app.loading.active)
        app.loading.draw(cmd, pass, int(w), int(h));
    if (app.labs.active)
        app.labs.draw(cmd, pass, w, h);
    if (app.media.active)
        app.media.draw(cmd, pass, w, h);
    app.uiRenderer.draw(cmd, pass, w, h);
}

} // namespace

namespace {
// SDL can deliver memory warnings on a different thread even when the
// application is suspended. GPU objects stay owned by the render thread.
std::atomic_bool trimPending{false};
bool SDLCALL memoryWarning(void *, SDL_Event *event) {
    if (event->type == SDL_EVENT_LOW_MEMORY) trimPending.store(true, std::memory_order_relaxed);
    return true;
}
struct MemoryWatch {
    bool watching = SDL_AddEventWatch(memoryWarning, nullptr);
    ~MemoryWatch() { if (watching) SDL_RemoveEventWatch(memoryWarning, nullptr); }
};
}

int main(int argc, char **argv) {
#ifdef WILD_VALIDATION_PROFILE_ONLY
    const char *menuDiagnostic = SDL_getenv("WG_MENU_NO_3D");
    const bool omitMenu3d = menuDiagnostic && std::strcmp(menuDiagnostic, "1") == 0;
    std::fprintf(stderr, "WG_MENU_NO_3D=%d (diagnostic build)\n", int(omitMenu3d));
#endif
    NightSmoke nightProbe;
    const char *nightPath = nullptr;
#ifdef WILD_CPP_HOST
    bool smokeEnglish = false;
#endif
    bool smoke = false;
    bool smokeInput = false, smokeGarden = false, smokeOpening = false, skipOpening = false;
    for (int i = 1; i < argc; ++i) {
        if (std::strcmp(argv[i], "--smoke") == 0)
            smoke = true;
        else if (std::strcmp(argv[i], "--smoke-input") == 0)
            smokeInput = true;
        else if (std::strcmp(argv[i], "--smoke-garden") == 0)
            smokeGarden = true;
#ifdef WILD_CPP_HOST
        else if (std::strcmp(argv[i], "--smoke-field") == 0 && !nightPath && i + 1 < argc) {
            nightProbe.field = true;
            nightPath = argv[++i];
        }
        else if ((!std::strcmp(argv[i], "--smoke-harvest-before") ||
                  !std::strcmp(argv[i], "--smoke-harvest-after")) && !nightPath && i + 1 < argc) {
            nightProbe.expectedPick = !std::strcmp(argv[i], "--smoke-harvest-before") ? 1 : 0;
            nightPath = argv[++i];
        }
        else if ((!std::strcmp(argv[i], "--smoke-lesson") || !std::strcmp(argv[i], "--smoke-lesson-en")) &&
                 !nightPath && i + 1 < argc) {
            smokeEnglish = !std::strcmp(argv[i], "--smoke-lesson-en");
            nightProbe.lesson = true;
            nightPath = argv[++i];
        }
        else if (std::strcmp(argv[i], "--smoke-gate") == 0 && !nightPath && i + 1 < argc) {
            nightProbe.gate = true;
            nightPath = argv[++i];
        }
        else if (std::strcmp(argv[i], "--smoke-expansion") == 0 && !nightPath && i + 1 < argc) {
            nightProbe.expansion = true;
            nightPath = argv[++i];
        }
#endif
        else if (std::strcmp(argv[i], "--smoke-night") == 0 && !nightPath && i + 1 < argc)
            nightPath = argv[++i];
        else if (std::strcmp(argv[i], "--smoke-opening") == 0)
            smokeOpening = true;
        else if (std::strcmp(argv[i], "--smoke-opening-skip") == 0)
            smokeOpening = skipOpening = true;
        else {
            std::fprintf(stderr, "Uso: wild-native [--smoke | --smoke-input | --smoke-garden | --smoke-opening | --smoke-opening-skip | --smoke-night save.json]\n");
            return 2;
        }
    }
    if (int(smoke) + int(smokeInput) + int(smokeGarden) + int(smokeOpening) + int(nightPath != nullptr) > 1) {
        std::fprintf(stderr, "ERROR: elige una prueba por ejecución\n");
        return 2;
    }

    // The test directory outlives the I/O thread. Never use a player's profile in smoke tests.
    struct GardenSmoke {
        std::filesystem::path root;
        ~GardenSmoke() {
            if (root.empty())
                return;
            std::error_code ec;
            std::filesystem::remove_all(root, ec);
        }
    } test;
    App app;
    app.automated = smoke || smokeInput || smokeGarden || smokeOpening || nightPath;
    if (!initialize(app))
        return 1;
    if (smokeInput)
        app.wildMenu.reduced = true;
#ifdef WILD_CPP_HOST
    if (nightProbe.lesson)
        app.wildMenu.english = smokeEnglish;
#endif
    if (smokeGarden || smokeOpening || nightPath) {
        try {
            const auto temp = std::filesystem::temp_directory_path() /
                              ("wild-garden-" + std::to_string(GetCurrentProcessId()) + "-" +
                               std::to_string(SDL_GetTicksNS()));
            if (!std::filesystem::create_directory(temp))
                return 1;
            test.root = temp;
            app.profile.root = temp;
            if (nightPath)
                app.loading.begin(app.profile, LoadingScreen::Source::Import, Preferences::from(app.wildMenu), {},
                                  std::filesystem::u8path(nightPath), false);
            else
                app.loading.begin(app.profile, smokeOpening ? LoadingScreen::Source::Village : LoadingScreen::Source::New,
                                  Preferences{}, {}, {}, smokeOpening);
            app.audio();
        } catch (const std::exception &e) {
            std::fprintf(stderr, "ERROR smoke-garden: %s\n", e.what());
            return 1;
        }
    }
    app.displayedMenu = app.wildMenu;
    bool running = true;
    bool resized = false;
    bool resizeObserved = false;
    unsigned submissions = 0;
    Uint32 initialWidth = 0, initialHeight = 0;
    const Uint64 start = SDL_GetTicks();
    Uint64 previous = start;
    float time = 0, yaw = 0, pitch = 0, zoom = 1;
    bool paused = false;
    bool showUI = true;
    bool drewUI = false;
    int inputPhase = 0;
    double openingTime = -1;
    bool openingSound = false, preparedDuringMovie = false;
    SessionTrace trace;
    GpuFenceSession gpuTrace(app.gpu);

    FieldGamepad fieldPad;
    MemoryWatch memoryWatch;
    while (running) {
        if (trimPending.exchange(false, std::memory_order_relaxed))
            app.world.renderer.trimGeometry();
        const Uint64 loopStart = trace.now();
        SDL_Event event;
        while (SDL_PollEvent(&event)) {
            fieldPad.device(event);
            int logicalW = 0, logicalH = 0, pixelW = 0, pixelH = 0;
            if (!SDL_GetWindowSize(app.window, &logicalW, &logicalH) ||
                !SDL_GetWindowSizeInPixels(app.window, &pixelW, &pixelH)) {
                fail("tamaño de ventana");
                return 1;
            }
            if (event.type == SDL_EVENT_WINDOW_DISPLAY_SCALE_CHANGED)
                app.world.setTutorialDensity(SDL_GetWindowDisplayScale(app.window));
            if (pixelW > 0 && pixelH > 0)
                app.wildMenu.resize(pixelW, pixelH);
            if (event.type == SDL_EVENT_QUIT || event.type == SDL_EVENT_WINDOW_CLOSE_REQUESTED)
                running = false;
            if (event.type == SDL_EVENT_WINDOW_FOCUS_LOST)
                app.wildMenu.cancelPointer();
            if (event.type == SDL_EVENT_KEY_DOWN && event.key.key == SDLK_F && !event.key.repeat) {
                app.toggleFullscreen();
                continue;
            }
            if (app.viewer() && event.type == SDL_EVENT_KEY_DOWN && event.key.key == SDLK_F2)
                continue;
            if (event.type == SDL_EVENT_KEY_DOWN && event.key.key == SDLK_F2 && !event.key.repeat) {
                // Camera mode starts from the phase-2 pose. Complete any pending
                // transition so returning to UI restores the selected section.
                app.journey.finish();
                app.displayedMenu = app.wildMenu;
                showUI = !showUI;
                app.wildMenu.cancelPointer();
                if (showUI) {
                    yaw = 0;
                    pitch = 0;
                    zoom = 1;
                    paused = false;
                }
                continue;
            }
            if (showUI) {
                SDL_Event scaled = event;
                if (event.type == SDL_EVENT_MOUSE_MOTION) {
                    if (event.motion.which == SDL_TOUCH_MOUSEID)
                        continue;
                    if (logicalW > 0 && logicalH > 0) {
                        scaled.motion.x *= float(pixelW) / logicalW;
                        scaled.motion.y *= float(pixelH) / logicalH;
                        scaled.motion.xrel *= float(pixelW) / logicalW;
                        scaled.motion.yrel *= float(pixelH) / logicalH;
                    }
                } else if (event.type == SDL_EVENT_MOUSE_BUTTON_DOWN ||
                           event.type == SDL_EVENT_MOUSE_BUTTON_UP) {
                    if (event.button.which == SDL_TOUCH_MOUSEID)
                        continue;
                    if (logicalW > 0 && logicalH > 0) {
                        scaled.button.x *= float(pixelW) / logicalW;
                        scaled.button.y *= float(pixelH) / logicalH;
                    }
                } else if (event.type == SDL_EVENT_MOUSE_WHEEL) {
                    if (event.wheel.which == SDL_TOUCH_MOUSEID)
                        continue;
                    if (logicalW > 0 && logicalH > 0) {
                        scaled.wheel.mouse_x *= float(pixelW) / logicalW;
                        scaled.wheel.mouse_y *= float(pixelH) / logicalH;
                    }
                }
                const double eventNow = double(SDL_GetTicks()) * .001;
                const WildTrip flight = app.journey.sample(eventNow);
                if (app.viewer()) {
                    if (app.loading.active) {
                        app.loading.event(scaled, pixelW, pixelH);
                        if (!app.loading.active)
                            app.world.close();
                    } else if (app.media.active)
                        app.media.event(scaled);
                    else if (app.labs.active) {
                        app.labs.event(scaled);
                        if (std::exchange(app.labs.toggleFullscreen, false))
                            app.toggleFullscreen();
                    } else if (app.license.active)
                        app.license.event(scaled, pixelW, pixelH);
                    else {
                        bool fresh = app.world.fresh();
                        app.world.event(scaled, pixelW, pixelH);
                        if (!app.world.active) {
                            app.loading.cancel();
                            app.loading.stopAmbient();
                            app.refresh();
                        }
                        if (!app.world.active && fresh) {
                            app.displayedMenu = app.wildMenu;
                            app.wildMenu.show("home", "new");
                            app.journey.go("", eventNow, app.wildMenu.reduced);
                        }
                    }
                    if (!app.viewer()) {
                        app.audio();
                        app.wildMenu.cancelPointer();
                    }
                    continue;
                }
                const bool escape = scaled.type == SDL_EVENT_KEY_DOWN && scaled.key.key == SDLK_ESCAPE;
                const bool pointerDown =
                    (scaled.type == SDL_EVENT_MOUSE_BUTTON_DOWN && scaled.button.button == SDL_BUTTON_LEFT) ||
                    scaled.type == SDL_EVENT_FINGER_DOWN;
                const bool activationKey = scaled.type == SDL_EVENT_KEY_DOWN && !scaled.key.repeat &&
                                           (scaled.key.key == SDLK_RETURN || scaled.key.key == SDLK_RETURN2 ||
                                            scaled.key.key == SDLK_SPACE);
                if (flight.moving && !escape) {
                    // Motion never skips a flight. A fresh press completes it,
                    // but neither that press nor its release activates a target.
                    if (pointerDown || activationKey ||
                        (scaled.type == SDL_EVENT_KEY_DOWN && !scaled.key.repeat &&
                         (scaled.key.key == SDLK_TAB || scaled.key.key == SDLK_HOME ||
                          scaled.key.key == SDLK_END || scaled.key.key == SDLK_UP ||
                          scaled.key.key == SDLK_DOWN || scaled.key.key == SDLK_LEFT ||
                          scaled.key.key == SDLK_RIGHT))) {
                        app.journey.finish();
                        app.wildMenu.cancelPointer();
                        app.displayedMenu = app.wildMenu;
                    }
                    continue;
                }
                if (scaled.type == SDL_EVENT_KEY_DOWN &&
                    (scaled.key.mod & (SDL_KMOD_CTRL | SDL_KMOD_ALT | SDL_KMOD_GUI)))
                    continue;
                if (scaled.type == SDL_EVENT_MOUSE_MOTION) {
                    app.wildMenu.event(scaled);
                    continue;
                }
                const WildMenu beforeEvent = app.wildMenu;
                const std::string oldDoor = journeyDoor(app.wildMenu.screen);
                if (scaled.type == SDL_EVENT_DROP_FILE && scaled.drop.data) {
                    app.wildMenu.action = "import";
                    app.command(std::filesystem::u8path(scaled.drop.data));
                } else {
                    app.wildMenu.event(scaled);
                    if (!app.wildMenu.action.empty() || beforeEvent.screen != app.wildMenu.screen ||
                        !(Preferences::from(beforeEvent) == Preferences::from(app.wildMenu)))
                        app.media.click();
                    if (app.wildMenu.screen == "options" && beforeEvent.screen != "options")
                        app.outputs();
                    if (app.wildMenu.action == "output") {
                        app.wildMenu.action.clear();
                        if (!app.changeOutput()) {
                            app.wildMenu.outputW = app.wildMenu.outputH = 0;
                            app.changeOutput();
                            app.wildMenu.showError(app.wildMenu.english ? "Display size unavailable" :
                                                                         "Resolución no disponible");
                        }
                    }
                    app.storeSettings();
                    if (beforeEvent.screen != "cinema" && app.wildMenu.screen == "cinema")
                        app.refresh();
                    app.command();
                }
                const std::string newDoor = journeyDoor(app.wildMenu.screen);
                if (newDoor != oldDoor && app.wildMenu.screen != "error") {
                    if (!flight.moving)
                        app.displayedMenu = beforeEvent;
                    app.journey.go(newDoor, eventNow, app.wildMenu.reduced);
                }
                if (app.wildMenu.quit)
                    running = false;
                continue;
            }
            if (event.type == SDL_EVENT_KEY_DOWN) {
                switch (event.key.key) {
                case SDLK_ESCAPE:
                    running = false;
                    break;
                case SDLK_R:
                    if (!event.key.repeat) {
                        yaw = 0;
                        pitch = 0;
                        zoom = 1;
                    }
                    break;
                case SDLK_SPACE:
                    if (!event.key.repeat)
                        paused = !paused;
                    break;
                default:
                    break;
                }
            }
            if (event.type == SDL_EVENT_MOUSE_WHEEL)
                zoom = std::clamp(zoom * std::exp(-event.wheel.y * .10f), .55f, 1.8f);
        }
        if (!running)
            break;
        if (smokeInput && inputPhase > 0) {
            const char *expected = inputPhase == 1 ? "biome" : inputPhase == 2 ? "home" : "help";
            if (!showUI || app.wildMenu.screen != expected) {
                std::fprintf(stderr, "ERROR smoke-input: fase %d esperaba %s, obtuvo %s\n", inputPhase,
                             expected, app.wildMenu.screen.c_str());
                return 1;
            }
        }
        const Uint64 now = SDL_GetTicks();
        const float dt = std::min(float(now - previous) * .001f, .1f);
        if (!showUI) {
            const bool *keys = SDL_GetKeyboardState(nullptr);
            yaw += (float(keys[SDL_SCANCODE_RIGHT]) - float(keys[SDL_SCANCODE_LEFT])) * .8f * dt;
            pitch = std::clamp(pitch + (float(keys[SDL_SCANCODE_UP]) - float(keys[SDL_SCANCODE_DOWN])) *
                                           .25f * dt,
                               -.2f, .4f);
        } else {
            yaw = 0;
            pitch = 0;
            zoom = 1;
        }
        if (!paused)
            time += dt;
        previous = now;
        if (app.automated && SDL_GetTicks() - start > (nightPath ? 180000 : smokeOpening ? 75000 : 20000)) {
            std::fprintf(stderr, "ERROR smoke: tiempo agotado\n");
            return 1;
        }
        const bool hidden =
            (SDL_GetWindowFlags(app.window) & (SDL_WINDOW_MINIMIZED | SDL_WINDOW_HIDDEN)) != 0;
        if (hidden != app.suspended) {
            app.suspended = hidden;
            app.audio();
        }
        const auto fenceScene = [&] {
            return app.world.active || (gpuTrace.menu && !app.loading.active && !app.viewer());
        };
        if (hidden || !fenceScene())
            gpuTrace.abandon();
        else
            gpuTrace.poll();
        if (hidden) {
            if (trace.frames)
                trace.frames->resetInterval();
            SDL_Delay(50);
            continue;
        }

        const Uint64 loadStart = trace.now();
        if (app.loading.active) {
            try {
                if (app.loading.poll() && !smokeGarden) {
                    app.world.setTutorialDensity(SDL_GetWindowDisplayScale(app.window));
                    app.world.begin(app.loading.snapshot(), app.loading.nightFactor());
                }
                app.world.poll();
            } catch (const std::exception &e) {
                app.loadingFailed(e);
            }
        } else if (!app.world.active) {
            // Cancellation returns to the menu immediately. Retire outstanding uploads
            // here even if the player never opens another campaign.
            app.world.renderer.pollLoad(0);
        }
        // Poll and send campaign commands even if this turn yields no swapchain image.
        const Uint64 sessionStart = trace.now();
        if (app.world.collectRetired()) app.ui.refreshMissingPhotos();
        if (app.world.active) {
            if (app.campaignFilm && !app.media.active) {
                app.campaignFilm = false;
                app.audio();
                app.world.finishCampaignMovie();
            }
            app.world.advance(dt);
            try {
                if (app.world.startFailed()) throw std::runtime_error("Campaign start failed");
                if (app.world.sessionActive()) app.loading.acceptSession();
            } catch (const std::exception &e) {
                app.loadingFailed(e);
            }
            if (const int act = app.world.campaignMovie(); app.world.active && act && !app.campaignFilm) {
                app.campaignFilm = app.media.open(act, app.wildMenu.english);
                app.audio();
                if (!app.campaignFilm) {
                    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Campaign act %d: %s", act, app.media.error.c_str());
                    app.world.finishCampaignMovie();
                }
            }
        }
        const Uint64 acquireStart = trace.now();
        SDL_GPUCommandBuffer *cmd = SDL_AcquireGPUCommandBuffer(app.gpu);
        if (!cmd) {
            fail("SDL_AcquireGPUCommandBuffer");
            return 1;
        }
        const Uint64 commandEnd = trace.acquire ? trace.now() : 0;
        SDL_GPUTexture *target = nullptr;
        Uint32 width = 0, height = 0;
#ifdef WILD_VALIDATION_PROFILE_ONLY
        const bool boundarySample = gpuTrace.boundaries && gpuTrace.menu && !app.world.active &&
                                    !app.loading.active && !app.viewer();
        size_t pendingBefore = 0, pendingAfter = 0;
        Uint64 waitBegin = 0, waitFinish = 0;
        if (boundarySample) {
            gpuTrace.poll();
            pendingBefore = gpuTrace.observations->pending();
            waitBegin = SDL_GetTicksNS();
        }
#endif
        const bool acquired = SDL_WaitAndAcquireGPUSwapchainTexture(cmd, app.window, &target, &width, &height);
        if (!acquired) {
            const std::string original = SDL_GetError();
            SDL_CancelGPUCommandBuffer(cmd);
            std::fprintf(stderr, "ERROR SDL_WaitAndAcquireGPUSwapchainTexture: %s\n", original.c_str());
            return 1;
        }
#ifdef WILD_VALIDATION_PROFILE_ONLY
        if (boundarySample) {
            waitFinish = SDL_GetTicksNS();
            gpuTrace.poll();
            pendingAfter = gpuTrace.observations->pending();
        }
#endif
        if (!target) {
            if (!SDL_CancelGPUCommandBuffer(cmd)) {
                fail("SDL_CancelGPUCommandBuffer");
                return 1;
            }
            SDL_Delay(16);
            continue;
        }
        const Uint64 prepareStart = trace.now();
        if (!initialWidth) {
            initialWidth = width;
            initialHeight = height;
            std::printf("size_initial=%ux%u\n", width, height);
        }
        if (resized && (width != initialWidth || height != initialHeight) && !resizeObserved) {
            resizeObserved = true;
            std::printf("size_resized=%ux%u\n", width, height);
        }

        const double journeyNow = double(now) * .001;
        WildTrip trip = app.journey.sample(journeyNow);
        if (!showUI) {
            // F2 camera controls operate from the unapproached phase-2 pose.
            trip = WildTrip{};
            trip.opacity = 1.f;
        }
        app.ui.begin();
        if (!app.media.prepare(cmd, app.ui, int(width), int(height), dt) ||
            (app.labs.active && !app.labs.prepare(cmd, app.ui, int(width), int(height), dt))) {
            SDL_Log("Viewer: %s %s", app.labs.error.c_str(), app.media.error.c_str());
            app.media.close();
            app.labs.close();
            app.wildMenu.showError(app.wildMenu.english ? "Could not load this scene."
                                                        : "No se pudo cargar la escena.");
            app.ui.begin();
        }
        if (app.loading.active) {
            try {
                app.loading.prepare(cmd, app.ui, int(width), int(height), dt,
                                    app.world.ready() || smokeGarden);
            } catch (const std::exception &e) {
                app.loadingFailed(e);
                app.ui.begin();
            }
        }
        if (app.license.active)
            app.license.draw(app.ui, int(width), int(height));
        if (app.world.active && !app.campaignFilm && !app.world.prepare(cmd, app.ui, app.wildMenu, int(width), int(height), dt)) {
            SDL_Log("World: %s", app.world.renderer.error.c_str());
            app.world.close();
            app.loading.cancel();
            app.loading.stopAmbient();
            app.refresh();
            app.audio();
            app.wildMenu.showError(app.wildMenu.english ? "Could not display the world."
                                                        : "No se pudo mostrar el mundo.");
            app.ui.begin();
        }
        if (showUI && !app.viewer()) {
            app.wildMenu.resize(int(width), int(height));
            // The outgoing section remains visible until its dissolve ends.
            if (!trip.moving || !trip.departing)
                app.displayedMenu = app.wildMenu;
            app.displayedMenu.resize(int(width), int(height));
            wild::ui::prepareSlots(cmd, app.uiRenderer, app.ui, app.displayedMenu, app.profile);
            app.displayedMenu.draw(app.ui, time);
            app.ui.fade(trip.opacity);
            if ((smoke || smokeInput) && app.ui.vertices.empty()) {
                SDL_SubmitGPUCommandBuffer(cmd);
                std::fprintf(stderr, "ERROR smoke: interfaz sin geometría\n");
                return 1;
            }
        }
        if (app.world.active && app.loading.movieReveal() && app.world.gardenOpacity()>0) {
            const float alpha=app.world.gardenOpacity();
            const auto corner=[&](float x,float y){app.ui.vertices.push_back({x,y,-1,0,0,0,0,alpha,0,0,1,1});};
            corner(0,0);corner(float(width),0);corner(float(width),float(height));
            corner(0,0);corner(float(width),float(height));corner(0,float(height));
        }
        if (!app.uiRenderer.prepare(cmd, app.ui.vertices)) {
            const std::string original = SDL_GetError();
            SDL_SubmitGPUCommandBuffer(cmd);
            std::fprintf(stderr, "ERROR preparación de interfaz: %s\n", original.c_str());
            return 1;
        }
        const float sceneTime = app.wildMenu.reduced ? 0.f : time;
        if (!app.menu.draw(cmd, target, width, height, sceneTime, yaw, pitch, zoom, app.wildMenu.sun,
                           app.wildMenu.glow, app.wildMenu.fireflies, showUI ? drawOverlay : nullptr,
                           showUI ? &app : nullptr, trip, app.wildMenu.firePower, app.wildMenu.menuQuality,
                           app.loading.active || app.world.active
#ifdef WILD_VALIDATION_PROFILE_ONLY
                           , omitMenu3d && showUI && !app.loading.active && !app.world.active && !app.viewer()
#endif
                           )) {
            const std::string original = SDL_GetError();
            // The swapchain texture is already acquired: SDL requires submission.
            if (!SDL_SubmitGPUCommandBuffer(cmd))
                std::fprintf(stderr, "ERROR al enviar comando tras fallo: %s\n", SDL_GetError());
            std::fprintf(stderr, "ERROR dibujo del menú: %s\n", original.c_str());
            return 1;
        }
        const Uint64 submitStart = trace.now();
        if (gpuTrace.observations && fenceScene() && gpuTrace.observations->available()) {
            const Uint64 begin = SDL_GetTicksNS();
            SDL_GPUFence *fence = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd);
            const Uint64 returned = SDL_GetTicksNS();
            if (!fence) {
                fail("SDL_SubmitGPUCommandBufferAndAcquireFence");
                return 1;
            }
            if (!gpuTrace.observations->add(fence,
                                            {begin, returned, 0, uint64_t(submissions) + 1, width, height})) {
                SDL_ReleaseGPUFence(app.gpu, fence);
                gpuTrace.observations->skipped();
            }
        } else {
            if (gpuTrace.observations && fenceScene())
                gpuTrace.observations->skipped();
            if (!SDL_SubmitGPUCommandBuffer(cmd)) {
                fail("SDL_SubmitGPUCommandBuffer");
                return 1;
            }
        }
        if (trace.frames) {
            const Uint64 end = trace.now();
            const unsigned scene = app.loading.active ? 1u : app.world.active ? 2u : app.viewer() ? 3u : 0u;
            const auto pending = app.world.active ? unsigned(app.world.renderer.pendingActors()) : 0u;
            trace.frames->push({end, loadStart - loopStart, sessionStart - loadStart,
                                acquireStart - sessionStart, prepareStart - acquireStart,
                                submitStart - prepareStart, end - submitStart, scene, width, height, pending});
            if (trace.acquire)
                trace.acquire->push(end, acquireStart, commandEnd, prepareStart, scene, trip.moving,
                                    trip.departing);
#ifdef WILD_VALIDATION_PROFILE_ONLY
            if (boundarySample)
                gpuTrace.boundaries->push(end, waitBegin, waitFinish, pendingBefore, pendingAfter);
#endif
        }
        if (app.loading.active) {
            app.loading.submitted();
            if (app.loading.complete()) {
                try {
                    app.completeLoading(journeyNow);
                } catch (const std::exception &e) {
                    app.loadingFailed(e);
                }
            }
        }
        ++submissions;
        drewUI |= showUI && !app.ui.vertices.empty();

        if (nightPath && !app.loading.active) {
            const auto outcome = nightProbe.afterDraw(app.world, int(width), int(height));
            if (outcome == NightSmoke::Result::failed) {
                std::fprintf(stderr, "ERROR smoke-night: invalid campaign or incomplete night\n");
                return 1;
            }
#ifdef WILD_CPP_HOST
            if (outcome == NightSmoke::Result::reload) {
                bool damaged = false;
                const auto slots = app.profile.list(damaged);
                if (damaged || slots.size() != 2) return 1;
                const auto &original = app.wildMenu.slotId;
                const bool first = slots.front().id == original;
                if (first == (slots.back().id == original)) return 1;
                const auto &copy = first ? slots.back() : slots.front();
                app.world.close();
                app.loading.begin(app.profile, LoadingScreen::Source::Slot, Preferences{}, copy.id, {}, false);
                app.audio();
                std::printf("NIGHT_SLOTS import=1 copy=1\n");
            }
#endif
            if (outcome == NightSmoke::Result::passed)
                return app.waitIdle() ? 0 : 1;
        }
        if (smokeOpening) {
            if (app.loading.active) {
                const auto *movie = app.loading.opening();
                if (!movie) {
                    std::fprintf(stderr, "ERROR smoke-opening: movie unavailable\n");
                    return 1;
                }
                if (movie->playing()) {
                    openingTime = movie->time();
                    openingSound |= movie->withAudio();
                    preparedDuringMovie |= app.world.ready();
                    if (skipOpening && inputPhase == 0 && openingTime > .5) {
                        SDL_Event press{};
                        press.type = SDL_EVENT_KEY_DOWN;
                        press.key.key = SDLK_SPACE;
                        if (!SDL_PushEvent(&press)) return 1;
                        inputPhase = 1;
                    }
                }
            } else if (!app.world.active || !app.world.fresh() || !app.loading.movieReveal()) {
                std::fprintf(stderr, "ERROR smoke-opening: transition failed\n");
                return 1;
            } else if (app.world.showingIntroduction() && !app.ui.vertices.empty()) {
                if (!openingSound || !app.waitIdle() || openingTime < .45 ||
                    (skipOpening ? inputPhase != 1 || openingTime >= 41. : openingTime < 41.7 || !preparedDuringMovie))
                    return 1;
                std::printf("smoke-opening=ok audio=1 tutorial=basic.introduction skip=%d seconds=%.3f prepared=%d submissions=%u\n",
                            skipOpening, openingTime, preparedDuringMovie, submissions);
                return 0;
            }
        }
        if (smokeGarden) {
            if (inputPhase == 3) {
                if (app.loading.active || app.world.active || !app.waitIdle())
                    return 1;
                bool damaged = false;
                if (!app.profile.list(damaged).empty() || damaged)
                    return 1;
                std::printf("smoke-garden=ok plants=6 cancelled=1 submissions=%u\n", submissions);
                return 0;
            }
            if (!app.loading.active || app.ui.vertices.empty() ||
                app.loading.plantCount() != size_t(4 + inputPhase)) {
                std::fprintf(stderr, "ERROR smoke-garden: entrada o presentación, fase %d\n", inputPhase);
                return 1;
            }
            SDL_Event e{};
            const auto id = SDL_GetWindowID(app.window);
            if (inputPhase == 0) {
                int w, h;
                if (!SDL_GetWindowSize(app.window, &w, &h))
                    return 1;
                e.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
                e.button.windowID = id;
                e.button.button = SDL_BUTTON_LEFT;
                e.button.down = true;
                e.button.x = w * .50f;
                e.button.y = h * 390.f / 720.f;
                if (!SDL_PushEvent(&e))
                    return 1;
                e.type = SDL_EVENT_MOUSE_BUTTON_UP;
                e.button.down = false;
            } else if (inputPhase == 1) {
                e.type = SDL_EVENT_FINGER_DOWN;
                e.tfinger.windowID = id;
                e.tfinger.fingerID = 1;
                e.tfinger.touchID = 1;
                e.tfinger.x = 700.f / 1280.f;
                e.tfinger.y = 400.f / 720.f;
                if (!SDL_PushEvent(&e))
                    return 1;
                e.type = SDL_EVENT_FINGER_UP;
            } else {
                if (now - start < 3000)
                    continue;
                e.type = SDL_EVENT_KEY_DOWN;
                e.key.windowID = id;
                e.key.key = SDLK_ESCAPE;
                e.key.down = true;
            }
            if (!SDL_PushEvent(&e))
                return 1;
            ++inputPhase;
        }
        if (smokeInput) {
            if (inputPhase == 3) {
                if (!drewUI || app.ui.vertices.empty()) {
                    std::fprintf(stderr, "ERROR smoke-input: ayuda sin interfaz\n");
                    return 1;
                }
                if (!app.waitIdle())
                    return 1;
                std::printf("smoke-input=ok screen=help submissions=%u ui_vertices=%zu\n", submissions,
                            app.ui.vertices.size());
                return 0;
            }
            SDL_Event input{};
            const SDL_WindowID windowId = SDL_GetWindowID(app.window);
            if (inputPhase == 0) {
                int logicalW = 0, logicalH = 0;
                if (!SDL_GetWindowSize(app.window, &logicalW, &logicalH) || logicalW <= 0 || logicalH <= 0) {
                    fail("smoke-input tamaño lógico");
                    return 1;
                }
                float x, y;
                if (!app.wildMenu.controlCenter("new", x, y)) {
                    fail("smoke-input nueva partida");
                    return 1;
                }
                const float logicalX = x * logicalW;
                const float logicalY = y * logicalH;
                input.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
                input.button.windowID = windowId;
                input.button.which = 0;
                input.button.button = SDL_BUTTON_LEFT;
                input.button.down = true;
                input.button.clicks = 1;
                input.button.x = logicalX;
                input.button.y = logicalY;
                if (!SDL_PushEvent(&input)) {
                    fail("smoke-input ratón abajo");
                    return 1;
                }
                input.type = SDL_EVENT_MOUSE_BUTTON_UP;
                input.button.down = false;
                if (!SDL_PushEvent(&input)) {
                    fail("smoke-input ratón arriba");
                    return 1;
                }
            } else if (inputPhase == 1) {
                input.type = SDL_EVENT_KEY_DOWN;
                input.key.windowID = windowId;
                input.key.key = SDLK_ESCAPE;
                input.key.scancode = SDL_SCANCODE_ESCAPE;
                input.key.down = true;
                if (!SDL_PushEvent(&input)) {
                    fail("smoke-input Escape");
                    return 1;
                }
            } else {
                float helpX, helpY;
                if (!app.wildMenu.controlCenter("help", helpX, helpY)) {
                    fail("smoke-input ayuda");
                    return 1;
                }
                input.type = SDL_EVENT_FINGER_DOWN;
                input.tfinger.windowID = windowId;
                input.tfinger.touchID = 1;
                input.tfinger.fingerID = 1;
                input.tfinger.x = helpX;
                input.tfinger.y = helpY;
                input.tfinger.pressure = 1;
                if (!SDL_PushEvent(&input)) {
                    fail("smoke-input toque abajo");
                    return 1;
                }
                input.type = SDL_EVENT_FINGER_UP;
                input.tfinger.pressure = 0;
                if (!SDL_PushEvent(&input)) {
                    fail("smoke-input toque arriba");
                    return 1;
                }
            }
            ++inputPhase;
        }

        if (smoke && submissions == 3) {
            if (!SDL_SetWindowSize(app.window, 1024, 640) || !SDL_SyncWindow(app.window)) {
                fail("smoke resize");
                return 1;
            }
            resized = true;
        }
        if (smoke && submissions >= 8 && resizeObserved && drewUI) {
            if (!app.waitIdle())
                return 1;
            std::printf("submissions=%u ui_vertices=%zu smoke=ok\n", submissions, app.ui.vertices.size());
            return 0;
        }
    }
    if (app.automated) {
        std::fprintf(stderr, "ERROR smoke: ventana cerrada antes de completar\n");
        return 1;
    }
    if (!app.waitIdle())
        return 1;
    std::printf("submissions=%u\n", submissions);
    return 0;
}
