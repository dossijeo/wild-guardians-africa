#pragma once
#include "../world-effects.h"
#include "../guardian-facial-pose.h"
#include "../actor-prepare.h"
#include "../actor-sample.h"
#include "actor-pass.h"
#include "actor-motion.h"
#include "actor-inbetweens.h"
#include "tutorial-hud.h"
#include "action-hud.h"
#include "../guide-palette.h"
#include <algorithm>
#include <array>
#include <memory>
#include <vector>

namespace wild::webgpu {
class ActorScene {
    struct Model {
        ActorPackage package;
        const ActorPackage &swimAsset() const { return package; }
        std::uint64_t lastSeen = 0;
        wild::acting::WorkerPoses poses;
        int lashSkin = -1, lashLids = -1;
    };
    static constexpr size_t capacity = wild::render::ActorDemand::capacity;
    wild::render::ActorDemand demand_;
    wild::render::ActorDemand::RetryTimes retry_{};
    bool guideNeeded() const { return tutorial.visible() || tutorial.goal || flight; }
    std::array<std::unique_ptr<Model>, capacity> models_;
    // Only the summoned guardian can have a facial expression. Keep a slot
    // per mesh, with stable addresses until all draws have been submitted.
    std::vector<GuardianFacialPose> faces_;
    GuardianFaceBank bank_;
    std::vector<uint8_t> pendingFace_;
    ActorView view_;
    ActorInbetweens frames_;
    wild::render::CastSource castSource_;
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
        wild::render::MaterialLayers passes;
    };
    wild::render::MaterialLayers visiblePasses_, guidePasses_;
    std::vector<Range> ranges_;
    std::vector<size_t> visible_, slots_;
    std::vector<ActorContact> contacts_;
    bool contactsChanged_ = false;
    std::vector<wild::render::ThreatMarker> markers_;
    // The WGP1 payload and the draw palette are owned by this surface.
    // Uploads may finish after another view arrives, so retain poses in the
    // actor list until they can be resolved against their resident skeletons.
    std::vector<uint8_t> binary_;
    std::vector<float> bones_; // Inline physical poses only.
    Uint32 worldFloats_ = 0;
    bool usesBatch_ = false;
    ActorUpload pending_;
    WorldActor guide_{"tutorial-guide", "guardian", "Tutorial_Idle", 0, 0, 0, 0, 0, 1, 0, {}};
    struct Speech {
        GuardianVoicePose rig;
        GuardianGestureBank gestures;
    };
    std::unique_ptr<Speech> speech_;
    // A speech download can complete after the last guide draw. Keep only the
    // skeleton names needed to check the rig across model retirement/reload.
    std::vector<std::string> speechBones_;
    std::vector<GuardianFacialPose> guideFaces_;
    std::string voiceId_, language_;
    double played_ = -1;
    size_t worldCount_ = 0;
    bool dirty_ = false, reduced_ = false;
    bool projectionDirty_ = false;
    void appendMeshes(const wild::render::PreparedActor &prepared) {
        wild::render::actorMeshes(prepared, wild::render::MaterialPass::all,
            [&](const ActorDraw &command) {
                auto &draw = draws_.emplace_back(command);
                if (draw.face) {
                    auto &slot = (prepared.surface.speech ? guideFaces_ : faces_)[draw.mesh];
                    slot = *draw.face;
                    draw.face = &slot;
                }
            });
    }
    bool appendGuide(const wild::render::GuidePlan &plan) {
        const auto &m = *models_[guardianId];
        const float seconds = plan.seconds;
        std::optional<GuardianFaceFrame> face;
        std::optional<GuardianGestureSample> cue;
        if (speech_ && played_ >= 0) {
            cue = speech_->gestures.sample(voiceId_, language_, seconds, played_, true, false);
            face = bank_.voices.sample(voiceId_, language_, played_, seconds, true, false, false, false);
        }
        if (!plan.prepare(guide_, speech_ ? &speech_->rig : nullptr, cue ? &*cue : nullptr, menuPose))
            return false;
        wild::render::ActorPalettes palettes{{ActorPass::paletteLimit, worldFloats_}};
        Uint32 offset;
        if (!palettes.bind(guide_, 0, offset)) return false;
        wild::render::PreparedActor prepared;
        if (!prepared.prepare(guardianId, m.package, guide_, nullptr,
                {m.lashSkin, m.lashLids, false, !flight, offset, &bank_, face ? &*face : nullptr, menuPose.magic}))
            return false;
        guidePasses_ = prepared.passes;
        appendMeshes(prepared);
        return draws_.size() > worldCount_;
    }
    WorldActor scratch_;
    template <class Surface> bool buildDraws(const Surface &surface, const std::vector<WorldItem> &items) {
        draws_.clear();
        ranges_.clear();
        bones_.clear();
#ifdef WILD_WEB_PROBE
        physical_ = sampled_ = 0;
#endif
        // A late sprout changes the presentation of the current pose only.
        // Reuse the animation sample and its physics exits until the next publication.
        if (dirty_ && !motion_.prepare(view_, [&](float x, float z) { return surface.heightAt(x,z); }, view_.animateAnimals))
            return false;
        wild::render::ActorPalettes palettes{{ActorPass::paletteLimit}};
        if (!palettes.begin(view_.actors, models_, motion_.batch(), motion_.rows())) return false;
        usesBatch_ = palettes.batch != nullptr;
        worldFloats_ = palettes.layout.floats;
        auto store = [&](bool edit) { return edit ? &scratch_ : nullptr; };
        return wild::render::sceneActors(view_.actors, models_, motion_.rows(), items, markers_,
                                         wild::render::MissingPose::wait, store,
                                         [&](size_t i, int id, const WorldActor &actor) {
            const auto &m = *models_[id];
            const auto *face = id == guardianId ? &bank_ : nullptr;
#ifdef WILD_WEB_PROBE
            if (!showFace_) face = nullptr;
#endif
            wild::render::PreparedActor prepared;
            if (!prepared.prepare(id, m.package, actor, &m.poses,
                                  {m.lashSkin, m.lashLids, false, false, 0, face, nullptr})) {
                std::fprintf(stderr, "Invalid actor pose: %s/%s\n", actor.model.c_str(), actor.clip.c_str());
                return false;
            }
            const bool live = prepared.live;
            auto &offset = prepared.surface.offset;
            if (live) {
                const auto joints = prepared.sample.clip->bones.size();
                if (!actor.motionId && !wild::render::validInlinePose(actor, joints)) return false;
                if (!palettes.bind(actor, joints, offset)) return false;
                if (!actor.motionId) {
                    bones_.insert(bones_.end(), actor.bones.begin(), actor.bones.end());
                    worldFloats_ = palettes.layout.floats;
                }
            }
            const auto start = draws_.size();
            appendMeshes(prepared);
#ifdef WILD_WEB_PROBE
            if (live)
                (actor.motionId ? sampled_ : physical_) += unsigned(draws_.size() - start);
#endif
            ActorContact disk{};
            wild::render::actorContact(actor, surface, disk, palettes.batch);
            if (draws_.size() > start)
                ranges_.push_back({actor.x, actor.y, actor.z, actor.scale, i, start, draws_.size(), disk, prepared.passes});
            return true;
        });
    }

