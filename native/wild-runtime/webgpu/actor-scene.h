#pragma once
#include "../world-effects.h"
#include "../guardian-facial-pose.h"
#include "../actor-prepare.h"
#include "../actor-sample.h"
#include "actor-pass.h"
#include "actor-motion.h"
#include "tutorial-hud.h"
#include "action-hud.h"
#include "../guide-palette.h"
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
    // Mesh ranges stay in upload order. Only the slot indices vary with the camera.
    struct Range {
        float x, y, z, scale;
        size_t source, first, end;
        ActorContact disk;
    };
    std::vector<Range> ranges_;
    std::vector<size_t> visible_, slots_;
    std::vector<ActorContact> contacts_;
    bool contactsChanged_ = false;
    std::vector<wild::render::ThreatMarker> markers_;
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
    bool dirty_ = false, reduced_ = false;
    void appendMeshes(unsigned id, const Model &m, const WorldActor &actor, const wild::actors::Sample &sample,
                      Uint32 offset, bool portrait, const GuardianFaceFrame *speech = nullptr) {
        const auto *face = id == guardianId ? &bank_ : nullptr;
#ifdef WILD_WEB_PROBE
        if (!showFace_ && !speech) face = nullptr;
#endif
        const wild::render::ActorSurface surface{m.lashSkin, m.lashLids, false, portrait, offset, face, speech};
        wild::render::actorMeshes(m.package, actor, sample, surface, wild::render::MaterialPass::all,
            [&](const ActorDraw &command) {
                auto &draw = draws_.emplace_back(command);
                draw.model = id;
                if (draw.face) {
                    auto &slot = (speech ? guideFaces_ : faces_)[draw.mesh];
                    slot = *draw.face;
                    draw.face = &slot;
                }
            });
    }
    bool appendGuide(float seconds) {
        const auto &m = *models_[guardianId];
        if (!std::isfinite(seconds) || seconds < 0)
            return false;
        std::optional<GuardianFaceFrame> face;
        std::optional<GuardianGestureSample> cue;
        if (speech_ && played_ >= 0) {
            cue = speech_->gestures.sample(voiceId_, language_, seconds, played_, true, reduced_);
            face = bank_.voices.sample(voiceId_, language_, played_, seconds, true, false, false, reduced_);
        }
        if (!wild::render::prepareGuide(guide_, m.package, speech_ ? &speech_->rig : nullptr,
                                        cue ? &*cue : nullptr, seconds, flight ? &*flight : nullptr))
            return false;
        bones_.insert(bones_.end(), guide_.bones.begin(), guide_.bones.end());
        wild::actors::Sample sample{};
        const auto &actor = guide_;
        if (!wild::actors::sample(m.package, actor, sample))
            return false;
        appendMeshes(guardianId, m, actor, sample, Uint32(worldBones_ / 4), !flight, face ? &*face : nullptr);
        return draws_.size() > worldCount_;
    }
    WorldActor planting_;
    template <class Height> bool buildDraws(Height heightAt, const std::vector<WorldItem> &items) {
        draws_.clear();
        ranges_.clear();
        markers_.clear();
        bones_.clear();
#ifdef WILD_WEB_PROBE
        physical_ = sampled_ = 0;
#endif
        if (!motion_.prepare(view_, heightAt, view_.animateAnimals))
            return false;
        for (size_t i = 0; i < view_.actors.size(); ++i) {
            const auto &source = view_.actors[i];
            const int id = actorIndex(source.model);
            if (id < 0 || size_t(id) >= capacity)
                return false;
            if (!models_[id]) {
                if (isAnimal(id)) markers_.push_back({source.x, source.y, source.z});
                continue;
            }
            const auto *row = motion_.sample(i, source);
            // AnimalDraw can leave an actor pending (e.g. outside the
            // palette capacity). Never substitute an unsampled clip.
            if (!row)
                continue;
            const auto &m = *models_[id];
            if (wild::render::planting(*row)) {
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
            const bool live = wild::render::livePose(actor);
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
            const auto start = draws_.size();
            appendMeshes(unsigned(id), m, actor, sample, offset, false);
            if (live && draws_.size() == start)
                return false;
#ifdef WILD_WEB_PROBE
            if (live)
                (actor.motionId ? sampled_ : physical_) += unsigned(draws_.size() - start);
#endif
            // The solver origin can move above or below the ground. Keep
            // the contact disc on the surface, independent of the pose.
            const float contactY = live ? heightAt(actor.x, actor.z) + .025f : actor.y;
            ActorContact disk{};
            wild::render::actorContact(actor, contactY, disk);
            if (draws_.size() > start)
                ranges_.push_back({actor.x, actor.y, actor.z, actor.scale, i, start, draws_.size(), disk});
        }
        return true;
    }

  public:
    ActorPass pass;
    TutorialHud tutorial;
    ActionHud actions;
    bool reducedMotion() const { return reduced_; }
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
    size_t visibleCount() const { return visible_.size(); }
    const WorldActor *visibleActor(size_t i) const {
        const auto source = ranges_[visible_[i]].source;
        return source == view_.actors.size() ? &guide_ : &view_.actors[source];
    }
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
    const auto &markers() const { return markers_; }
    const ActorPackage *guardianAsset() const {
        return models_[guardianId] ? &models_[guardianId]->package : nullptr;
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
    template <class Height> bool publish(const uint8_t *src, size_t size, unsigned bytes, Height height, int speed, bool paused) {
        if (bytes != binary_.size())
            return false;
        const auto state = nlohmann::json::parse(src, src + size, nullptr, false);
        const bool ok = state.is_object() && view_.build(state, binary_, height, !dirty_, speed, paused);
        binary_.clear();
        if (!ok || !motion_.accept(view_) || !actions.apply(state, height) || !tutorial.apply(state, state.value("english", false)))
            return false;
        reduced_ = state.value("reducedMotion", false);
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
    bool prepare(wild::WorldScene &scene, Height heightAt, const std::vector<WorldItem> &items, bool showGuide, float seconds) {
        if (dirty_) {
            if (!buildDraws(heightAt, items))
                return false;
            worldCount_ = draws_.size();
            worldBones_ = bones_.size();
        } else {
            draws_.resize(worldCount_);
            bones_.resize(worldBones_);
        }
        if (!ranges_.empty() && ranges_.back().source == view_.actors.size()) ranges_.pop_back();
        if ((flight || showGuide) && models_[guardianId] && !appendGuide(seconds))
            return false;
        if (flying())
            ranges_.push_back({guide_.x, guide_.y, guide_.z, guide_.scale, view_.actors.size(),
                               worldCount_, draws_.size(), {}});
        size_t disks = 0;
        wild::render::visibleActors(scene, ranges_, visible_, [&](const Range &range) {
            if (range.disk.radius <= 0) return;
            if (disks == contacts_.size()) {
                contacts_.push_back(range.disk);
                contactsChanged_ = true;
            } else if (std::memcmp(&contacts_[disks], &range.disk, sizeof(ActorContact))) {
                contacts_[disks] = range.disk;
                contactsChanged_ = true;
            }
            ++disks;
        });
        contacts_.resize(disks);
        slots_.clear();
        for (auto i : visible_)
            for (auto j = ranges_[i].first; j < ranges_[i].end; ++j)
                slots_.push_back(j);
        wild::render::footprints(scene, contacts_.data(), contacts_.size());
        return true;
    }
    bool contacts(WGPURenderPassEncoder encoder, const wild::WorldScene &scene, const float *vp) {
        if (!draws_.empty() &&
            !pass.uploadAndDrawContacts(encoder, scene, vp, draws_, contacts_, contactsChanged_,
                                        dirty_, bones_, worldCount_, worldBones_))
            return false;
        dirty_ = contactsChanged_ = false;
        return true;
    }
    bool drawWorld(WGPURenderPassEncoder encoder) {
        return pass.drawRange(encoder, draws_, 0, slots_.size(), slots_.data());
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
        case 5:
            return motion_.linked();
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
