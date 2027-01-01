#pragma once
#include "launch.h"
#include "android-campaign.h"
#include "android-garden.h"
#include "../campaign/initial-site.h"
#include "../background-job.h"
#include "../menu-renderer.h"
#include "../media.h"
#include "../labs.h"
#include "../license-view.h"
#include <future>
#include <optional>
#include "../wild-menu.h"
#include "../slot-strip.h"
#include <jni.h>
#include <utility>

namespace wild::engine {
// JNI calls are confined to the SDL thread. Every poll owns its local refs.
class AndroidDelivery {
    JNIEnv *env = static_cast<JNIEnv *>(SDL_GetAndroidJNIEnv());
    jobject activity;
    jclass type;

    void check() {
        if (env->ExceptionCheck()) {
            env->ExceptionDescribe();
            env->ExceptionClear();
            throw std::runtime_error("Android delivery failed");
        }
    }
    jmethodID method(const char *name, const char *signature) {
        auto id = env->GetMethodID(type, name, signature);
        check();
        return id;
    }

  public:
    AndroidDelivery() {
        if (!env || env->PushLocalFrame(16) < 0) throw std::runtime_error("Android JNI unavailable");
        activity = static_cast<jobject>(SDL_GetAndroidActivity());
        if (!activity) {
            env->PopLocalFrame(nullptr);
            throw std::runtime_error("Android activity unavailable");
        }
        type = env->GetObjectClass(activity);
    }
    ~AndroidDelivery() { env->PopLocalFrame(nullptr); }
    float displayDensity() {
        const float density = env->CallFloatMethod(activity, method("displayDensity", "()F"));
        check();
        return density;
    }
    void begin(const WildMenu &menu, bool fresh, int act = 0, bool library = false) {
        env->CallVoidMethod(activity, method("beginOpening", "(IIZZIZ)V"), library ? -1 : menu.biome, menu.culture,
                            menu.musicOn ? JNI_TRUE : JNI_FALSE, fresh ? JNI_TRUE : JNI_FALSE, act,
                            menu.english ? JNI_TRUE : JNI_FALSE);
        check();
    }
    void menuReady() {
        env->CallVoidMethod(activity, method("menuReady", "()V"));
        check();
    }
    void pickSave() {
        env->CallVoidMethod(activity, method("pickSave", "()V"));
        check();
    }
    std::optional<std::string> importResult() {
        auto item = static_cast<jstring>(env->CallObjectMethod(activity, method("importResult", "()Ljava/lang/String;")));
        check();
        if (!item) return {};
        auto *value = env->GetStringUTFChars(item, nullptr);
        check();
        std::string path(value);
        env->ReleaseStringUTFChars(item, value);
        return path;
    }
    void releaseImport() {
        env->CallVoidMethod(activity, method("releaseImport", "()V"));
        check();
    }
    void close() {
        env->CallVoidMethod(activity, method("closeOpening", "()V"));
        check();
    }
    // null = waiting, empty array = playback ended, otherwise immutable asset ranges.
    std::shared_ptr<resource::Mount> poll(bool &ended) {
        auto array = static_cast<jobjectArray>(env->CallObjectMethod(
                activity, method("nextEvent", "()[Ljava/lang/String;")));
        check();
        if (!array) return {};
        const int n = env->GetArrayLength(array);
        if (!n) {
            ended = true;
            return {};
        }
        std::vector<std::string> strings;
        for (int i = 0; i < n; ++i) {
            auto item = static_cast<jstring>(env->GetObjectArrayElement(array, i));
            check();
            auto *value = env->GetStringUTFChars(item, nullptr);
            check();
            strings.emplace_back(value);
            env->ReleaseStringUTFChars(item, value);
            env->DeleteLocalRef(item);
        }
        std::vector<char *> args{nullptr};
        for (auto &s : strings) args.push_back(s.data());
        return Launch(int(args.size()), args.data()).mount;
    }
};

class AndroidSession {
    struct Home {
        MenuRenderer renderer;
        UiRenderer overlay;
        WildUI ui;
        WildMenu displayed;
        WildJourney journey;
        float time = 0;
        ~Home() {
            renderer.release();
            overlay.release();
        }
        static void drawUi(void *ctx, SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, Uint32 w, Uint32 h) {
            static_cast<Home *>(ctx)->overlay.draw(cmd, pass, int(w), int(h), 1.f, 0.f, true);
        }
    };
    SDL_GPUDevice *device = nullptr;
    SDL_GPUTextureFormat format{};
    WildMenu menu;
    std::unique_ptr<Home> home;
    WildMedia media;
    WildLabs labs;
    LicenseView license;
    int width = 0, height = 0;
    std::string lab;
    bool picking = false;
    std::future<std::unique_ptr<PendingCampaign>> importing;
    std::atomic<bool> cancelSite{false};
    std::future<std::unique_ptr<PendingCampaign>> generating;
    int film = 0;
    bool paused = false;
    Profile profile;
    std::unique_ptr<PendingCampaign> pending;
    BackgroundJob<void> uploads, geometryUploads;
    std::unique_ptr<AndroidCampaign> world;
    AndroidGarden garden;
    bool fresh = false;
    bool opening = false, ended = false, dismiss = false;

