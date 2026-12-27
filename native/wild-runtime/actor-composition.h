#pragma once
#include "world-composition.h"
#include "actor-sample.h"
#include "guardian-facial-pose.h"
#include "guide-palette.h"

namespace wild::render {
inline bool planting(const WorldActor &a) {
    return a.clip == "plant" && a.load.field && a.time < acting::SeedBed::end;
}
inline bool livePose(const WorldActor &a) { return a.motionId || !a.bones.empty(); }
// Solver and sampled pose origins can leave the surface. Moving the root
// vertically must not lift the contact shadow or sink it below the terrain.
template<class Height>
bool actorContact(const WorldActor &a, Height heightAt, WorldInstance &disk) {
    if (a.model == "guardian") return false;
    const float ground = livePose(a) ? heightAt(a.x, a.z) + .025f : a.y;
    if (!std::isfinite(ground)) return false;
    disk = {a.x, ground, a.z, 1, a.yaw, actors::contactRadius(a.model) * a.scale, 1, 0};
    return true;
}
inline bool prepareGuide(WorldActor &guide, const ActorPackage &asset, GuardianVoicePose *voice,
                         const GuardianGestureSample *cue, float seconds, const GuideFlight *flight) {
    const auto *clip = actors::actorClip(asset, "guardian", "Tutorial_Idle");
    if (!clip || !guidePalette(guide.bones, *clip, asset.pointing.get(), voice, cue, seconds, flight, &guide.glance))
        return false;
    guide.x = flight ? flight->x : 0;
    guide.y = flight ? flight->y : 0;
    guide.z = flight ? flight->z : 0;
    guide.yaw = flight ? flight->yaw : 0;
    guide.scale = flight ? flight->scale : 1;
    guide.time = flight ? flight->time : seconds;
    return true;
}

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
};
enum class MaterialPass { opaque, blended, all };
inline constexpr MaterialPass materialOrder[]{MaterialPass::opaque, MaterialPass::blended};

// Emit borrowed commands. SDL consumes them immediately, WebGPU keeps the
// uniforms and copies facial data into its persistent upload slots.
template<class Emit>
void actorMeshes(const ActorPackage &asset, const WorldActor &actor, const actors::Sample &sample,
                 const ActorSurface &surface, MaterialPass pass, Emit emit) {
    const bool live = livePose(actor);
    const auto cast = surface.face && actor.castActing && !surface.portrait && !live &&
                      actor.model == "guardian" && actor.id == "summoned-guardian"
                          ? acting::castExpression(actor.clip, actor.time) : acting::CastExpression{};
    const auto *speech = surface.portrait || actor.id == "tutorial-guide" ? surface.speech : nullptr;
    const double lidScale = speech && !surface.portrait && actor.id == "tutorial-guide"
                                ? guideLidScale(actor.glance) : 1.;
    for (size_t j = 0; j < asset.meshes.size(); ++j) {
        const auto &mesh = asset.meshes[j];
        const bool blended = asset.materials[mesh.material].alpha == 2;
        if (pass != MaterialPass::all && blended != (pass == MaterialPass::blended)) continue;
        ActorDraw draw{};
        draw.mesh = unsigned(j);
        draw.live = live;
        draw.blended = blended;
        if (!actors::uniforms(asset, actor, sample, mesh, draw.pose, draw.material, surface.lashSkin,
                              surface.lashLids, surface.srgb, surface.portrait, surface.offset))
            continue;
        if (surface.face && (cast || speech)) {
            const auto pose = guardianFacialPose(*surface.face, mesh.name, cast, speech, lidScale);
            draw.face = &pose;
            emit(draw);
        } else {
            emit(draw);
        }
    }
}
} // namespace wild::render
