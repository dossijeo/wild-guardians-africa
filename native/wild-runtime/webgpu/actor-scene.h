#pragma once
#include "../actor-prepare.h"
#include "../actor-sample.h"
#include "actor-pass.h"
#include "actor-view.h"
#include <array>
#include <memory>
#include <vector>

namespace wild::webgpu {
class ActorScene {
    struct Model {
        ActorPackage package;
        int lashSkin = -1, lashLids = -1;
    };
    static constexpr size_t capacity = std::size(actorNames);
    std::array<std::unique_ptr<Model>, capacity> models_;
    ActorView view_;
    std::vector<ActorDraw> draws_;
    std::vector<ActorContact> contacts_;
    ActorUpload pending_;
    bool dirty_ = false;
    bool buildDraws() {
        draws_.clear();
        contacts_.clear();
        for (const auto &actor : view_.actors) {
            const int id = actorIndex(actor.model);
            if (id < 0 || size_t(id) >= capacity)
                return false;
            if (!models_[id])
                continue;
            const auto &m = *models_[id];
            wild::actors::Sample sample{};
            if (!wild::actors::sample(m.package, actor, sample)) {
                std::fprintf(stderr, "Missing actor clip %s/%s\n", actor.model.c_str(), actor.clip.c_str());
                return false;
            }
            const auto start = draws_.size();
            for (size_t j = 0; j < m.package.meshes.size(); ++j) {
                ActorDraw draw{};
                draw.model = unsigned(id);
                draw.mesh = unsigned(j);
                if (wild::actors::uniforms(m.package, actor, sample, m.package.meshes[j], draw.pose,
                                           draw.material, m.lashSkin, m.lashLids))
                    draws_.push_back(draw);
            }
            if (draws_.size() > start)
                contacts_.push_back({actor.x, actor.y, actor.z, 1, actor.yaw,
                                     wild::actors::contactRadius(actor.model) * actor.scale, 1, 0});
        }
        return true;
    }

  public:
    ActorPass pass;
    bool initialized = false;
    static const char *name(unsigned id) { return id < capacity ? actorNames[id] : nullptr; }
    int missing() const {
        for (const auto &actor : view_.actors) {
            int id = actorIndex(actor.model);
            if (id >= 0 && size_t(id) < capacity && !models_[id])
                return id;
        }
        return -1;
    }
    template <class Height> bool publish(const uint8_t *src, size_t size, double elapsed, Height height) {
        auto rows = nlohmann::json::parse(src, src + size, nullptr, false);
        if (!rows.is_array() || !std::isfinite(elapsed) || elapsed < 0 || !view_.build(rows, elapsed, height))
            return false;
        dirty_ = true;
        return true;
    }
    uint8_t *reserve(unsigned n) {
        if (pending_.file || n < 16 || n > 96 * 1024 * 1024)
            return nullptr;
        pending_.file.reset(new (std::nothrow) uint8_t[n]);
        pending_.fileLength = n;
        return pending_.file.get();
    }
    bool install(unsigned id) {
        const auto *key = name(id);
        if (!key || models_[id] || !pending_.file || !initialized)
            return false;
        auto model = std::make_unique<Model>();
        std::string error;
        ActorUpload upload;
        if (!decodeActorPackage(key, std::move(pending_), model->package, upload, error)) {
            std::fprintf(stderr, "Actor %s: %s\n", key, error.c_str());
            return false;
        }
        wild::actors::Preparation prepared;
        prepared.prepare(key, model->package, upload);
        model->lashSkin = prepared.lashSkin;
        model->lashLids = prepared.lashLids;
        if (!pass.upload(id, model->package, upload))
            return false;
        models_[id] = std::move(model);
        dirty_ = true;
        return true;
    }
    bool encode(WGPURenderPassEncoder encoder, const wild::WorldScene &scene, const float *vp) {
        if (dirty_ && !buildDraws())
            return false;
        if (!draws_.empty() && !pass.encode(encoder, scene, vp, draws_, contacts_, dirty_))
            return false;
        dirty_ = false;
        return true;
    }
#ifdef WILD_WEB_PROBE
    unsigned draws() const { return unsigned(draws_.size()); }
    const WorldActor *target() const {
        for (const auto &actor : view_.actors) {
            int id = actorIndex(actor.model);
            if (id >= 0 && size_t(id) < capacity && models_[id])
                return &actor;
        }
        return nullptr;
    }
#endif
};
} // namespace wild::webgpu