    void audio() {
        media.settings(menu.musicOn && home && !opening, menu.music, menu.sfx, paused);
        media.reducedMotion(menu.reduced);
    }
    void requestFilm(int act) {
        AndroidDelivery().begin(menu, false, act, bool(home));
        film = act;
        ended = false;
        opening = true;
        audio();
    }
    void finishFilm() {
        if (world) {
            world->finishMovie();
            world->suspend(paused);
        }
        film = 0;
        audio();
    }
    void refresh() {
        menu.slots.clear();
        menu.slotsError = false;
        menu.unlocked = 0;
        for (const auto &c : profile.list(menu.slotsError)) {
            menu.slots.push_back({c.id, c.day, c.biome, c.culture, c.money});
            menu.unlocked = std::max(menu.unlocked, c.unlocked);
        }
    }
    void showHome() {
        refresh();
        home = std::make_unique<Home>();
        menu.show("home", "new");
        WildAssets assets;
        if (!assets.load(device)) throw std::runtime_error("Cannot read wild-menu.wgn");
        auto &ui = home->ui;
        if (!home->renderer.init(device, format, assets) || !ui.load(true, device) ||
            !home->overlay.init(device, format, ui.pixels.data(), ui.width, ui.height, false, false, ui.astc, true))
            throw std::runtime_error(SDL_GetError());
        std::vector<uint8_t>().swap(ui.pixels);
        audio();
        SDL_Log("Wild menu ready");
        AndroidDelivery().menuReady();
    }

    void cancelGeneration() {
        if (!generating.valid()) return;
        cancelSite.store(true);
        generating = {}; // join before reusing the spatial registry or the cancellation flag
    }
    void generate() {
        cancelSite.store(false);
        generating = std::async(std::launch::async, [copy = profile, biome = menu.biome, culture = menu.culture,
                                                      flag = &cancelSite] {
            return copy.prepareStart(biome, culture, false, [flag](auto fresh, auto reference) {
                return campaign::resolveSite(fresh, reference, flag);
            });
        });
    }
    void startPending(bool isNew) {
        fresh = isNew;
        if (pending) {
            menu.biome = pending->preview().biome;
            menu.culture = pending->preview().culture;
        }
        AndroidDelivery().begin(menu, fresh);
        SDL_Log("Wild %s biome=%d culture=%d", fresh ? "opening" : "resume", menu.biome, menu.culture);
        opening = true;
        ended = false;
        home.reset();
        audio();
    }

    void pollImport() {
        AndroidDelivery bridge;
        try {
            if (!importing.valid()) {
                auto path = bridge.importResult();
                if (!path) return;
                if (path->empty()) {
                    picking = false;
                    return;
                }
                if (*path == "!") throw std::runtime_error("No readable document");
                importing = std::async(std::launch::async, [copy = profile, file = std::filesystem::u8path(*path)] {
                    return copy.prepareImport(file);
                });
                return;
            }
            if (importing.wait_for(std::chrono::seconds(0)) != std::future_status::ready) return;
            pending = importing.get();
            startPending(false);
        } catch (const std::exception &error) {
            pending.reset();
            SDL_Log("Wild import failed: %s", error.what());
            menu.showError(menu.english ? "Invalid save or slot already in use."
                                        : "Guardado incompatible o ranura ocupada.");
        }
        picking = false;
        bridge.releaseImport();
    }

