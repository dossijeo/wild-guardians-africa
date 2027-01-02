#pragma once
#include "world-composition.h"
#include "actor-sample.h"
#include "actor-swim.h"
#include "guardian-facial-pose.h"
#include "guide-palette.h"
#include "motion/sample-rows.h"
#include "motion/render-palette.h"
#include "world-effects.h"

namespace wild::render {
inline bool planting(const WorldActor &a) {
    return a.clip == "plant" && a.load.field && a.time < acting::SeedBed::end;
}
inline bool livePose(const WorldActor &a) { return a.motionId || !a.bones.empty(); }
// Both hosts use the first clip's canonical skeleton for live animal poses.
// The tutorial guide has its own rig and never enters this path.
inline bool validInlinePose(const WorldActor &a, size_t joints) {
    if(a.water.inlinePose && actors::personModel(a.model))
        return !a.motionId && joints==28 && a.bones.size()==16*(joints+(a.clip=="carry"?9:0)) &&
               std::all_of(a.bones.begin(),a.bones.end(),[](float v){return std::isfinite(v);});
    return !a.motionId && !actors::personModel(a.model) && joints && a.bones.size() % 16 == 0 &&
           a.bones.size() / 16 == joints && (a.yaw == 0 || (a.water.inlinePose && std::isfinite(a.yaw))) && a.scale == 1 &&
           std::all_of(a.bones.begin(), a.bones.end(), [](float v) { return std::isfinite(v); });
}
// Reserve the batch prefix only when a resident actor draws from it. Retained
// scenes have already applied SampleRows. Immediate scenes still refer to the
// publication, so check the same source index without sampling twice.
struct ActorPalettes {
    motion::PaletteLayout layout;
    const motion::PaletteBatch *batch = nullptr;
    template<class Models>
    bool begin(const std::vector<WorldActor> &actors, const Models &models,
               const motion::PaletteBatch *poses, const motion::SampleRows *rows = nullptr) {
        if (!poses) return true;
        for (size_t i = 0; i < actors.size(); ++i) {
            const auto &a = actors[i];
            if (!a.motionId && !(rows && a.sampleId && rows->contains(i))) continue;
            const int id = wild::actors::actorIndex(a.model);
            if (id < 0 || size_t(id) >= models.size()) return false;
            if (!models[id]) continue;
            if (!layout.beginBatch(poses)) return false;
            batch = poses;
            break;
        }
        return true;
    }
    // Inline skeletons have been checked by validInlinePose at admission.
    // The independently animated guide also appends its own matrices.
    bool bind(const WorldActor &actor, size_t joints, std::uint32_t &offset) {
        if (actor.motionId) return motion::resolveRenderPalette(actor, batch, joints, offset);
        return layout.append(actor.bones.size(), offset);
    }
};

// An absent model gets a marker. A resident animal awaiting a sample can
// only fall back to its clip when the producer supplies a usable animation.
enum class MissingPose { bakedClip, wait };

// Keep publication indices for SampleRows, even after filtering missing models.
// A deferred pass retains each row. An immediate pass may borrow unchanged
// rows and reuse one scratch actor for sampling and field projection.
template<class Models, class Store, class Emit>
bool sceneActors(const std::vector<WorldActor> &source, const Models &models,
                 const motion::SampleRows *rows, const std::vector<WorldItem> &items,
                 std::vector<ThreatMarker> &markers, MissingPose missing, Store store, Emit emit) {
    markers.clear();
    for (size_t i = 0; i < source.size(); ++i) {
        const auto &a = source[i];
        const int id = actors::actorIndex(a.model);
        if (id < 0 || size_t(id) >= models.size()) return false;
        if (!models[id]) {
            missingActor(markers, id, a);
            continue;
        }
        const bool seed = planting(a);
        const bool sample = a.sampleId && rows;
        if (a.sampleId && !rows && missing == MissingPose::wait) continue;
        auto *copy = store(sample || seed || a.water.depth>0);
        if (copy) *copy = a;
        if (sample) {
            if (!copy || !rows->apply(i, *copy)) return false;
            if (!copy->motionId && missing == MissingPose::wait) continue;
        }
        if (seed) {
            if (!copy) return false;
            models[id]->poses.project(*copy, items);
        }
        if (copy && a.water.depth>0)
            swimActor(i,id,a,*copy,models[id]->swimAsset(),models[id]->poses,rows);
        const WorldActor &row = copy ? *copy : a;
        if (!emit(i, id, row)) return false;
    }
    return true;
}

// Solver and sampled pose origins can leave the surface. Moving the root
// vertically must not lift the contact shadow or sink it below the terrain.
template<class Surface>
bool actorContact(const WorldActor &a, const Surface &surface, WorldInstance &disk,
                  const motion::PaletteBatch *poses = nullptr) {
    if (a.model == "guardian") return false;
    float x = a.x, z = a.z;
    if (poses && a.motionId && a.motionIndex < poses->size() && poses->id(a.motionIndex) == a.motionId) {
        const auto shift = poses->contact(a.motionIndex);
        x += shift[0];
        z += shift[1];
    }
    const float ground = livePose(a)
        ? surface.height(x, z, std::numeric_limits<float>::quiet_NaN()) + .025f : a.y;
    if (!std::isfinite(ground)) return false;
    disk = {x, ground, z, 1, a.yaw, actors::contactRadius(a.model) * a.scale, 1, 0};
    return true;
}
// A guide can enter a single layer. A pending package is normal during
// streaming. Once resident, even an idle portrait must have a usable clip.
// The plan borrows the package and flight for this preparation only.
struct GuidePlan {
    const ActorClip *clip = nullptr;
    const GuardianRig *pointing = nullptr;
    const GuideFlight *flight = nullptr;
    float seconds = 0;

