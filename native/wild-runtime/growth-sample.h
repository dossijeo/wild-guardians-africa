#pragma once
#include <algorithm>
#include <array>

struct MaizeGrowthSample {
    int stage = 0, bridge = -1;
    float sy = 1, sr = 1, open = 1, t = 0, e = 0;
};
inline float maizeSmooth(float x) {
    x = std::clamp(x, 0.f, 1.f);
    return x * x * (3 - 2 * x);
}
// Keep the authored marks and transition centers. Stretch each bridge for the short garden clock.
// Two simulated seconds out of 270 would only occupy one frame at 30 Hz.
inline MaizeGrowthSample sampleMaize(float value, const std::array<float, 5> &heights,
                                     const std::array<float, 5> &radii) {
    static constexpr float marks[] = {.065f, .27f, .53f, .78f, 1.f};
    MaizeGrowthSample out;
    value = std::clamp(value, 0.f, 1.f);
    if (value < marks[0]) {
        float t = maizeSmooth(value / marks[0]);
        out.sy = .045f + .955f * t;
        out.sr = .30f + .70f * t;
        out.open = .45f + .55f * t;
        return out;
    }
    if (value >= 1) {
        out.stage = 4;
        return out;
    }
    int a = 0;
    while (a < 3 && value >= marks[a + 1])
        ++a;
    float local = std::clamp((value - marks[a]) / (marks[a + 1] - marks[a]), 0.f, 1.f),
          e = maizeSmooth(local);
    float height = heights[a] + (heights[a + 1] - heights[a]) * e;
    float radius = radii[a] + (radii[a + 1] - radii[a]) * e;
    constexpr float width = .30f;
    float start = .81f - width * .5f, end = .81f + width * .5f;
    out.e = e;
    if (local > start && local < end) {
        out.bridge = a;
        out.t = std::clamp((local - start) / (end - start), 0.f, 1.f);
        return out;
    }
    bool incoming = local >= end;
    out.stage = a + (incoming ? 1 : 0);
    out.sy = (height - .1f) / std::max(.12f, heights[out.stage] - .1f);
    out.sr = std::clamp(radius / std::max(.08f, radii[out.stage]), .25f, 2.8f);
    out.open = incoming ? .70f + .30f * e : 1.f;
    return out;
}