    void leaveScene() {
        cancelGeneration();
        garden.clear();
        lab.clear();
        labs.release();
        if (opening || dismiss) AndroidDelivery().close();
        opening = dismiss = false;
        world.reset();
        pending.reset();
        if (!home) showHome();
        else audio();
    }

  public:
    void open(SDL_GPUDevice *gpu, SDL_GPUTextureFormat target, int, int) {
        device = gpu;
        format = target;
        const char *path = SDL_GetAndroidInternalStoragePath();
        if (!path) throw std::runtime_error(SDL_GetError());
        profile.root = std::filesystem::u8path(path) / "campaign";
        try {
            profile.read().apply(menu);
        } catch (const std::exception &error) {
            SDL_Log("Wild settings ignored: %s", error.what());
        }
        if (!media.init(device, format)) throw std::runtime_error(media.error);
        showHome();
    }
    void event(const SDL_Event &e) {
        if (picking) return;
        if (labs.active) {
            labs.event(e);
            if (!labs.active) labs.release();
        } else if (license.active) {
            license.event(e, width, height);
        } else if (media.active) {
            media.event(e);
        } else if (opening) {
            if (e.type == SDL_EVENT_KEY_DOWN && e.key.key == SDLK_ESCAPE) {
                if (film) {
                    AndroidDelivery().close();
                    opening = false;
                    finishFilm();
                } else leaveScene();
            } else if (world && e.type == SDL_EVENT_LOW_MEMORY) world->event(e);
            else if (!film && garden.event(e)) leaveScene();
        } else if (world) {
            world->event(e);
            if (world->applyPlayOptions(menu)) {
                try { profile.write(Preferences::from(menu)); }
                catch (const std::exception &error) { SDL_Log("Wild settings: %s",error.what()); }
                audio();
            }
            if (!world->active()) leaveScene();
        } else {
            auto &h = *home;
            if (h.journey.sample(h.time).moving && !(e.type == SDL_EVENT_KEY_DOWN && e.key.key == SDLK_ESCAPE)) {
                if (e.type == SDL_EVENT_FINGER_DOWN || e.type == SDL_EVENT_MOUSE_BUTTON_DOWN ||
                    (e.type == SDL_EVENT_KEY_DOWN && !e.key.repeat)) {
                    h.journey.finish();
                    menu.cancelPointer();
                }
                return;
            }
            const auto before = menu;
            menu.event(e);
            const auto action = std::exchange(menu.action, {});
            const auto prior = Preferences::from(before);
            const auto next = Preferences::from(menu);
            const bool changed = !(prior == next);
            if (before.screen != menu.screen || !action.empty() || changed) media.click();
            if (changed) {
                try {
                    profile.write(next);
                } catch (const std::exception &error) {
                    SDL_Log("Wild settings: %s", error.what());
                    prior.apply(menu);
                    menu.showError(menu.english ? "Could not save your settings." : "No se pudieron guardar los ajustes.");
                    return;
                }
                audio();
            }
            if (before.screen != menu.screen) SDL_Log("Wild menu page=%s", menu.screen.c_str());
            try {
                if (action == "start" || action == "random" || action == "load") {
                    fresh = action != "load";
                    if (action == "random") generate();
                    else if (fresh) pending = profile.prepareStart(menu.biome, menu.culture, true);
                    else pending = std::make_unique<PendingCampaign>(profile.load(menu.slotId));
                    startPending(fresh);
                    return;
                }
                if (action == "import") {
                    menu.cancelPointer();
                    AndroidDelivery().pickSave();
                    picking = true;
                    return;
                }
                if (action == "ga" || action == "banga" || action == "bangaAuthors") {
                    if (!license.open(action, menu.english)) throw std::runtime_error("License unavailable");
                    SDL_Log("Wild license %s", action.c_str());
                    return;
                }
                if (action == "crops" || action == "walls" || action == "destruction") {
                    AndroidDelivery().begin(menu, false, 0, true);
                    lab = action;
                    ended = false;
                    opening = true;
                    audio();
                    return;
                }
                if (action.rfind("act-", 0) == 0) {
                    const int act = std::stoi(action.substr(4));
                    if (act > 0 && act <= menu.unlocked) requestFilm(act);
                    return;
                }
                if (action == "erase" || action == "retry") {
                    if (action == "erase") profile.erase(menu.slotId);
                    refresh();
                    if (menu.screen == "library") menu.show("library", menu.slotsError ? "retry" : "crops");
                    else menu.show("continue", action == "erase" ? "back" : menu.continueFocus());
                }
            } catch (const std::exception &error) {
                cancelGeneration();
                pending.reset();
                SDL_Log("Wild profile error: %s", error.what());
                menu.showError(menu.english ? "Could not open the slot" : "No se pudo abrir la partida");
            }
            if (journeyDoor(menu.screen) != journeyDoor(before.screen) && menu.screen != "error") {
                h.displayed = before;
                h.journey.go(journeyDoor(menu.screen), h.time, menu.reduced);
            }
        }
    }
  private:
    bool pollDelivery() {
        if (picking) pollImport();
        if (media.active) return true;
        if (film && !opening) finishFilm();
        // Check loads too, even though a resumed slot has nothing to publish.
        if (!opening && world && world->sessionAccepted() && pending) {
            pending->publish();
            pending.reset();
        }
        if (!opening && world && world->movie()) {
            world->suspend(true);
            requestFilm(world->movie());
        }
        if (!opening) return true;
        if (!lab.empty()) {
            auto mount = AndroidDelivery().poll(ended);
            if (!mount) return false;
            resource::publish(std::move(mount));
            if (!labs.init(device, format)) throw std::runtime_error(labs.error);
            labs.storage(profile.root / "labs");
            if (!labs.open(lab, menu.english)) throw std::runtime_error(labs.error);
            SDL_Log("Wild library %s", lab.c_str());
            lab.clear();
            opening = false;
            dismiss = true;
            audio();
            return true;
        }
        if (film) {
            auto mount = AndroidDelivery().poll(ended);
            if (!mount) return false;
            resource::publish(std::move(mount));
            opening = false;
            dismiss = true;
            if (!media.open(film, menu.english, AndroidDelivery().displayDensity())) {
                SDL_Log("Wild film: %s", media.error.c_str());
                finishFilm();
            }
            return true;
        }
        if (generating.valid()) {
            if (generating.wait_for(std::chrono::seconds(0)) != std::future_status::ready) return false;
            pending = generating.get();
            SDL_Log("Wild terrain ready biome=%d culture=%d", menu.biome, menu.culture);
        }
        if (!ended || !world) {
            auto mount = AndroidDelivery().poll(ended);
            if (mount && !world) {
                resource::publish(std::move(mount));
                world = std::make_unique<AndroidCampaign>();
                garden.begin(device, format, pending->preview(), menu);
                world->begin(device, format, pending->preview(), uploads, geometryUploads, AndroidDelivery().displayDensity());
            }
        }
        if (!world) return false;
        const bool ready = world->ready();
        if (!ended || !garden.loaded(ready)) return false;
        if (garden.visible()) return true;
        if (!ready) return false;
        garden.stopSound();
        if (pending->staged()) {
            world->open(pending->take(), menu, fresh, profile);
        } else {
            world->open(pending->finish(), menu, fresh, profile);
            pending.reset();
        }
        SDL_Log("Wild opening finished, presenting %d/%d", menu.biome, menu.culture);
        opening = false;
        dismiss = garden.covered();
        return true;
    }
  public:
    // No swapchain acquisition while Android presents the movie. A failed
    // slot or transfer returns to the menu, leaving the original untouched.
    bool drawable() {
        try {
            return pollDelivery();
        } catch (const std::exception &error) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Wild load failed: %s", error.what());
            if (film) {
                AndroidDelivery().close();
                opening = false;
                finishFilm();
            } else {
                const bool resume = !fresh && (world || pending);
                leaveScene();
                if (resume && home) {
                    menu.show("continue", menu.continueFocus());
                    home->journey.go(journeyDoor(menu.screen), home->time, true);
                }
            }
            if (home) menu.showError(menu.english ? "Could not load the selection" : "No se pudo cargar la selección");
            return true;
        }
    }
    void submitted() {
        // Never drop Java's cover until the first garden (or fallback world)
        // frame has actually been submitted and both delivery events consumed.
        if (opening && garden.submitted(menu.sfx)) dismiss = true;
        if (!opening && world && world->gardenOpacity() <= 0) garden.endReveal();
        if (dismiss) {
            AndroidDelivery().close();
            dismiss = false;
        }
    }
    bool exiting() const { return menu.quit; }
    void suspend(bool value) {
        paused = value;
        garden.suspend(paused);
        audio();
        if (world) world->suspend(paused || film != 0);
    }
    auto stats() const { return world->stats(); }
    bool exploring() const { return world && world->active(); }
    void prepare(SDL_GPUCommandBuffer *cmd, int w, int h, float dt) {
        width = w;
        height = h;
        if (opening) return garden.prepare(cmd, *world, menu, w, h, dt);
        if (film || home) {
            auto &ui = home ? home->ui : world->ui;
            ui.begin();
            if (!media.prepare(cmd, ui, w, h, dt)) {
                SDL_Log("Wild film: %s", media.error.c_str());
                media.close();
            }
            if (labs.active && !labs.prepare(cmd, ui, w, h, dt)) {
                labs.release();
                menu.showError(menu.english ? "Could not open the library" : "No se pudo abrir la biblioteca");
            }
            if (license.active) license.draw(ui, w, h);
            if (film || labs.active || license.active) {
                auto &overlay = home ? home->overlay : world->overlay;
                if (!overlay.prepare(cmd, ui.vertices)) throw std::runtime_error(SDL_GetError());
                return;
            }
        }
        if (world) return world->prepare(cmd, menu, w, h, dt);
        auto &m = *home;
        m.time += dt;
        menu.resize(w, h);
        auto trip = m.journey.sample(m.time);
        if (!trip.moving || !trip.departing) m.displayed = menu;
        m.ui.begin();
        m.displayed.resize(w, h);
        wild::ui::prepareSlots(cmd, m.overlay, m.ui, m.displayed, profile);
        m.displayed.draw(m.ui, m.time);
        m.ui.fade(trip.opacity);
        if (!m.overlay.prepare(cmd, m.ui.vertices)) throw std::runtime_error(SDL_GetError());
    }
    bool drawHome(SDL_GPUCommandBuffer *cmd, SDL_GPUTexture *target, Uint32 w, Uint32 h) {
        if (!home || film || labs.active || license.active) return false;
        auto &m = *home;
        if (!m.renderer.draw(cmd, target, w, h, menu.reduced ? 0.f : m.time, 0, 0, 1, menu.sun,
                             menu.glow, menu.fireflies, Home::drawUi, &m, m.journey.sample(m.time),
                             menu.firePower, menu.menuQuality))
            throw std::runtime_error(SDL_GetError());
        return true;
    }
    void draw(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, int w, int h) {
        if (opening) {
            garden.draw(cmd, pass, w, h);
            world->overlay.draw(cmd, pass, w, h);
        } else if (film) {
            media.draw(cmd, pass, w, h);
            (home ? home->overlay : world->overlay).draw(cmd, pass, w, h);
        } else if (labs.active || license.active) {
            if (labs.active) labs.draw(cmd, pass, w, h);
            home->overlay.draw(cmd, pass, w, h);
        } else {
            world->draw(cmd, pass, w, h);
            garden.draw(cmd, pass, w, h, world->gardenOpacity());
        }
    }
    void release() {
        cancelGeneration();
        garden.shutdown();
        labs.release();
        media.release();
        home.reset();
        world.reset();
        geometryUploads.shutdown();
        uploads.shutdown();
        pending.reset();
    }
};
} // namespace wild::engine
