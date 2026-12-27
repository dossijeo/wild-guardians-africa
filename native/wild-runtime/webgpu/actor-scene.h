#pragma once
#include "../guardian-emit.h"
#include "../guardian-facial-pose.h"
#include "../actor-prepare.h"
#include "../actor-sample.h"
#include "actor-pass.h"
#include "actor-motion.h"
#include "tutorial-hud.h"
#include "action-hud.h"
#include "../guide-flight.h"
#include "../guardian-voice-pose.h"
#include "../tutorial-guardian-gestures.h"
#include <array>
#include <memory>
#include <vector>

namespace wild::webgpu {
class ActorScene {
    struct Model {
        ActorPackage package;
        wild::acting::WorkerPoses poses;
        int lashSkin = -1, lashLids = -1;
    };
    static constexpr size_t capacity = std::size(actorNames);
    std::array<std::unique_ptr<Model>, capacity> models_;
    // Only the summoned guardian can have a facial expression. Keep a slot
    // per mesh, with stable addresses until all draws have been submitted.
    std::vector<GuardianFacialPose> faces_;
    GuardianFaceBank bank_;
    std::vector<uint8_t> pendingFace_;
    ActorView view_;
    ActorMotion motion_;
#ifdef WILD_WEB_PROBE
    bool showFace_ = true;
    unsigned physical_ = 0, sampled_ = 0;
#endif
    std::vector<ActorDraw> draws_;
    std::vector<ActorContact> contacts_;
    // The WGP1 payload and the draw palette are owned by this surface.
    // Uploads may finish after another view arrives, so retain poses in the
    // actor list until they can be resolved against their resident skeletons.
    std::vector<uint8_t> binary_;
    std::vector<float> bones_;
    ActorUpload pending_;
    WorldActor guide_{"tutorial-guide", "guardian", "Tutorial_Idle", 0, 0, 0, 0, 0, 1, 0, {}};
    struct Speech {
        GuardianVoicePose rig;
        GuardianGestureBank gestures;
    };
    std::unique_ptr<Speech> speech_;
    std::vector<GuardianFacialPose> guideFaces_;
    std::string voiceId_, language_;
    double played_ = -1;
    size_t worldCount_ = 0, worldBones_ = 0;
    bool dirty_ = false;
    bool appendGuide(float seconds) {
        const auto &m = *models_[guardianId];
        if (!std::isfinite(seconds) || seconds < 0)
            return false;
        guide_.time = seconds;
        guide_.x = guide_.y = guide_.z = guide_.yaw = 0;
        guide_.scale = 1;
        guide_.bones.clear();
        std::optional<GuardianFaceFrame> face;
        if (flight) {
            const auto &f = *flight;
            const auto *clip = wild::actors::actorClip(m.package, guide_.model, guide_.clip);
            if (!clip || !m.package.pointing || !(f.scale > 0) || !clip->frames)
                return false;
            guide_.x = f.x;
            guide_.y = f.y;
            guide_.z = f.z;
            guide_.yaw = f.yaw;
            guide_.scale = f.scale;
            guide_.time = f.time;
            const float phase = float(std::fmod(f.time * clip->rate, double(clip->frames)));
            m.package.pointing->sample(guide_.bones, clip->bones.size(), phase,
                                       wild::guideAim<GuardianRig::Vec>(f), f.weight);
            bones_.insert(bones_.end(), guide_.bones.begin(), guide_.bones.end());
        } else if (speech_ && played_ >= 0) {
            const auto pose = speech_->gestures.sample(voiceId_, language_, seconds, played_, true, false);
            if (pose) {
                speech_->rig.sample(guide_.bones, seconds, pose->clip, pose->gestureTime, pose->gestureWeight,
                                    false, true, pose->explanation);
                if (guide_.bones.size() != m.package.clips.front().bones.size() * 16)
                    return false;
                bones_.insert(bones_.end(), guide_.bones.begin(), guide_.bones.end());
            }
            face = bank_.voices.sample(voiceId_, language_, played_, seconds, true, false, false, false);
        }
        wild::actors::Sample sample{};
        const auto &actor = guide_;
        if (!wild::actors::sample(m.package, actor, sample))
            return false;
        for (size_t j = 0; j < m.package.meshes.size(); ++j) {
            ActorDraw draw{};
            draw.model = guardianId;
            draw.mesh = unsigned(j);
            draw.live = !actor.bones.empty();
            if (face) {
                guideFaces_[j] = guardianFacialPose(bank_, m.package.meshes[j].name, {}, &*face);
                draw.face = &guideFaces_[j];
            }
            if (wild::actors::uniforms(m.package, actor, sample, m.package.meshes[j], draw.pose,
                                       draw.material, m.lashSkin, m.lashLids, false, !flight,
                                       Uint32(worldBones_ / 4)))
                draws_.push_back(draw);
        }
        return draws_.size() > worldCount_;
    }
    WorldActor planting_;
    template <class Height> bool buildDraws(Height heightAt, const std::vector<WorldItem> &items) {
        draws_.clear();
        contacts_.clear();
        bones_.clear();
#ifdef WILD_WEB_PROBE
        physical_ = sampled_ = 0;
#endif
        if (!motion_.prepare(view_, heightAt))
            return false;
        for (size_t i = 0; i < view_.actors.size(); ++i) {
            const auto &source = view_.actors[i];
            const int id = actorIndex(source.model);
            if (id < 0 || size_t(id) >= capacity)
                return false;
            if (!models_[id])
                continue;
            const auto *row = motion_.sample(i, source);
            // AnimalDraw can leave an actor pending (e.g. outside the
            // palette capacity). Never substitute an unsampled clip.
            if (!row)
                continue;
            const auto &m = *models_[id];
            if (row->clip == "plant" && row->load.field && row->time < wild::acting::SeedBed::end) {
                // Keep the published row for the next transition. Reuse this copy for each draw.
                planting_ = *row;
                m.poses.project(planting_, items);
                row = &planting_;
            }
            const auto &actor = *row;
            wild::actors::Sample sample{};
            if (!wild::actors::sample(m.package, actor, sample, &m.poses)) {
                std::fprintf(stderr, "Missing actor clip %s/%s\n", actor.model.c_str(), actor.clip.c_str());
                return false;
            }
            const bool live = actor.motionId || !actor.bones.empty();
            const auto offset = Uint32(bones_.size() / 4);
            if (live) {
                if (sample.person || actor.yaw != 0 || actor.scale != 1)
                    return false;
                if (actor.motionId) {
                    if (!actor.bones.empty() || !motion_.append(actor, sample.clip->bones.size(), bones_))
                        return false;
                } else {
                    if (actor.bones.size() != sample.clip->bones.size() * 16)
                        return false;
                    bones_.insert(bones_.end(), actor.bones.begin(), actor.bones.end());
                }
            }
            auto cast = id == guardianId && actor.castActing
                            ? wild::acting::castExpression(actor.clip, actor.time)
                            : wild::acting::CastExpression{};
#ifdef WILD_WEB_PROBE
            if (!showFace_)
                cast = {};
#endif
            const auto start = draws_.size();
            for (size_t j = 0; j < m.package.meshes.size(); ++j) {
                ActorDraw draw{};
                draw.model = unsigned(id);
                draw.mesh = unsigned(j);
                draw.live = live;
                if (cast) {
                    faces_[j] = guardianFacialPose(bank_, m.package.meshes[j].name, cast, nullptr);
                    draw.face = &faces_[j];
                }
                if (wild::actors::uniforms(m.package, actor, sample, m.package.meshes[j], draw.pose,
                                           draw.material, m.lashSkin, m.lashLids, false, false, offset))
                    draws_.push_back(draw);
            }
            if (live && draws_.size() == start)
                return false;
#ifdef WILD_WEB_PROBE
            if (live)
                (actor.motionId ? sampled_ : physical_) += unsigned(draws_.size() - start);
#endif
            // The solver origin can move above or below the ground. Keep
            // the contact disc on the surface, independent of the pose.
            const float contactY = live ? heightAt(actor.x, actor.z) + .025f : actor.y;
            if (id != guardianId && draws_.size() > start && std::isfinite(contactY))
                contacts_.push_back({actor.x, contactY, actor.z, 1, actor.yaw,
                                     wild::actors::contactRadius(actor.model) * actor.scale, 1, 0});
        }
        return true;
    }

