#pragma once
#include "profile.h"
#include <cstdint>
#include <vector>
#include <string>

struct WorldProp {
    float x = 0, y = 0, z = 0, scale = 1, yaw = 0, radius = 0;
    int slot = 0;
};
struct WorldChunk {
    int cx = 0, cz = 0;
    std::vector<float> heights, colors, water; // 49*49, 49*49*3, triangle list xyz absolute
    std::vector<unsigned char> mask;           // 35*35*4
    std::vector<WorldProp> props;
};
struct WorldItem {
    std::string mesh; // name as stored in WGL or world resources
    float x = 0, y = 0, z = 0, scale = 1, yaw = 0, radius = 0, scaleX = 1;
};
struct WorldActor {
    std::string id, model, clip;
    float x = 0, y = 0, z = 0, yaw = 0, time = 0, scale = 1, recoveryExit = 0;
    std::vector<float> bones; // column-major palette while the physics rig owns the pose
    uint64_t motionId = 0;
    uint32_t motionIndex = 0;
    uint64_t sampleId = 0; // logical animal eligible for native sampling, even before asset residency
    float glance = 0, lift = 0; // decorative head turn and chin elevation, radians
    float restTurn = 0, restTilt = 0;
    float torsoTurn = 0, torsoTilt = 0;
    float blink = 0;
    float gazeX = 0, gazeY = 0, smile = 0, mouth = 0;
    uint32_t faceTraits = 0; // Four signed variations packed as UNORM8. Zero selects the original face.
    uint32_t temperament = 0x808080; // Neutral for older producers.
    float sociability() const { return (temperament & 255) / 255.f; }
    float curiosity() const { return ((temperament >> 8) & 255) / 255.f; }
    float energy() const { return ((temperament >> 16) & 255) / 255.f; }
};
struct WorldEffect {
    std::string kind;
    float x = 0, y = 0, z = 0, radius = 1, age = 0, duration = 1, toX = 0, toY = 0, toZ = 0;
};
struct WorldFrame {
    uint32_t seed = 0;
    float villageX = 0, villageZ = 0;
    int biome = 0, culture = 0; // selector indices
    float x = 0, y = 0, z = 0;  // camera focus
    float night = 0;
    std::vector<WorldChunk> chunks;
    struct WaterBed {
        int size = 0;
        float low = 0, span = 0;
        std::vector<uint8_t> pixels;
    } bed;
    // Listener samples from the same resident terrain, at four-metre spacing.
    struct ShoreGrid {
        int side = 0;
        float left = 0, top = 0;
        std::vector<float> distances;
        float at(float x, float z) const {
            const float i = (x - left) / 4.f, j = (z - top) / 4.f;
            if (!(i >= 0 && j >= 0 && i < side && j < side)) return -1;
            return distances[size_t(j) * side + size_t(i)];
        }
    } shore;
    std::vector<WorldItem> items;
    float heightAt(float px, float pz) const;
};
struct WorldCamera {
    float x = 0, y = 0, z = 0; // absolute target
    float yaw = 0, pitch = .68f,
          distance = 22; // radians above horizontal, eye offset (sin yaw, cos yaw) in XZ
};
WorldFrame generateWorld(const Campaign &game);
void populateWorld(WorldFrame &, const Campaign &);
