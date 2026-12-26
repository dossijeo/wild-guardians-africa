#pragma once
#include <SDL3/SDL_stdinc.h>
namespace wild::actors {
// Keep in sync with ActorPose and ActorMaterial in shaders/world.hlsl.
struct Pose {
    float bind[16], neckPivot[4];
    Uint32 lookJoints[4];
    float placement[4], timing[4];
    Uint32 offsets[4], offsets2[4];
    Uint32 upperBody, lowerSpine;
    float torsoTurn, torsoTilt;
    Uint32 faceTraits;
    float mouthY, invFaceHeight;
    Uint32 faceJoints;
    float eye[3], mouth;
    float gaze[2], smile, pad;
};
struct Material {
    float color[4], surface[4], pbr[4];
};

static_assert(sizeof(Pose) == 224 && sizeof(Material) == 48);
} // namespace wild::actors
