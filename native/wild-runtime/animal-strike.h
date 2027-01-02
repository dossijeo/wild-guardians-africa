#pragma once
#include <string_view>

namespace wild::strike {
// Authored seconds and local contact from attack-vfx.js, VFX Atelier V4
// lifetime from vfx-definitions.js and bind heights from animal-actions-data.js.
struct Definition {
    std::string_view species;
    const char *kind;
    double contact, duration;
    float x, y, z, height;
};
inline constexpr Definition definitions[] = {
    {"rhino",   "beast-rhino",   1.70,4.5, .84f,.98f,0,3.00000254f},
    {"lion",    "beast-lion",    1.75,4.1, .78f,1.1f,.09f,1.81000086f},
    {"buffalo", "beast-buffalo", 1.43,4.5,-.03f,.03f,0,2.27000033f},
    {"warthog", "beast-warthog", 1.27,4.1, .80f,1.03f,0,2.64000065f},
    {"hyena",   "beast-hyena",   1.25,3.9, .84f,1.1f,0,2.03000101f},
};
// Ground warnings stop at the impact point. Their rear edge is the
// attacker's position or the nearest bank along the attack axis.
inline float halfWidth(float length) { return length<2.f ? .18f+.13f*length : .44f; }

inline const Definition *find(std::string_view species) {
    for (const auto &d : definitions) if (species == d.species) return &d;
    return nullptr;
}
} // namespace wild::strike
