#pragma once
#include "worker-hoe.h"
#include "worker-load.h"
namespace wild::acting {
struct SeedBed {
    static constexpr unsigned steps = 12, row = CratePoses::skeleton;
    static constexpr float release = .60f, end = 1.f;
    static_assert((CratePoses::reachSteps + 1 + CratePoses::releaseSteps + 4 + CratePoses::canSteps +
                   CratePoses::returnRows + steps + 1) * row +
                      (CratePoses::riseSteps + 1) * CratePoses::loaded <=
                  CratePoses::capacity);
    unsigned start = 0;
    grip::V edge{};
    float radius = 0, angle = 0;
    // Axis of the shortest rotation. A linear matrix blend can collapse
    // the forearm when the hand turns over to drop the seed.
    static bool rotateJoint(float *out, const float *a, const float *b, grip::V bind, float t) {
        using namespace grip;
        V n{};
        float trace = 0;
        for (int k : {0, 4, 8}) {
            n = n + cross(col(a + k), col(b + k));
            trace += dot(col(a + k), col(b + k));
        }
        float length = std::sqrt(dot(n, n));
        if (length < .0001f)
            return CratePoses::join(out, a, b, bind, t);
        auto p = point(a, bind);
        std::memcpy(out, a, 64);
        twist(out, p, n, t * std::atan2(length, trace - 1));
        transform(out, p, p * (1 - t) + point(b, bind) * t, [](V x) { return x; });
        return true;
    }

    // Build in the hoe layout, starting at the closed grip. The incoming
    // path reads the same construction backwards, from rest to the handle.
    static bool handPath(const grip::Fit *fit, std::string_view model, const float *from,
                         std::array<float, row * 4> &seed, float *dst, bool approach = false) {
        using namespace grip;
        // Recreate the Plant endpoint in the hoe layout. All boot lanes
        // still read the planted foot. The thumb and tip return to the palm.
        auto alias = [&](unsigned slot, unsigned bone) {
            std::memcpy(seed.data() + slot * 16, seed.data() + bone * 16, 64);
        };
        alias(21, 11);
        alias(22, 12);
        alias(26, 16);
        alias(27, 17);
        if (model == "olderMale") {
            alias(2, 18);
            alias(4, 23);
        }
        for (unsigned k = 0; k <= steps; k++) {
            auto out = dst + k * row * 4;
            if (k == 0 || k == steps) {
                std::memcpy(out, k ? seed.data() : from, sizeof seed);
                continue;
            }
            float t = CratePoses::ease(float(k) / steps);
            for (unsigned j = 0; j < row * 4; j++)
                out[j] = from[j] + (seed[j] - from[j]) * t;
            for (int bone : {9, 14}) {
                const auto &arm = bone == 9 ? fit->left : fit->right;
                for (int j = 0; j < 3; j++) {
                    int off = (bone + j) * 16;
                    auto pivot = j == 0 ? arm.shoulder : j == 1 ? arm.elbow : arm.wrist;
                    auto m = out + off;
                    if (!rotateJoint(m, from + off, seed.data() + off, pivot, t))
                        return false;
                    if (j) {
                        constexpr int parent = 16;
                        auto a = point(from + off, pivot) - point(from + off - parent, pivot);
                        auto b = point(seed.data() + off, pivot) - point(seed.data() + off - parent, pivot);
                        auto seam = point(m - parent, pivot) + a * (1 - t) + b * t;
                        transform(m, point(m, pivot), seam, [](V x) { return x; });
                    }
                }
                // Carry the entire arm around the clothing, pivoting at the shoulder.
                const bool left = bone == 9;
                const float u = float(k) / steps;
                const float arc = 4.f * u * (1.f - u);
                const auto shoulder = point(out + bone * 16, arm.shoulder);
                const auto path = point(out + (bone+2) * 16, arm.wrist) - shoulder;
                const bool olderWoman = model == "olderFemale";
                const bool youngerWoman = model == "youngFemale";
                float width = model == "youngMale" ? 0.f : -.075f;
                if (left) {
                    width = .115f;
                    if (olderWoman && approach) width = .22f;
                    if (youngerWoman) width = approach ? .19f : .17f;
                }
                if (width != 0) {
                    const auto goal = path + V{width, 0, left ? .085f : .04f} * arc;
                    for (int j = 0; j < 3; ++j)
                        if (!swing(out + (bone+j)*16, shoulder, shoulder, path, goal)) return false;
                }
                if (!workElbow(out + bone * 16, arm, bone == 14))
                    return false;
                // Open each hinge in its moving parent frame. Interpolating
                // the fingertip around the wrist stretches the second joint.
                const int extra = bone == 9 ? 21 : 26;
                auto palm = out + (bone + 2) * 16;
                auto old = from + (bone + 2) * 16;
                auto thumb = out + extra * 16;
                const float grip = 1 - t;
                const float tipGrip = 1 - CratePoses::ease(float(k) / 8);
                auto open = [](float *dst, const float *parent, const float *base,
                               const float *closed, float fraction) {
                    float bent[16];
                    std::memcpy(bent, closed, sizeof bent);
                    transform(bent, col(base + 12), col(parent + 12),
                              [&](V v) { return axis(parent, watering::local(base, v)); });
                    return CratePoses::openFingers(dst, parent, bent, fraction);
                };
                if (!open(palm + 16, palm, old, old + 16, grip) ||
                    !open(thumb + 16, palm + 16, old + 16, from + (extra + 1) * 16, tipGrip))
                    return false;
                // The thumb opposes the handle by translation in palm space.
                const auto offset = col(from + extra * 16 + 12) - col(old + 12);
                const auto delta = axis(palm, watering::local(old, offset)) * grip;
                std::memcpy(thumb, palm, 64);
                thumb[12] += delta.x;
                thumb[13] += delta.y;
                thumb[14] += delta.z;
            }
        }
        return true;
    }

