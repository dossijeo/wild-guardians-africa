#pragma once
#include "actor-assets.h"
#include "actor-uniform.h"
#include "world-frame.h"
#include "worker-step.h"
#include "worker-seed.h"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <limits>
#include <string>
namespace wild::actors {
inline bool personModel(const std::string &m) noexcept {
    return m == "olderMale" || m == "olderFemale" || m == "youngMale" || m == "youngFemale";
}
inline float contactRadius(const std::string &model) noexcept {
    if (personModel(model))
        return .45f;
    if (model == "warthog")
        return 1.1f;
    if (model == "hyena")
        return .9f;
    if (model == "buffalo")
        return .97f;
    if (model == "lion")
        return .85f;
    return 1.55f;
}
inline const ActorClip *actorClip(const ActorPackage &asset, const std::string &model,
                                  const std::string &requested) {
    auto find = [&](const auto &name) -> const ActorClip * {
        for (const auto &clip : asset.clips)
            if (clip.name == name)
                return &clip;
        return nullptr;
    };
    if (const auto *exact = find(requested))
        return exact;
    // Older WGA packages have the same Idle + Float + Mantle_Breeze base.
    if (model == "guardian" && requested == "Spell_Awakening")
        return find("Tutorial_Idle");
    const bool person = personModel(model);
    if (requested == "walk")
        return find(person ? "Walk_Skip" : "Walking");
    if (requested == "run")
        return find(person ? "Run" : "Running");
    if (requested == "idle")
        return find(person ? "Idle" : "Walking");
    if (requested == "plant")
        return find("Plant");
    if (requested == "harvest")
        return find("Harvest");
    if (requested == "carry" || requested == "ground-crate")
        return find("Carry_Crate");
    if (requested == "water")
        return find("Water");
    if (requested == "fall")
        return find("Fall");
    if (requested == "getup")
        return find("Worker_GetUp");
    if (requested == "alert")
        return find("Alert");
    if (requested == "attack")
        return find("Charged_Upward_Slash");
    return nullptr;
}
struct Sample {
    const ActorPackage *asset = nullptr;
    const WorldActor *actor = nullptr;
    const ActorClip *clip = nullptr;
    Uint32 lowerA = 0, lowerB = 0, upperA = 0, upperB = 0;
    float fraction = 0, layer = 0;
    bool person = false;
    float stanceLift = .025f;
    const ActorMesh *hand = nullptr;
    Uint32 shift = 0;
    bool packedHoe = false;
    bool skeletonOnly = false;
};
inline bool sample(const ActorPackage &asset, const WorldActor &entity, Sample &out,
                   const wild::acting::WorkerPoses *prepared = nullptr) {
    if (asset.clips.empty() || !std::isfinite(entity.time) || entity.time < 0 ||
        !std::isfinite(entity.recoveryExit) || entity.recoveryExit < 0 || entity.recoveryExit > 1)
        return false;
    // The sample borrows an immutable actor for all of its material passes.
    for (float v : {entity.x, entity.y, entity.z, entity.yaw, entity.scale, entity.glance, entity.lift,
                    entity.restTurn, entity.restTilt, entity.torsoTurn, entity.torsoTilt, entity.blink,
                    entity.gazeX, entity.gazeY, entity.smile, entity.mouth})
        if (!std::isfinite(v))
            return false;
    if (entity.scale <= 0)
        return false;
    const bool live = entity.motionId || !entity.bones.empty();
    const auto *clip = live && !(entity.water.inlinePose && personModel(entity.model)) ? &asset.clips.front() : actorClip(asset, entity.model, entity.clip);
    if (!clip || clip->frames < 2 || clip->times.size() != clip->frames || !clip->layers ||
        !std::isfinite(clip->duration) || clip->duration <= 0)
        return false;
    const bool person = personModel(entity.model) && entity.clip != "ground-crate";
    // Live animal draws need only the rig. Both hosts bind the external
    // palette and replace all four offsets in uniforms(). Once ownership
    // ends the next draw resolves the requested WGA clip normally.
    if (live && !person && entity.model != "guardian") {
        out = {&asset, &entity, clip};
        return true;
    }
    double time = entity.clip == "idle" && !person ? 0. : double(entity.time);
    // The last field Plant sample leads into Water. Float rounding near the
    // action boundary must not wrap it back to the first planting pose.
    const bool fieldPlant = prepared && prepared->canReady && entity.load.field &&
                            !entity.recoveryExit && !live && clip->name == "Plant";
    // Float conversion can still round an active task to its final key.
    // The WGA loop is for preview playback, not a second job or fall.
    const bool holdEnd = person && !live && !entity.sampleId &&
        (clip->name == "Fall" || clip->name == "Plant" || clip->name == "Water" || clip->name == "Harvest");
    time = clip->loop && !fieldPlant && !holdEnd ? std::fmod(time, clip->duration) : std::min(time, clip->times.back());
    if (entity.step.otherFoot && person && !live && !entity.sampleId && !entity.recoveryExit &&
        entity.step.from==WorldActor::Step::none && clip->name=="Run" && clip->loop &&
        clip->frames==21 && std::abs(clip->duration-2./3.)<.00001) {
        time += .5*clip->duration;
        if (time>=clip->duration) time-=clip->duration;
    }
    const bool landing = person && !live && !entity.sampleId && entity.recoveryExit > 0 &&
                         clip->name == "Idle" && clip->layers == 1 && clip->loop && clip->frames == 115 &&
                         clip->bones.size() == 28 && clip->times.front() == 0;
    if (!landing && clip->name == "Idle" && entity.recoveryExit > 0) {
        const double x = entity.recoveryExit;
        time *= 1 - x * x * (3 - 2 * x);
    }
    const auto next = std::upper_bound(clip->times.begin(), clip->times.end(), time);
    // Tutorial_Idle stores 360 keys for 12 seconds, without a duplicate endpoint.
    const bool wrap = next == clip->times.end() && !live && clip->loop &&
                      clip->duration > clip->times.back() && entity.model == "guardian" &&
                      clip->name == "Tutorial_Idle" && clip->times.front() == 0;
    const std::size_t a = wrap ? clip->frames - 1 : next == clip->times.begin()
                              ? 0
                              : std::min<std::size_t>(std::size_t(next - clip->times.begin() - 1),
                                                      clip->frames - 2),
                      b = wrap ? 0 : a + 1;
    const double span = (wrap ? clip->duration : clip->times[b]) - clip->times[a];
    if (!std::isfinite(time) || !std::isfinite(span) || span <= 0)
        return false;
    const std::uint64_t stride = (std::uint64_t(clip->bones.size()) + clip->attachments.size()) * 4;
    const bool exitSample = entity.gaitSample>entity.recoveryExit && entity.gaitSample<=1 &&
                            person && entity.faceTraits && !live && !entity.sampleId && clip->layers==5 &&
                            (entity.clip=="walk" || entity.clip=="run") &&
                            entity.step.from==WorldActor::Step::none && !entity.step.otherFoot;
    const float layer = (exitSample ? entity.gaitSample : entity.recoveryExit) * float(clip->layers - 1);
    const Uint32 lo = Uint32(std::floor(layer)), hi = std::min(lo + 1, clip->layers - 1);
    if (stride > UINT32_MAX ||
        std::uint64_t(clip->baseFloat4) + (std::uint64_t(hi) * clip->frames + std::max(a,b)) * stride > UINT32_MAX)
        return false;
    // Resolve the matrix rows once per actor, before drawing any meshes.
    // The final walk layer aliases a single rest pose after packing the transitions.
    using Poses = wild::acting::WorkerPoses;
    static constexpr Poses plain{};
    const auto &poses = prepared ? *prepared : plain;
    Poses::Sample rows{poses.offset(*clip, lo, Uint32(a)), poses.offset(*clip, lo, Uint32(b)),
                       float(std::clamp((time - clip->times[a]) / span, 0., 1.))};
    // GetUp finishes at Idle key zero. Ease directly to the current
    // phase, without playing a full idle cycle in a fraction of a second.
    // Stay on the same two-row sampling path. Recover subframe timing last.
    if (landing) {
        const float u = std::min(1.f, (1.f - entity.recoveryExit) / .9f);
        const bool right = rows.mix >= .5f;
        if (u < 1.f)
            rows = {clip->baseFloat4, right ? rows.b : rows.a, u*u*(3.f-2.f*u)};
        else
            rows.mix += (float(right)-rows.mix) * std::min(1.f, entity.recoveryExit*10.f);
    }
    bool gripHoe = false;
    const bool planting = fieldPlant && entity.load.furrow && poses.seed.start &&
                          time >= poses.seed.release && time < poses.seed.end;
    const bool reachCan = fieldPlant && a >= Poses::canStart;
    if (poses.rest && person && !live && !entity.recoveryExit && !exitSample) {
        const auto &cue = entity.step;
        if (unsigned(cue.from) > unsigned(WorldActor::Step::water))
            return false;
        for (float v : {cue.age, cue.phase, cue.target, cue.planted, entity.load.rise,
                        entity.load.planted, entity.load.release, entity.load.lastPhase})
            if (!std::isfinite(v)) return false;
        rows = poses.select(entity, rows);
        if (planting)
            rows = poses.seed.sample(float(time));
        else if (reachCan)
            rows = {poses.canOffset(Uint32(a)), poses.canOffset(Uint32(b)), rows.mix};
        if (cue.from != WorldActor::Step::none && (fieldPlant || entity.load.furrow))
            rows = poses.approach(entity, asset, *clip, rows, gripHoe);
        else if (cue.from != WorldActor::Step::none)
            rows = wild::acting::stepSample(entity, asset, *clip, poses, rows);
    }
    out = {&asset, &entity, clip, rows.a, rows.b, poses.offset(*clip, hi, Uint32(a)),
           poses.offset(*clip, hi, Uint32(b)), rows.mix, layer - float(lo), person};
    // The scene already places the root 25 mm above the terrain. Retain the
    // extra clearance only while the hands or a downed body need that height.
    if (person && prepared && prepared->stepReady && !live && !entity.sampleId && entity.scale == 1.f) {
        const float t = float(time), left = float(clip->duration - time);
        const auto ease = Poses::ease;
        float hold = 0;
        if (clip->name == "Fall") hold = ease(t / .18f);
        else if (clip->name == "Worker_GetUp") hold = ease(left / .24f);
        else if (clip->name == "Water") hold = ease(std::min(t, left) / .16f);
        // Repair is already grounded by the scene root. Keep the extra
        // lift for the projected furrow and unmodified clips. Do not key
        // placement to field acting, which switches off during hiring.
        else if ((clip->name == "Dig" && (!poses.hoeReady || entity.load.furrow)) ||
                 (fieldPlant && entity.load.furrow)) {
            // SeedBed::project converts the first .60 s into .40 s of Dig.
            if (entity.load.furrow)
                hold = wild::acting::SeedBed::alignment(clip->name == "Dig" ? 1.5f*t : t);
            else
                hold = ease(std::min(t, left) / .15f);
        }
        out.stanceLift = .025f * hold;
    }
    out.skeletonOnly = rows.skeletonOnly;
    if (poses.handMesh < asset.meshes.size()) {
        out.hand = &asset.meshes[poses.handMesh];
        out.packedHoe = poses.hoeReady;
        if (poses.hoeReady && (planting || (!live && clip->name == "Dig" && (!rows.skeletonOnly || gripHoe))))
            out.shift = 5;
        else if (rows.canGrip || reachCan || (!live && !rows.skeletonOnly && clip->name == "Water"))
            out.shift = 10;
    }
    return true;
}
// The sample borrows both inputs. Live palettes use the same material and bind transform.
inline bool uniforms(const ActorPackage &asset, const WorldActor &entity, const Sample &s,
                     const ActorMesh &mesh, Pose &out, Material &outMaterial, int lashSkin = -1,
                     int lashLids = -1, bool srgb = false, bool portrait = false, Uint32 liveOffset = 0) {
    const bool groundCrate = entity.clip == "ground-crate";
    if (groundCrate && (mesh.rigged || mesh.attachment.rfind("Prop_FruitCrate", 0) != 0)) return false;
    const bool live = entity.motionId || !entity.bones.empty();
    if (s.asset != &asset || s.actor != &entity || !s.clip || mesh.material >= asset.materials.size())
        return false;
    const auto &clip = *s.clip;
    Uint32 attachment = 0;
    if (!mesh.rigged) {
        if ((live && !entity.water.inlinePose) || s.skeletonOnly)
            return false;
        auto found = std::find(clip.attachments.begin(), clip.attachments.end(), mesh.attachment);
        if (found == clip.attachments.end())
            return false;
        attachment = Uint32(clip.bones.size() + std::size_t(found - clip.attachments.begin()));
    }
    Pose pose{};
    std::copy(mesh.bind.begin(), mesh.bind.end(), pose.bind);
    pose.placement[0] = entity.x;
    pose.placement[1] = entity.y + entity.water.sink + (s.person ? (portrait ? .025f : s.stanceLift) : 0.f);
    pose.placement[2] = entity.z;
    pose.placement[3] = entity.scale;
    if (groundCrate) {
        const auto &foot = asset.crateFoot;
        const float c = std::cos(entity.yaw), sn = std::sin(entity.yaw);
        pose.placement[0] -= entity.scale * (foot[0]*c + foot[2]*sn);
        pose.placement[1] -= entity.scale * foot[1];
        pose.placement[2] -= entity.scale * (foot[2]*c - foot[0]*sn);
    }
    const float attention = std::clamp(std::abs(entity.glance) * 3.f + std::abs(entity.lift) * 5.f, 0.f, 1.f),
                turn = entity.glance + (1 - attention) * entity.restTurn,
                tilt = entity.lift + (1 - attention) * entity.restTilt;
    pose.timing[3] = portrait ? 1.f : 0.f;
    if (!live && !portrait && s.person && entity.clip == "idle" && mesh.rigged && (turn || tilt) &&
        asset.neckPivot[3]) {
        std::copy(asset.neckPivot.begin(), asset.neckPivot.end(), pose.neckPivot);
        pose.lookJoints[0] = asset.lookJoints[0];
        for (size_t j = 1; j < 4; ++j) {
            const Uint32 id = asset.lookJoints[j];
            if (id < 32)
                pose.lookJoints[1] |= 1u << id;
        }
        std::memcpy(&pose.offsets2[2], &turn, sizeof(float));
        std::memcpy(&pose.offsets2[3], &tilt, sizeof(float));
        pose.upperBody = asset.upperBody;
        pose.lowerSpine = asset.lowerSpine;
        pose.torsoTurn = entity.torsoTurn + (1 - attention) * entity.restTurn * .24f;
        pose.torsoTilt = entity.torsoTilt + (1 - attention) * entity.restTilt * .32f;
    }
    if (int(mesh.material) == lashSkin || int(mesh.material) == lashLids) {
        const float blink = live || portrait ? 0.f : std::clamp(entity.blink, 0.f, 1.f);
        pose.pad = (1.f + blink) * (int(mesh.material) == lashLids ? -1.f : 1.f);
    }
    pose.timing[0] = entity.yaw;
    pose.timing[1] = s.fraction;
    pose.timing[2] = s.layer;
    pose.offsets[0] = s.lowerA;
    pose.offsets[1] = s.lowerB;
    // Only the modified body mesh carries three five-bit indices per lane.
    pose.lookJoints[3] = s.packedHoe && &mesh == s.hand ? 31u : 1023u;
    pose.offsets[2] = !mesh.rigged ? 1u : (&mesh == s.hand ? s.shift : 0u);
    // Keep the attachment matrix index independent of facial byte offsets.
    // Both branches of actorVS may be evaluated on a mobile GPU.
    pose.offsets[3] = attachment;
    pose.lookJoints[2] = 0;
    const float spanY = asset.eyeY - asset.mouthY;
    if (s.person && mesh.rigged && entity.faceTraits && asset.mouthY > 0 && spanY > .09f && spanY < .3f) {
        pose.faceTraits = entity.faceTraits;
        for (Uint32 joint : asset.lookJoints)
            if (joint < 32)
                pose.faceJoints |= 1u << joint;
        pose.mouthY = asset.mouthY;
        pose.invFaceHeight = 1.f / spanY;
        if (!live && !mesh.blinkOffset) {
            std::copy(asset.eyeCentre.begin(), asset.eyeCentre.end(), pose.eye);
            pose.gaze[0] = entity.gazeX * (1 - entity.blink);
            pose.gaze[1] = entity.gazeY * (1 - entity.blink);
            pose.smile = entity.smile;
            if (mesh.mouthOffset && entity.mouth > 0) {
                pose.lookJoints[2] = mesh.mouthOffset;
                pose.mouth = std::min(entity.mouth, .6f);
            }
        }
    }
    if (!live && !portrait && s.person && mesh.rigged && mesh.blinkOffset && entity.blink > 0) {
        pose.lookJoints[2] = mesh.blinkOffset;
        pose.timing[3] = -std::min(1.f, entity.blink);
    }
    pose.offsets2[0] = s.upperA;
    pose.offsets2[1] = s.upperB;
    const auto &mat = asset.materials[mesh.material];
    Material material{};
    std::copy(mat.color.begin(), mat.color.end(), material.color);
    material.surface[0] = mat.doubleSided ? 1.f : 0.f;
    material.surface[1] = mat.normalScale;
    material.surface[2] = float(mat.alpha);
    material.surface[3] = mat.cutoff;
    material.pbr[0] = mat.metallic;
    material.pbr[1] = mat.roughness;
    material.pbr[2] = srgb ? 0.f : 1.f;
    material.pbr[3] = (s.person ? 1.f : 0.f) + (mesh.rigged ? .25f*entity.water.wet : 0.f);
    if (live) {
        pose.timing[1] = pose.timing[2] = 0;
        pose.offsets[0] = pose.offsets[1] = pose.offsets2[0] = pose.offsets2[1] = liveOffset;
    }
    if (entity.model == "guardian") {
        material.pbr[0] = entity.time;
        material.pbr[1] = entity.y;
        material.pbr[3] = portrait                         ? 6.f
                          : entity.clip == "Spell_Awakening" ? 8.f
                          : entity.clip == "Tutorial_Idle" ? 7.f
                          : entity.clip == "Spell_Attack"  ? 2.f
                          : entity.clip == "Spell_Shield"  ? 3.f
                          : entity.clip == "Spell_Grow"    ? 4.f
                                                           : 5.f;
    }
    out = pose;
    outMaterial = material;
    return true;
}
} // namespace wild::actors
