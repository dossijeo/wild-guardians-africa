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
    // The WGP1 payload and the draw palette are owned by this surface.
    // Uploads may finish after another view arrives, so retain poses in the
    // actor list until they can be resolved against their resident skeletons.
    std::vector<uint8_t> binary_;
    std::vector<float> bones_;
    ActorUpload pending_;
    bool dirty_ = false;
    template <class Height> bool buildDraws(Height heightAt) {
        draws_.clear();
        contacts_.clear();
        bones_.clear();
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
            const bool live = !actor.bones.empty();
            const auto offset = Uint32(bones_.size() / 4);
            if (live) {
                if (sample.person || actor.bones.size() != sample.clip->bones.size() * 16 || actor.yaw != 0 ||
                    actor.scale != 1)
                    return false;
                bones_.insert(bones_.end(), actor.bones.begin(), actor.bones.end());
            }
            const auto start = draws_.size();
            for (size_t j = 0; j < m.package.meshes.size(); ++j) {
                ActorDraw draw{};
                draw.model = unsigned(id);
                draw.mesh = unsigned(j);
                draw.live = live;
                if (wild::actors::uniforms(m.package, actor, sample, m.package.meshes[j], draw.pose,
                                           draw.material, m.lashSkin, m.lashLids, false, false, offset))
                    draws_.push_back(draw);
            }
            if (live && draws_.size() == start)
                return false;
            // The solver origin can move above or below the ground. Keep
            // the contact disc on the surface, independent of the pose.
            const float contactY = live ? heightAt(actor.x, actor.z) + .025f : actor.y;
            if (draws_.size() > start && std::isfinite(contactY))
                contacts_.push_back({actor.x, contactY, actor.z, 1, actor.yaw,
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
    uint8_t *reserveBinary(unsigned n) {
        if (!n || n > 4u * 1024u * 1024u)
            return nullptr;
        binary_.resize(n);
        return binary_.data();
    }
    template <class Height> bool publish(const uint8_t *src, size_t size, unsigned bytes, Height height) {
        if (bytes != binary_.size())
            return false;
        const auto state = nlohmann::json::parse(src, src + size, nullptr, false);
        const bool ok = state.is_object() && view_.build(state, binary_, height);
        binary_.clear();
        if (!ok)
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
    template <class Height>
    bool encode(WGPURenderPassEncoder encoder, const wild::WorldScene &scene, const float *vp,
                Height heightAt) {
        if (dirty_ && !buildDraws(heightAt))
            return false;
        if (!draws_.empty() && !pass.encode(encoder, scene, vp, draws_, contacts_, dirty_, bones_))
            return false;
        dirty_ = false;
        return true;
    }
#ifdef WILD_WEB_PROBE
    unsigned draws() const { return unsigned(draws_.size()); }
    unsigned liveDraws() const {
        return unsigned(std::count_if(draws_.begin(), draws_.end(), [](const auto &d) { return d.live; }));
    }
    const WorldActor *target(bool live) const {
        for (const auto &actor : view_.actors) {
            int id = actorIndex(actor.model);
            if ((!live || !actor.bones.empty()) && id >= 0 && size_t(id) < capacity && models_[id])
                return &actor;
        }
        return nullptr;
    }
#endif
};
} // namespace wild::webgpu
