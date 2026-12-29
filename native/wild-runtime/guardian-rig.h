#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

// The exported skeleton has two unbranched chains, Arm -> Forearm -> Hand.
// Work in model space on the sampled skin palette. Rotating a joint around its
// pivot also rotates each descendant, exactly once, in parent-first order.
struct GuardianRig {
    using Vec = std::array<float, 3>;
    struct Joint {
        size_t index;
        Vec origin, axis;
    };
    std::array<Joint, 6> joints{};
    std::vector<float> frames;
    static Vec sub(Vec a, Vec b) { return {a[0] - b[0], a[1] - b[1], a[2] - b[2]}; }
    static float dot(Vec a, Vec b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    static Vec cross(Vec a, Vec b) {
        return {a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]};
    }
    static Vec unit(Vec v) {
        float len = std::sqrt(dot(v, v));
        if (len < 1e-7f)
            return {};
        for (float &x : v)
            x /= len;
        return v;
    }
    static Vec transform(const float *m, Vec p, float w) {
        Vec out{};
        for (int i = 0; i < 3; ++i)
            out[i] = m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12] * w;
        return out;
    }
    void point(float *skin, Vec target, float weight, bool handoff = false) const {
        if (weight <= 0) return;
        auto mat = [&](size_t k) { return skin + 16 * joints[k].index; };
        auto delta = [&](size_t k) { return sub(target, transform(mat(k), joints[k].origin, 1)); };
        auto left = delta(0), right = delta(3);
        const auto span = sub(left,right);
        const float band = 1.5f * dot(span,span);
        float gap = dot(left,left) - dot(right,right);
        // The flight ends with the target on the positive local X side.
        // Favour that shoulder while the target is still behind the guide.
        // The selected hand continues to solve against the exact target.
        if (handoff && weight < 1.f && target[2] < 0.f)
            gap += band * (1.f-weight) * (-3.2f * target[2]);
        const size_t first = gap < 0 ? 0 : 3;
        // The guide passes in front of distant markers. During the reach
        // bring the wrist forward early, after choosing the side from the
        // real marker. Leave the final pointing solve and eye target intact.
        if (handoff && weight > .12f && weight < 1.f && target[2] < 0.f) {
            const float u = std::min({(weight-.12f)/.60f, 1.f, (1.f-weight)/.01f});
            target[2] *= 1.f - .48f*u*u*(3.f-2.f*u);
        }
        // Let the eyes lead while the marker crosses the shoulders during
        // a pan. Keep both hands near rest until the lead side settles.
        // Do this after choosing the side so the solver still aims at the
        // same point, and preserve the original fully extended pose.
        if (handoff && weight < 1.f) {
            const float u = std::clamp((weight-.33f)/.67f,0.f,1.f);
            weight *= .08f + .92f*u*u*(3.f-2.f*u);
        }
        reach(skin,target,first,weight);
        if (!handoff) return;
        // Distance to the bisector in shoulder spans. Keep the primary
        // solve intact and bring in the other hand only near the crossing.
        if (std::abs(gap) >= band || band < 1e-8f) return;
        const float x = 1.f - std::abs(gap)/band;
        reach(skin,target,3-first,weight*x*x*(3.f-2.f*x));
    }
  private:
    void reach(float *skin, Vec target, size_t first, float weight) const {
        auto mat = [&](size_t k) { return skin + 16 * joints[k].index; };
        // Same joint limits and shortest rotations as guardian-pointing.js.
        constexpr float limits[] = {.95f, 1.05f, 1.25f};
        for (size_t k = first; k < first + 3; ++k) {
            const auto pivot = transform(mat(k), joints[k].origin, 1);
            const auto up = unit(transform(mat(k), joints[k].axis, 0)), aim = unit(sub(target, pivot));
            if (dot(up, up) < .5f || dot(aim, aim) < .5f)
                continue;
            const auto cosine = std::clamp(dot(up, aim), -1.f, 1.f);
            auto axis = unit(cross(up, aim));
            if (dot(axis, axis) < .5f) {
                if (cosine > 0)
                    continue;
                axis = unit(cross(up, std::abs(up[0]) < .9f ? Vec{1, 0, 0} : Vec{0, 0, 1}));
            }
            const float angle = std::min(limits[k - first], std::acos(cosine)) * weight;
            const float c = std::cos(angle), s = std::sin(angle);
            for (size_t j = k; j < first + 3; ++j)
                for (int col = 0; col < 4; ++col) {
                    float *p = mat(j) + 4 * col;
                    Vec v{p[0], p[1], p[2]};
                    if (col == 3)
                        v = sub(v, pivot);
                    const auto n = cross(axis, v);
                    const float along = dot(axis, v) * (1 - c);
                    for (int i = 0; i < 3; ++i)
                        p[i] = v[i] * c + n[i] * s + axis[i] * along + (col == 3 ? pivot[i] : 0);
                }
        }
    }
  public:
    void sample(std::vector<float> &out, size_t count, float phase, Vec target, float weight,
                bool handoff = false) const {
        const size_t stride = count * 16;
        size_t a = size_t(phase), b = (a + 1) % (frames.size() / stride);
        const float u = phase - float(a);
        out.resize(stride);
        for (size_t i = 0; i < stride; ++i) {
            const float v = frames[a * stride + i];
            out[i] = v + u * (frames[b * stride + i] - v);
        }
        point(out.data(), target, std::clamp(weight, 0.f, 1.f), handoff);
    }
};
