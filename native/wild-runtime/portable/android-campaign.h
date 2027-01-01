#pragma once
#include "../world-view.h"
#include "../ui-renderer.h"
#include "../wild-menu.h"

namespace wild::engine {
// Own all readers until their workers have retired. The next selection may
// publish different package ranges only once this object has been destroyed.
class AndroidCampaign {
    WorldView view;
    int width = 0, height = 0;
    bool intro = false;
  public:
    UiRenderer overlay;
    WildUI ui;
    ~AndroidCampaign() {
        view.shutdown();
        view.renderer.release();
        overlay.release();
    }
    void begin(SDL_GPUDevice *device, SDL_GPUTextureFormat format, const Campaign &snapshot,
               BackgroundJob<void> &uploads, BackgroundJob<void> &geometryUploads, float density) {
        view.setTutorialDensity(density);
        if (!ui.load(false, device) || !overlay.init(device, format, ui.pixels.data(), ui.width, ui.height, false, false, ui.astc))
            throw std::runtime_error(SDL_GetError());
        std::vector<uint8_t>().swap(ui.pixels);
        if (!view.renderer.init(device, format, &uploads, &geometryUploads)) throw std::runtime_error(view.renderer.error);
        view.prepareMusic();
        view.begin(snapshot, 0);
    }
    bool ready() {
        view.poll();
        return view.ready();
    }
    void open(Campaign snapshot, const WildMenu &menu, bool fresh, const Profile &profile) {
        view.open(std::move(snapshot), Preferences::from(menu), fresh, profile);
        SDL_Log("Wild campaign ready fresh=%d", int(fresh));
    }
    void event(const SDL_Event &event) {
        if (event.type == SDL_EVENT_LOW_MEMORY) {
            if (view.ready()) view.renderer.trimGeometry();
        } else if (active() && width && height) view.event(event, width, height);
    }
    bool applyPlayOptions(WildMenu &menu) { return view.applyPlayOptions(menu); }
    bool sessionAccepted() const {
        if (view.startFailed()) throw std::runtime_error("Campaign start failed");
        return view.sessionActive();
    }
    int movie() const { return view.campaignMovie(); }
    void finishMovie() { view.finishCampaignMovie(); }
    auto stats() const { return view.renderer.geometryStats(); }
    bool active() const { return view.active; }
    float gardenOpacity() const { return view.gardenOpacity(); }
    void suspend(bool paused) { if (active()) view.suspend(paused); }
    void prepare(SDL_GPUCommandBuffer *cmd, const WildMenu &menu, int w, int h, float dt) {
        width = w;
        height = h;
        view.collectRetired();
        view.advance(dt);
        ui.begin();
        if (!view.prepare(cmd, ui, menu, w, h, dt)) throw std::runtime_error(view.renderer.error);
        if (!overlay.prepare(cmd, ui.vertices)) throw std::runtime_error(SDL_GetError());
        if (!intro && view.showingIntroduction()) {
            intro = true;
            SDL_Log("Wild tutorial basic.introduction");
        }
    }
    void draw(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, int w, int h) {
        view.renderer.draw(cmd, pass, w, h);
        overlay.draw(cmd, pass, w, h);
    }
};
} // namespace wild::engine
