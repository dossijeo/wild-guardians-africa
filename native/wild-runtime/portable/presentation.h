#pragma once
#include "scene.h"
#include "../ui-space.h"
#include "../loading-renderer.h"
#include "../loading-garden.h"
#include "../world-controls.h"
#include "../world-renderer.h"
#include "../world-reveal.h"
#include <future>

namespace wild::engine {
class Presentation {
    struct Draft {
        std::unique_ptr<Scene> scene;
        std::shared_ptr<WorldPreparedAssets> assets;
    };
    std::shared_ptr<std::atomic_bool> cancelled = std::make_shared<std::atomic_bool>(false);
    std::future<Draft> draft;
    std::unique_ptr<Scene> scene;
    WorldRenderer renderer;
    WorldControls controls;
    WorldReveal reveal;
    LoadingRenderer loading;
    LoadingGarden garden;
    UiSpace space;
    WildUI ui;
    UiRenderer overlay;
    enum class Phase { Reading, Uploading, Finishing, Exploring } phase = Phase::Reading;
    float elapsed = 0, transition = 0;
    int biome = 0;
    bool externalOpening = false;
    void pollLoad();
  public:
    void open(SDL_GPUDevice *, SDL_GPUTextureFormat, int biome, int culture, bool externalVideo = false);
    bool preload() { pollLoad(); return phase == Phase::Finishing; }
    void event(const SDL_Event &);
    bool exiting() const { return controls.back || garden.cancelled; }
    const WorldCamera &camera() const { return controls.camera; }
    bool exploring() const { return phase == Phase::Exploring && !reveal.moving(); }
    void prepare(SDL_GPUCommandBuffer *, int width, int height, float dt);
    void draw(SDL_GPUCommandBuffer *, SDL_GPURenderPass *, int width, int height);
    void release();
    wild::geometry::StreamStats stats() const { return renderer.geometryStats(); }
};
} // namespace wild::engine