    bool begin(WorldActor &previous, bool portrait, const ActorPackage *asset, float clock,
               const GuideFlight *travel) {
        *this = {};
        previous.bones.clear();
        previous.glance = 0;
        if ((!portrait && !travel) || !asset) return true;
        const auto *idle = actors::actorClip(*asset, "guardian", "Tutorial_Idle");
        const float time = travel ? travel->time : clock;
        if (!idle || !idle->frames || idle->bones.empty() || !std::isfinite(time) || time < 0 ||
            !std::isfinite(idle->rate) || idle->rate <= 0 || !std::isfinite(idle->duration) || idle->duration <= 0)
            return false;
        clip = idle;
        pointing = asset->pointing.get();
        flight = travel;
        seconds = time;
        return true;
    }
    bool prepare(WorldActor &guide, GuardianVoicePose *voice, const GuardianGestureSample *cue, GuideMenuPose menu = {}) const {
        // Aim the articulated hand at the control without relocating the
        // portrait into world space or replacing the voice gesture.
        const GuideFlight hand{0,0,0,0,1,seconds,menu.reach,.52f,-.135f,0};
        const auto *aim = !flight && menu.reach > 0 && pointing ? &hand : flight;
        if (!clip || !guidePalette(guide.bones, *clip, pointing, voice, cue, seconds, aim, &guide.glance))
            return false;
        if (!flight && menu.bank != 0) {
            const float c = std::cos(menu.bank), s = std::sin(menu.bank);
            for (size_t i = 0; i < guide.bones.size(); i += 4) {
                const float y = guide.bones[i+1], z = guide.bones[i+2];
                guide.bones[i+1] = y*c - z*s;
                guide.bones[i+2] = y*s + z*c;
            }
        }
        guide.x = flight ? flight->x : 0;
        guide.y = flight ? flight->y : 0;
        guide.z = flight ? flight->z : 0;
        guide.yaw = flight ? flight->yaw : menu.yaw;
        guide.scale = flight ? flight->scale : 1;
        guide.time = seconds;
        return true;
    }
};

struct ActorDraw {
    unsigned model = 0, mesh = 0;
    actors::Pose pose;
    actors::Material material;
    bool live = false, blended = false;
    const GuardianFacialPose *face = nullptr;
};
struct ActorSurface {
    int lashSkin, lashLids;
    bool srgb, portrait;
    Uint32 offset;
    const GuardianFaceBank *face;
    const GuardianFaceFrame *speech;
    float guideMagic = 1.f;
};

// Borrowed for one submission. Select the pose and facial inputs just once,
// even when opaque and translucent meshes are encoded in separate passes.
struct PreparedActor {
    actors::Sample sample;
    ActorSurface surface;
    acting::CastExpression cast;
    double lidScale = 1.;
    unsigned model = 0;
    bool live = false;
    MaterialLayers passes;

    bool prepare(unsigned id, const ActorPackage &asset, const WorldActor &actor,
                 const acting::WorkerPoses *poses, ActorSurface options) {
        if (!actors::sample(asset, actor, sample, poses)) return false;
        model = id;
        live = livePose(actor);
        passes = ((live && !actor.water.inlinePose) || sample.skeletonOnly) ? asset.passes.rigged : asset.passes.all;
        if (!passes.includes(MaterialPass::all)) return false;
        surface = options;
        if (!live) surface.offset = 0;
        cast = surface.face && actor.castActing && !surface.portrait && !live &&
               actor.model == "guardian" && actor.id == "summoned-guardian"
                   ? acting::castExpression(actor.clip, actor.time) : acting::CastExpression{};
        if (!surface.portrait && actor.id != "tutorial-guide") surface.speech = nullptr;
        lidScale = surface.speech && !surface.portrait ? guideLidScale(actor.glance) : 1.;
        return true;
    }
};

// The facial pose is borrowed only during emit. Deferred uploads must copy it.
template<class Emit>
void actorMeshes(const PreparedActor &prepared, MaterialPass pass, Emit emit) {
    const auto &sample = prepared.sample;
    const auto &asset = *sample.asset;
    const auto &actor = *sample.actor;
    const auto &surface = prepared.surface;
    for (size_t j = 0; j < asset.meshes.size(); ++j) {
        const auto &mesh = asset.meshes[j];
        const auto layer = materialPass(asset.materials[mesh.material]);
        if (pass != MaterialPass::all && pass != layer) continue;
        ActorDraw draw{};
        draw.mesh = unsigned(j);
        draw.model = prepared.model;
        draw.live = prepared.live;
        draw.blended = layer == MaterialPass::blended;
        if (!actors::uniforms(asset, actor, sample, mesh, draw.pose, draw.material, surface.lashSkin,
                              surface.lashLids, surface.srgb, surface.portrait, surface.offset))
            continue;
        // Keep the reveal clock independent of the sampled voice and idle pose.
        if (surface.portrait || actor.id == "tutorial-guide") draw.material.pbr[0] = surface.guideMagic;
        if (surface.face && (prepared.cast || surface.speech)) {
            const auto pose = guardianFacialPose(*surface.face, mesh.name, prepared.cast, surface.speech, prepared.lidScale);
            draw.face = &pose;
            emit(draw);
        } else {
            emit(draw);
        }
    }
}
} // namespace wild::render
