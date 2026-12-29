#include "presentation.h"
#include "../resources/sdl-root.h"
#include <chrono>
#include <stdexcept>

namespace wild::engine {
void Presentation::open(SDL_GPUDevice *gpu, SDL_GPUTextureFormat format, int selected, int culture, bool externalVideo) {
    externalOpening = externalVideo;
    biome = selected;
    garden.reset(false, false);
    if (!ui.load() || !overlay.init(gpu, format, ui.pixels.data(), ui.width, ui.height))
        throw std::runtime_error(SDL_GetError());
    std::vector<uint8_t>().swap(ui.pixels);
    if (!externalOpening && !loading.init(gpu, format)) throw std::runtime_error(loading.error);
    if (!renderer.init(gpu, format)) throw std::runtime_error(renderer.error);
    auto root = std::filesystem::u8path(resource::basePath());
    draft = std::async(std::launch::async, [selected, culture, root, stop = cancelled] {
        auto world = Scene::open(Profile::previewSite(selected, culture), *stop);
        if (!world) return Draft{};
        auto assets = WorldRenderer::readAssets(world->world, root, stop);
        return Draft{std::move(world), std::move(assets)};
    });
}

void Presentation::pollLoad() {
    if (phase == Phase::Reading) {
        if (draft.wait_for(std::chrono::seconds(0)) != std::future_status::ready) return;
        auto next = draft.get();
        scene = std::move(next.scene);
        if (!scene || !renderer.beginLoad(scene->world, std::move(next.assets)))
            throw std::runtime_error(renderer.error);
        phase = Phase::Uploading;
    }
    if (phase != Phase::Uploading) return;
    switch (renderer.pollLoad(8u * 1024 * 1024)) {
        case WorldRenderer::LoadStatus::Creating:
        case WorldRenderer::LoadStatus::Uploading:
        case WorldRenderer::LoadStatus::Finalizing: return;
        case WorldRenderer::LoadStatus::Ready:
            controls.open(scene->world, scene->game, Preferences{});
            phase = Phase::Finishing;
            SDL_Log("Wild scene ready: %zu chunks, %zu objects", scene->world.chunks.size(),
                    scene->world.items.size());
            return;
        default: throw std::runtime_error(renderer.error.empty() ? SDL_GetError() : renderer.error);
    }
}

void Presentation::event(const SDL_Event &e) {
    if (e.type == SDL_EVENT_LOW_MEMORY) {
        if (scene) renderer.trimGeometry();
        return;
    }
    if (phase == Phase::Exploring) {
        if (reveal.moving() && (e.type == SDL_EVENT_FINGER_DOWN || e.type == SDL_EVENT_MOUSE_BUTTON_DOWN)) {
            reveal.finish();
            return;
        }
        controls.event(space.input(e));
    } else if (!externalOpening) garden.event(e);
}

void Presentation::prepare(SDL_GPUCommandBuffer *cmd, int width, int height, float dt) {
    pollLoad();
    ui.begin();
    elapsed += dt;
    if (externalOpening && phase == Phase::Finishing) {
        reveal.start(false);
        elapsed = 0;
        phase = Phase::Exploring;
    }
    if (!externalOpening && phase != Phase::Exploring) {
        garden.resize(width, height);
        const bool finishing = phase == Phase::Finishing;
        garden.update(dt, std::min(finishing ? .99f : .82f, elapsed / 4.f), finishing && !garden.interacting());
        if (garden.mature()) transition = std::min(1.f, transition + dt / 1.1f);
        auto frame = garden.frame();
        frame.biome = biome;
        frame.transition = transition;
        if (!loading.prepare(cmd, frame, width, height)) throw std::runtime_error(loading.error);
        if (transition < .35f) {
            garden.draw(ui, 0);
            if (transition > 0) ui.fade(1 - transition / .35f);
        }
        if (transition >= 1) {
            reveal.start(false);
            elapsed = 0;
            phase = Phase::Exploring;
        }
    }
    if (phase == Phase::Exploring) {
        space.resize(width, height, externalOpening);
        controls.resize(space.width, space.height);
        controls.update(dt);
        reveal.tick(dt);
        auto camera = worldRevealCamera(controls.camera, reveal.progress());
        if (!renderer.update({}, scene->world.night) ||
            !renderer.prepare(cmd, camera, width, height, elapsed))
            throw std::runtime_error(renderer.error);
        if (!reveal.moving()) controls.draw(ui, renderer.assetWarning());
        space.apply(ui);
    }
    if (!overlay.prepare(cmd, ui.vertices)) throw std::runtime_error(SDL_GetError());
}

void Presentation::draw(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, int width, int height) {
    if (phase == Phase::Exploring) renderer.draw(cmd, pass, width, height);
    const float opacity = phase == Phase::Exploring ? reveal.gardenOpacity() : 1.f;
    if (!externalOpening && opacity > 0) loading.draw(cmd, pass, width, height, opacity);
    overlay.draw(cmd, pass, width, height);
}

void Presentation::release() {
    cancelled->store(true);
    if (draft.valid()) draft.wait();
    renderer.release();
    loading.release();
    overlay.release();
}
} // namespace wild::engine
