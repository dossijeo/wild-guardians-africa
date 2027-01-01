#pragma once
#include <algorithm>
#include <cmath>
#include <string_view>

namespace wild::render {
// Match the CULT V4 authoring order, which differs from the seed shop.
inline constexpr std::string_view cropIds[] = {
    "maiz","algodon","girasol","platano","sorgo","mijo","yuca","batata"
};
inline constexpr double cropMarks[] = {.065,.27,.53,.78,1.};
struct CropPose {
    int stage = 1;    // mesh suffix, one-based
    bool bridge = false;
    unsigned key = 0; // zero keeps the ordinary prop path
};

inline CropPose cropPose(unsigned crop, double growth, double duration) {
    if (crop >= 8 || !(duration > 0) || !std::isfinite(growth)) return {};
    const double g = std::clamp(growth / duration, 0., 1.);
    if (g >= 1.) return {5, false, 0};
    auto key = [](unsigned mode, double u) {
        return (mode + 1u) * 1024u + unsigned(std::clamp(u, 0., 1.) * 1023. + .5);
    };
    // Even at a stopped clock the new shoot must be visible above the soil.
    // Keep the first authored milestone and the simulation schedule intact.
    if (g < cropMarks[0]) return {1, false, key(64 + crop, .5 + .5*g/cropMarks[0])};
    int i = 0;
    while (i < 3 && g >= cropMarks[i+1]) ++i;
    const double span = cropMarks[i+1] - cropMarks[i];
    const double local = (g - cropMarks[i]) / span;
    const double width = std::min(.34, 2. / (span * duration));
    const double start = .81 - .5*width, end = .81 + .5*width;
    const unsigned pair = crop*4 + i;
    if (local > start && local < end)
        return {i+1, true, key(32 + pair, (local-start)/width)};
    return {i+1 + int(local >= end), false, key(pair, local)};
}

// Keep the 32-byte instance layout. All codes are exactly representable in a
// float. Only the low seven bits change while an agricultural spell pulses.
inline unsigned cropKey(float tag) {
    return tag <= -131072.f && tag >= -9568255.f ? unsigned(-tag) >> 7 : 0u;
}
inline float cropTag(unsigned key, float pulse = 0) {
    if (!key) return pulse;
    const bool multiplied = pulse < -1.5f;
    const float intensity = std::clamp(-pulse - (multiplied ? 2.f : 0.f), 0.f, 1.f);
    const unsigned wave = unsigned(63.f * intensity + .5f);
    return -float((key << 7) | (multiplied ? 64u : 0u) | wave);
}
} // namespace wild::render