  public:
    ActorPass pass;
    TutorialHud tutorial;
    ActionHud actions;
    std::optional<wild::GuideFlight> flight;
    const WorldActor *flying() const { return flight && guiding() ? &guide_ : nullptr; }
    bool guiding() const { return draws_.size() > worldCount_; }
    bool installSpeech(const uint8_t *src, size_t tracks, size_t gestures) {
        const auto &model = models_[guardianId];
        if (!model || model->package.clips.empty() || !tracks || !gestures || speech_)
            return false;
        try {
            speech_ = std::make_unique<Speech>(
                Speech{GuardianVoicePose::loadMemory(src, tracks, &model->package.clips.front().bones),
                       GuardianGestureBank::loadMemory(src + tracks, gestures)});
            return true;
        } catch (const std::exception &e) {
            std::fprintf(stderr, "Guide speech: %s\n", e.what());
            return false;
        }
    }
    void voice(const uint8_t *id, size_t length, bool english) {
        voiceId_.assign(reinterpret_cast<const char *>(id), length);
        language_ = english ? "en" : "es";
    }
    void played(double seconds) { played_ = std::isfinite(seconds) ? seconds : -1; }
    const WorldActor *portrait() const { return !flight && guiding() ? &guide_ : nullptr; }
    bool drawPortrait(WGPURenderPassEncoder encoder) {
        return pass.drawRange(encoder, draws_, worldCount_, draws_.size());
    }
    const std::vector<WorldEffect> &effects() const { return view_.effects; }
    bool initialized = false;
    static const char *name(unsigned id) { return id < capacity ? actorNames[id] : nullptr; }
    bool summoned() const {
        return !view_.actors.empty() && view_.actors.back().model == actorNames[guardianId];
    }
    const WorldActor *guardian() const {
        return summoned() && models_[guardianId] ? &view_.actors.back() : nullptr;
    }
    void beams(std::vector<DefenseVertex> &vertices, float distance) const {
        if (auto *actor = guardian())
            appendGuardianBeams(vertices, *actor, models_[guardianId]->package, view_.effects, distance);
    }
    int missing() const {
        if ((summoned() || tutorial.visible() || tutorial.goal) && !models_[guardianId])
            return guardianId;
        for (const auto &actor : view_.actors) {
            int id = actorIndex(actor.model);
            if (id >= 0 && size_t(id) < capacity && !models_[id])
                return id;
        }
        return -1;
    }
    uint8_t *reserveMotion(unsigned a, unsigned b) { return motion_.reserve(a, b); }
    bool installMotion(unsigned id) { return name(id) && isAnimal(id) && motion_.install(name(id)); }
    uint8_t *reserveBinary(unsigned n) {
        if (!n || n > 4u * 1024u * 1024u)
            return nullptr;
        binary_.resize(n);
        return binary_.data();
    }
    template <class Height> bool publish(const uint8_t *src, size_t size, unsigned bytes, Height height, int speed) {
        if (bytes != binary_.size())
            return false;
        const auto state = nlohmann::json::parse(src, src + size, nullptr, false);
        const bool ok = state.is_object() && view_.build(state, binary_, height, !dirty_ && speed < 5);
        binary_.clear();
        if (!ok || !motion_.accept(view_) || !actions.apply(state, height) || !tutorial.apply(state, state.value("english", false)))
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
    uint8_t *reserveFace(unsigned n) {
        if (!pending_.file || !pendingFace_.empty() || n < 16 || n > 16u * 1024 * 1024)
            return nullptr;
        pendingFace_.resize(32u + n);
        return pendingFace_.data();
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
        if (isAnimal(id) &&
            (model->package.clips.empty() || !motion_.matches(key, model->package.clips.front().bones)))
            return false;
        wild::actors::Preparation prepared;
        prepared.prepare(key, model->package, upload);
        model->poses = prepared.poses;
        model->lashSkin = prepared.lashSkin;
        model->lashLids = prepared.lashLids;
        if (id == guardianId) {
            try {
                auto bank = GuardianFaceBank::readWeb(std::move(pendingFace_),
                                                      {upload.file.get(), upload.fileLength});
                faces_.resize(model->package.meshes.size());
                guideFaces_.resize(model->package.meshes.size());
                if (!pass.upload(id, model->package, upload, bank.bytes.data() + bank.payload,
                                 bank.bytes.size() - bank.payload))
                    return false;
                bank_.meshes = std::move(bank.meshes);
                bank_.voices = std::move(bank.voices);
            } catch (const std::exception &e) {
                std::fprintf(stderr, "Guardian face: %s\n", e.what());
                return false;
            }
        } else if (!pendingFace_.empty() || !pass.upload(id, model->package, upload))
            return false;
        models_[id] = std::move(model);
        dirty_ = true;
        return true;
    }
    template <class Height>
    bool encode(WGPURenderPassEncoder encoder, const wild::WorldScene &scene, const float *vp,
                Height heightAt, const std::vector<WorldItem> &items, bool showGuide, float seconds) {
        if (dirty_) {
            if (!buildDraws(heightAt, items))
                return false;
            worldCount_ = draws_.size();
            worldBones_ = bones_.size();
        } else {
            draws_.resize(worldCount_);
            bones_.resize(worldBones_);
        }
        if ((flight || showGuide) && models_[guardianId] && !appendGuide(seconds))
            return false;
        if (!draws_.empty() &&
            !pass.encode(encoder, scene, vp, draws_, contacts_, dirty_, bones_, worldCount_, worldBones_))
            return false;
        if (flying() && !pass.drawRange(encoder, draws_, worldCount_, draws_.size()))
            return false;
        dirty_ = false;
        return true;
    }
#ifdef WILD_WEB_PROBE
    void showFace(bool show) {
        if (show != showFace_) {
            showFace_ = show;
            dirty_ = true;
        }
    }
    bool guideSpeaking() const { return portrait() && !guide_.bones.empty(); }
    unsigned targets() const {
        unsigned n = 0;
        for (const auto &d : draws_)
            if (d.face)
                n += d.face->count;
        return n;
    }
    unsigned guardianDraws() const {
        return unsigned(
            std::count_if(draws_.begin(), draws_.end(), [](const auto &d) { return d.model == guardianId; }));
    }
    unsigned draws() const { return unsigned(draws_.size()); }
    unsigned liveDraws() const { return physical_; }
    unsigned motionStat(unsigned field) const {
        switch (field) {
        case 0:
            return sampled_;
        case 1:
            return motion_.starts();
        case 2:
            return motion_.blends();
        case 4:
            return motion_.ends();
        default:
            return motion_.failures();
        }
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