    bool prepare(std::string_view model, const ActorPackage &asset, const ActorUpload &source,
                 const CratePoses &poses, std::vector<float> &load, const std::vector<float> &dig) {
        using namespace grip;
        if (!poses.canReady || dig.size() != 70 * 32 * 16 || load.size() != 440 * row * 4)
            return false;
        auto fit =
            std::find_if(std::begin(fits), std::end(fits), [&](const auto &f) { return f.model == model; });
        if (fit == std::end(fits))
            return false;
        size_t p = 0;
        while (p < asset.clips.size() && asset.clips[p].name != "Plant")
            ++p;
        if (p >= asset.clips.size() || p >= source.matrices.slices.size() || asset.clips[p].frames != 115)
            return false;
        std::array<float, row * 4> seed;
        auto slice = source.matrices.slices[p];
        if (!slice.data || slice.length != 115 * row * 16)
            return false;
        std::memcpy(seed.data(), slice.data + 30 * row * 16, sizeof seed);
        const auto from = dig.data() + 12 * 32 * 16;
        auto dst = load.data() + load.size() - (steps + 1) * row * 4;
        if (!handPath(fit, model, from, seed, dst)) return false;
        // Centre of the sharpened strip of Repair_Hoe_2 at first contact.
        edge = point(dig.data() + (6 * 32 + 30) * 16, {0, -.55975f, .15555f});
        radius = std::hypot(edge.x, edge.z);
        angle = std::atan2(edge.x, edge.z);
        if (!(radius > .7f && radius < 1.2f))
            return false;
        start = poses.rest + (88 - steps - 1) * row;
        return true;
    }
    CratePoses::Sample sample(float t) const noexcept {
        float frame = std::clamp((t - release) / (end - release), 0.f, 1.f) * steps;
        unsigned a = std::min(steps - 1, unsigned(frame));
        return {start + a * row, start + (a + 1) * row, frame - a};
    }
    // A confirmed initial task faces its plant exactly. Require one
    // unambiguous stage-one crop on that bearing, never the nearest object.
    bool place(WorldActor &a, const std::vector<WorldItem> &items) const noexcept {
        if (!start || a.clip != "plant" || !a.load.field || a.recoveryExit || a.motionId || a.sampleId ||
            !a.bones.empty() || a.scale != 1.f || !(a.time >= 0 && a.time < end))
            return false;
        float s = std::sin(a.yaw), c = std::cos(a.yaw);
        const WorldItem *target = nullptr;

        for (const auto &item : items) {
            float x = item.x - a.x, z = item.z - a.z;
            if (std::abs(x) > 1.17f || std::abs(z) > 1.17f)
                continue;
            float d = x * s + z * c;
            if (d < .58f || d > 1.16f || std::abs(x * c - z * s) > .003f || std::abs(d - radius) > .32f)
                continue;
            const auto &m = item.mesh;
            if (m.size() < 8 || m.compare(0, 5, "crop:") || m.compare(m.size() - 2, 2, ":1"))
                continue;
            if (target)
                return false;
            target = &item;
        }
        if (!target)
            return false;
        // Item origin is 12 mm above the soil. The actor pass adds 25 mm.
        float y = target->y - .012f - .025f - edge.y;
        if (std::abs(y - a.y) > .075f)
            return false;
        float w =
            CratePoses::ease(a.time / .235f) * (1 - CratePoses::ease((a.time - release) / (end - release)));
        a.x += w * (target->x - s * radius - a.x);
        a.z += w * (target->z - c * radius - a.z);
        a.y += w * (y - a.y);
        a.yaw -= w * angle;
        a.load.furrow = true;
        return true;
    }
};

// Projection metadata only. The confirmed task and its clock stay untouched.
struct WorkerPoses : CratePoses {
    size_t handMesh = SIZE_MAX;
    bool hoeReady = false;
    SeedBed seed;
    // The six remaining duplicate Run rows store three arcs from the
    // normal crouch to pickup row seven. Validate all rows before use.
    void preparePickup(const ActorPackage &asset, const ActorUpload &upload,
                       const grip::Fit &fit, float *rows) {
        constexpr unsigned width = skeleton * 4;
        if (harvestIndex >= asset.clips.size() || harvestIndex >= upload.matrices.slices.size()) return;
        const auto &h = asset.clips[harvestIndex];
        const auto &src = upload.matrices.slices[harvestIndex];
        const auto wi = stepIndex[unsigned(WorldActor::Step::walk)-1];
        if (wi >= upload.matrices.slices.size()) return;
        const auto &walk = upload.matrices.slices[wi];
        if (h.times.size() != 109 || !src.data || !walk.data ||
            src.length != 109 * width * 4 || walk.length != 440 * width * 4) return;
        for (unsigned j = 0; j < 109; ++j)
            if (!(std::abs(h.times[j]-j/30.) < .00001)) return;
        std::array<float, width> from, to;
        std::memcpy(to.data(), walk.data + (353+7)*sizeof(to), sizeof(to));
        for (unsigned j = 0; j < 6; ++j) {
            std::memcpy(from.data(), src.data + (j < 2 ? 23 : j < 4 ? 42 : 67) * sizeof(from), sizeof(from));
            auto *dst = rows + j * width;
            const float w = (j%2+1)/3.f;
            for (unsigned k = 0; k < width; ++k) dst[k] = from[k] + w * (to[k]-from[k]);
            for (unsigned arm : {9u,14u}) {
                const auto off = arm * 16;
                if (!joinArm(dst+off, from.data()+off, to.data()+off, arm==9?fit.left:fit.right,w)) return;
            }
            if (fit.model == "youngFemale" && j == 2) {
                auto *arm = dst + 9 * 16;
                stride::passOutside(arm, grip::point(arm, fit.left.shoulder), .012f);
            }
        }
        harvestBase = h.baseFloat4;
        catchUp = hoeReach + (SeedBed::steps + 2) * skeleton;
    }
    // Run's last layer contains 21 identical rows. Keep frame zero intact
    // and publish the replacement only after every joint has validated.
    bool prepareReach(std::string_view model, const ActorPackage &asset, ActorUpload &upload,
                      const std::vector<float> &dig, std::vector<float> &scratch) {
        using namespace grip;
        if (!seed.start || !stepReady || !hoeReady || hoeReach || !scratch.empty() ||
            dig.size() != 70 * 32 * 16) return false;
        const auto index = stepIndex[unsigned(WorldActor::Step::run)-1];
        if (index >= asset.clips.size() || index >= upload.matrices.slices.size()) return false;
        const auto &run = asset.clips[index];
        auto &slice = upload.matrices.slices[index];
        constexpr unsigned stride = skeleton * 4;
        static_assert(SeedBed::steps + 2 + 6 <= 20);
        if (!slice.data || run.frames != 21 || run.layers != 5 || run.name != "Run" ||
            slice.length != 105 * stride * sizeof(float)) return false;
        const auto fit = std::find_if(std::begin(fits), std::end(fits),
                                      [&](const auto &f) { return f.model == model; });
        if (fit == std::end(fits)) return false;
        std::array<float, stride> standing;
        const auto last = slice.data + 84 * sizeof(standing);
        std::memcpy(standing.data(), last, sizeof(standing));
        for (int k = 1; k < 21; ++k)
            if (std::memcmp(standing.data(), last + k * sizeof(standing), sizeof(standing))) return false;
        scratch.resize(105 * stride);
        std::memcpy(scratch.data(), slice.data, slice.length);
        // The relaxed right elbow of the young man starts behind the
        // safe bend. Correct the landing row before remapping the fingers.
        if (!workElbow(standing.data()+9*16, fit->left, false) ||
            !workElbow(standing.data()+14*16, fit->right, true)) return false;
        std::memcpy(scratch.data() + (86 + SeedBed::steps) * stride, standing.data(), sizeof(standing));
        if (!SeedBed::handPath(fit, model, dig.data() + 4 * 32 * 16, standing, scratch.data() + 85 * stride, true))
            return false;
        hoeReach = run.baseFloat4 + 85 * skeleton;
        preparePickup(asset, upload, *fit, scratch.data() + (87 + SeedBed::steps) * stride);
        slice.data = reinterpret_cast<const uint8_t *>(scratch.data());
        return true;
    }
    Sample approach(const WorldActor &a, const ActorPackage &asset, const ActorClip &clip, Sample normal,
                    bool &gripHoe) const noexcept {
        using Step = WorldActor::Step;
        const auto &cue = a.step;
        if (!hoeReach || !a.load.field || (cue.from != Step::walk && cue.from != Step::run) ||
            cue.phase < 0 || cue.age < 0 || a.time < 0) return normal;
        const bool hoe = a.load.furrow && clip.name == "Dig";
        if (!hoe && clip.name != "Plant") return normal;
        const float time = a.time * (hoe ? 1.5f : 1.f);
        if (time >= .20f) return normal;
        const auto &src = asset.clips[stepIndex[unsigned(cue.from)-1]];
        const float phase = std::fmod(cue.phase, float(src.duration));
        auto i = std::min(unsigned(std::upper_bound(src.times.begin(), src.times.end(), phase) -
                                   src.times.begin()-1), src.frames-2);
        const float mix = std::clamp(float((phase-src.times[i])/(src.times[i+1]-src.times[i])),0.f,1.f);
        const unsigned key = i + unsigned(mix >= .5f);
        // The task clock holds at zero during the first publication.
        // Divide the remaining time between braking and grasping without
        // speeding up halfway through the stride when the clock resumes.
        const float rate = a.model=="youngMale" || a.model=="youngFemale" ? 1.5f : 1.f;
        const float u = cue.age / (cue.age + (.20f - time) / rate);
        const float brake = u / .55f;
        if (brake < .12f)
            return {offset(src,0,i),offset(src,0,i+1),mix + (float(mix >= .5f)-mix)*brake/.12f,false,true};
        const auto landing = hoeReach + (SeedBed::steps + 1) * skeleton;
        if (brake < 1.f) {
            constexpr float knots[]{.12f,.26f,.56f,.86f,1.f};
            const unsigned k = brake < knots[1] ? 0 : brake < knots[2] ? 1 : brake < knots[3] ? 2 : 3;
            return {offset(src,k,key),k == 3 ? landing : offset(src,k+1,key),(brake-knots[k])/(knots[k+1]-knots[k]),false,true};
        }
        const float progress = std::clamp((u-.55f)/.45f,0.f,1.f);
        if (!hoe) return {landing,offset(clip,0,6),ease(progress),false,true};
        gripHoe = true;
        const float frame = (1.f-progress)*SeedBed::steps;
        const unsigned k = std::min(SeedBed::steps-1,unsigned(frame));
        return {hoeReach+k*skeleton,hoeReach+(k+1)*skeleton,frame-k,false,true};
    }
    void project(WorldActor &actor, const std::vector<WorldItem> &items) const noexcept {
        if (seed.place(actor, items) && actor.time < SeedBed::release) {
            actor.clip = "Dig";
            actor.time *= 2.f / 3.f;
        }
    }
};
} // namespace wild::acting
