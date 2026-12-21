#pragma once
#include <vector>

// World units. Growth and transition are normalized. The garden owns no campaign entities.
struct GardenPlant {
    float x = 0, z = 0, rotation = 0, growth = 0;
};
struct GardenFrame {
    std::vector<GardenPlant> plants;
    float elapsed = 0, angle = 0, night = 0, transition = 0;
    int biome = 0;
    bool reduced = false;
};
