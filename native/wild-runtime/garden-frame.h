#pragma once
#include <vector>

// World units. Growth and transition are normalized. The garden owns no campaign entities.
struct GardenPlant {
    float x = 0, z = 0, rotation = 0, growth = 0;
};
struct GardenFrame {
    // All centres are inside radius 7.38 and at least .55 apart. Disjoint discs
    // of radius .275 fit within 7.655, so even the area bound is below 784.
    static constexpr int capacity = 784;
    std::vector<GardenPlant> plants;
    float elapsed = 0, angle = 0, night = 0, transition = 0;
    int biome = 0;
    bool reduced = false;
};