  public:
    ActorPass pass;
    TutorialHud tutorial;
    ActionHud actions;
    void placementChanged() {
        // Keep dirty_ reserved for unpublished actor changes. ActorView uses
        // it to decide whether the last publication actually reached a draw.
        if (!dirty_ && std::any_of(view_.actors.begin(), view_.actors.end(), wild::render::planting))
            projectionDirty_ = true;
    }
    bool interpolating() const { return frames_.active(); }
    bool reducedMotion() const { return reduced_; }
    wild::GuideMenuPose menuPose;
    std::optional<wild::GuideFlight> flight;
    const WorldActor *flying() const { return flight && guiding() ? &guide_ : nullptr; }
    bool guiding() const { return draws_.size() > worldCount_; }
    bool installSpeech(const uint8_t *src, size_t tracks, size_t gestures) {
        if (speechBones_.empty() || !tracks || !gestures || speech_)
            return false;
        try {
            speech_ = std::make_unique<Speech>(
                Speech{GuardianVoicePose::loadMemory(src, tracks, &speechBones_),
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
    void played(const TutorialLayout &layout, double seconds) {
        played_ = layout.animateSpeech(reduced_) && std::isfinite(seconds) ? seconds : -1;
    }
    const WorldActor *portrait() const { return !flight && guiding() ? &guide_ : nullptr; }
    size_t visibleCount() const { return visible_.size(); }
    const WorldActor *visibleActor(size_t i) const {
        const auto source = ranges_[visible_[i]].source;
        return source == view_.actors.size() ? &guide_ : &view_.actors[source];
    }
    bool drawPortrait(WGPURenderPassEncoder encoder) {
        return pass.drawRange(encoder, draws_, worldCount_, draws_.size(), guidePasses_);
    }
    const std::vector<WorldEffect> &effects() const { return view_.effects; }
    wild::render::SpellOverlay &spellOverlay() { return view_.spellOverlay; }
    bool initialized = false;
    static const char *name(unsigned id) { return id < capacity ? actorNames[id] : nullptr; }
    bool summoned() const {
        return castSource_.present();
    }
    const WorldActor *guardian() const {
        return models_[guardianId] ? castSource_.get(view_.actors) : nullptr;
    }
    const auto &markers() const { return markers_; }
    const ActorPackage *guardianAsset() const {
        return models_[guardianId] ? &models_[guardianId]->package : nullptr;
    }
    int missing(std::uint64_t now = 0) const {
        // Retry limits apply only while a model is speculative.
        const auto next = demand_.request(models_,guideNeeded());
        return demand_.speculative(next.id) && now < retry_[next.id]
            ? demand_.request(models_,guideNeeded(),now,&retry_).id : next.id;
    }
    bool anticipates(int id) const { return demand_.speculative(id); }
    void defer(unsigned id, std::uint64_t now) {
        if (id >= capacity || !isAnimal(id)) return;
        pending_ = {};
        retry_[id] = now + 15000;
    }
    bool discardObsolete(unsigned id) {
        if (demand_.wants(int(id), guideNeeded())) return false;
        pending_ = {};
        pendingFace_.clear();
        return true;
    }
    uint8_t *reserveMotion(unsigned motion, unsigned support, unsigned collider, unsigned recovery,
                           unsigned manifest, unsigned clips) {
        return motion_.reserve(motion, support, collider, recovery, manifest, clips);
    }
    bool installMotion(unsigned id) { return name(id) && isAnimal(id) && motion_.install(name(id)); }
    uint8_t *reserveBinary(unsigned n) {
        if (!n || n > 4u * 1024u * 1024u)
            return nullptr;
        binary_.resize(n);
        return binary_.data();
    }
    template <class Height> bool publish(const uint8_t *src, size_t size, unsigned bytes, Height height, int speed, bool paused,
                                        SummonSite site = {}) {
        if (bytes != binary_.size())
            return false;
        const auto state = nlohmann::json::parse(src, src + size, nullptr, false);
        const auto previousTime=view_.elapsed;
        const auto previousSession=view_.session;
        const bool ok = state.is_object() && view_.build(state, binary_, height, !dirty_, speed, paused, site);
        binary_.clear();
        if (!ok) return false;
        castSource_ = {};
        if (!motion_.accept(view_) || !actions.apply(state, height) || !tutorial.apply(state, state.value("english", false)))
            return false;
        castSource_ = wild::render::CastSource::published(view_.actors);
        demand_ = {};
        demand_.anticipate(state.value("raidModels",0u));
        // Retain these five across long readings and the hiring sheet. A
        // farmer can begin walking on the first frame after confirmation.
        if (state.contains("hud")) {
            demand_.add(guardianId);
            for (int i=0;i<4;++i) demand_.add(i);
        }
        for (const auto &actor : view_.actors)
            if (!demand_.add(actorIndex(actor.model))) return false;
        // A restore can be one advance before a raid or dispatch. Warm only
        // model slots, without synthesizing bodies, poses, cues or collisions.
        const auto upcoming = state.find("openingModels");
        if (upcoming != state.end() && upcoming->is_array() && upcoming->size() <= capacity) {
            for (const auto &model : *upcoming) {
                if (!model.is_string()) continue;
                const int id = actorIndex(model.get_ref<const std::string &>());
                if (id >= 0) demand_.add(id);
            }
        }
        reduced_ = state.value("reducedMotion", false);
        frames_.begin(view_,view_.elapsed-previousTime,speed,!dirty_ && previousSession==view_.session &&
                      !reduced_ && !paused && !state.value("hiring",false) && !state.value("paused",false));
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
    bool install(unsigned id, std::uint64_t now) {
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
                if (model->package.clips.empty()) return false;
                const auto &names = model->package.clips.front().bones;
                if (!speechBones_.empty() && speechBones_ != names) return false;
                auto bank = GuardianFaceBank::readWeb(std::move(pendingFace_),
                                                      {upload.file.get(), upload.fileLength});
                faces_.resize(model->package.meshes.size());
                guideFaces_.resize(model->package.meshes.size());
                if (!pass.upload(id, model->package, upload, bank.bytes.data() + bank.payload,
                                 bank.bytes.size() - bank.payload))
                    return false;
                if (speechBones_.empty()) speechBones_ = names;
                bank_.meshes = std::move(bank.meshes);
                bank_.voices = std::move(bank.voices);
            } catch (const std::exception &e) {
                std::fprintf(stderr, "Guardian face: %s\n", e.what());
                return false;
            }
        } else if (!pendingFace_.empty() || !pass.upload(id, model->package, upload))
            return false;
        // A newer publication can hide the model between installation and
        // the first draw. Its grace period starts with this upload.
        model->lastSeen = now;
        models_[id] = std::move(model);
        dirty_ = true;
        return true;
    }
    template <class Surface>
    bool prepare(wild::WorldScene &scene, const Surface &surface, const std::vector<WorldItem> &items, bool showGuide, float seconds, std::uint64_t now) {
        if(frames_.present(view_,surface,now))dirty_=true;
        if (castSource_.faceRitual(view_.actors,scene.eyeNight[0],scene.eyeNight[2])) projectionDirty_=true;
        if (dirty_ || projectionDirty_) {
            if (!buildDraws(surface, items))
                return false;
            worldCount_ = draws_.size();
        } else {
            draws_.resize(worldCount_);
        }
        guidePasses_ = {};
        if (!ranges_.empty() && ranges_.back().source == view_.actors.size()) ranges_.pop_back();
        const auto &guardian = models_[guardianId];
        wild::render::GuidePlan plan;
        if (!plan.begin(guide_, showGuide, guardian ? &guardian->package : nullptr, seconds,
                        flight ? &*flight : nullptr) || (plan.clip && !appendGuide(plan)))
            return false;
        if (flying())
            ranges_.push_back({guide_.x, guide_.y, guide_.z, guide_.scale, view_.actors.size(),
                               worldCount_, draws_.size(), {}, guidePasses_});
        // Old draws and portrait references are gone. Only models outside the
        // full publication can retire, including when a camera hides actors.
        const int expired = demand_.expired(models_, showGuide || guideNeeded(), now);
        if (expired >= 0) {
            pass.retire(expired);
            models_[expired].reset();
            if (expired == guardianId) {
                faces_.clear();
                guideFaces_.clear();
                bank_ = {};
            }
        }
        contactsChanged_ |= wild::render::actorContacts(scene, ranges_, visible_, contacts_, 0,
            [](const Range &range, ActorContact &disk) {
                disk = range.disk;
                return disk.radius > 0;
            });
        slots_.clear();
        visiblePasses_ = {};
        for (auto i : visible_) {
            visiblePasses_.add(ranges_[i].passes);
            for (auto j = ranges_[i].first; j < ranges_[i].end; ++j)
                slots_.push_back(j);
        }
        return true;
    }
    bool contacts(WGPURenderPassEncoder encoder, const wild::WorldScene &scene, const float *vp) {
        if (!draws_.empty() &&
            !pass.uploadAndDrawContacts(encoder, scene, vp, draws_, contacts_, contactsChanged_,
                                        dirty_ || projectionDirty_, usesBatch_ ? motion_.batch() : nullptr,
                                        bones_, guide_.bones, worldCount_))
            return false;
        dirty_ = projectionDirty_ = contactsChanged_ = false;
        return true;
    }
    bool drawWorld(WGPURenderPassEncoder encoder) {
        return pass.drawRange(encoder, draws_, 0, slots_.size(), visiblePasses_, slots_.data());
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
