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
        const auto from = dig.data() + 12 * 32 * 16;
        auto dst = load.data() + load.size() - (steps + 1) * row * 4;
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
    void project(WorldActor &actor, const std::vector<WorldItem> &items) const noexcept {
        if (seed.place(actor, items) && actor.time < SeedBed::release) {
            actor.clip = "Dig";
            actor.time *= 2.f / 3.f;
        }
    }
};
} // namespace wild::acting
