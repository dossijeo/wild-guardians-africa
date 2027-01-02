#pragma once
#include "profile.h"
#include "world-placement.h"
#include "world-camera-obstacles.h"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstddef>
#include <vector>
#include <string>
#include <memory>

namespace wild::roots { struct Plan; }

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
    enum class Stance : uint8_t { none, enter, pause, leave };
    Stance stance = Stance::none; // Render cue from a confirmed, non-physical animal row.
    bool castActing = false; // Confirmed summoned Guardian, independent of the speaking guide.
    bool halfExit = false; // The blended yaw is part of an exact half turn on exit.
    float ritualX = 0, ritualY = 0, ritualZ = 0; // Command-time bend of the leaf path, in metres.
    // Presentation only. Never feed into work clocks, movement or ownership.
    struct LoadCue {
        bool pickup = false, carry = false, field = false, furrow = false;
        float planted = 0, rise = 1;
        float release = 0, lastPhase = 0;
    } load{};
    // Keep visual phase selection independent of the authoritative clocks.
    enum class Step : uint8_t { none, rest, walk, run, watch, box, harvest, water };
    struct StepCue {
        Step from = Step::none;
        float phase = 0, target = 0, age = 0, planted = 0;
        // A short stop may still be braking when the next stride arrives.
        Step halt = Step::none;
        float haltAge = 0, haltTarget = 0;
        // A second reversal can interrupt an already interrupted stride.
        // Keep only the previous destination and its clocks, never a pose stack.
        struct Redirect {
            Step to = Step::none;
            float age = 0, target = 0, time = 0;
        } redirect{};
        bool otherFoot = false; // Presentation phase only, carried through one run.
        bool pickupDash = false; // Direct escape while lifting, never a delayed gate restart.
        std::int8_t farewell = 0; // side of the outgoing look, not an active conversation
        bool lowered = false;
    } step{};
    struct Water {
        float level=0, depth=0, wet=0, phase=0, sink=0;
        bool inlinePose=false, physical=false;
    } water{};
    float sociability() const { return (temperament & 255) / 255.f; }
    float curiosity() const { return ((temperament >> 8) & 255) / 255.f; }
    float energy() const { return ((temperament >> 16) & 255) / 255.f; }
    void expressMood(float joy, float fatigue, float concern, float relief, bool raid, double clock = -1) {
        if (raid) joy = relief = 0;
        fatigue *= 1.f-.4f*energy();
        const float phase = (faceTraits&255)*.025f;
        // Published time keeps the breath continuous through task changes.
        float breath = 0;
        if (fatigue>0 || relief>0)
            breath = clock>=0 ? float(.5+.5*std::sin(clock*(2.85+.82*energy())+phase))
                              : .5f+.5f*std::sin(time*3.4f+phase);
        const float positive = std::max(joy,relief*.8f)*(1-concern);
        const float expression = positive*(.63f+.32f*sociability())-.88f*concern;
        smile = std::clamp(smile*(1-positive)+expression-.21f*fatigue,-1.f,1.f);
        mouth = std::max(mouth,.18f*joy+.27f*concern+.26f*fatigue*breath+.22f*relief*breath);
        if (clip == "idle" && !raid) {
            restTilt += .07f*joy-.12f*fatigue-.07f*concern+.085f*relief;
            torsoTilt -= .04f*fatigue;
            blink = std::max(blink,.25f*fatigue+.14f*relief);
        }
    }
    // Render only. Animals sample their loop in seconds. Walking/running
    // workers sample a normalized exit layer. Never change time or recoveryExit.
    float gaitSample = -1;
};
struct WorldEffect {
    static constexpr std::size_t limit = 128;
    static constexpr std::size_t fitting(std::size_t count, std::size_t used = 0) {
        return used >= limit ? 0 : std::min(count, limit - used);
    }
    std::string kind;
    float x = 0, y = 0, z = 0, radius = 1, age = 0, duration = 1, toX = 0, toY = 0, toZ = 0;
    bool reducedMotion = false;
    float strikeYaw = 0;
    bool blocked = false;
    unsigned blessingSeed = 0;
    float blessingHeight = 0, blessingWeight = 1;
    std::shared_ptr<const wild::roots::Plan> roots{};
    float chargeLength = 1.2f; // metres of dry approach in front of the attacker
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
    unsigned raidModels = 0;
    uint64_t landscapeRevision = 0;
    wild::CameraObstacles cameraObstacles;
    float heightAt(float px, float pz) const;
};
struct WorldCamera {
    float x = 0, y = 0, z = 0; // absolute target
    float yaw = 0, pitch = .68f,
          distance = 22; // radians above horizontal, eye offset (sin yaw, cos yaw) in XZ
};
// Copy the selected spatial buffers while owning the terrain lock.
WorldChunk readTerrainChunk(int cx, int cz);
WorldChunk sampleTerrainChunk(int cx, int cz);
namespace wild::terrain { struct Expansion; }
WorldFrame captureExpansion(const wild::terrain::Expansion &change);
WorldFrame generateWorld(const Campaign &game);
void populateWorld(WorldFrame &, const Campaign &);
