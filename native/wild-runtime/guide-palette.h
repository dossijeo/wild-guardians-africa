#pragma once
#include "actor-assets.h"
#include "guardian-voice-pose.h"
#include "guide-flight.h"
#include "guardian-cast.h"
#include "tutorial-guardian-gestures.h"

namespace wild {
// Follow the hand briefly, then return to the viewer. Keep the arm
// solution and the reduced-motion pose independent of the head lift.
inline float guideLook(float *pose, const ActorClip &clip, GuardianRig::Vec aim, float weight,
                       float viewerLift = 0.f) {
    if (!(weight > 0 && (weight < 1 || viewerLift > 0))) return 0.f;
    constexpr const char *chain[] = {"Head", "EyeL", "EyeR", "Feather00", "Feather00Tip",
                                     "Feather01", "Feather01Tip", "Feather02", "Feather02Tip",
                                     "Feather03", "Feather03Tip"};
    if (clip.bones.size() != 37) return 0.f;
    for (int j = 2; j <= 12; ++j)
        if (clip.bones[j] != chain[j-2]) return 0.f;
    using R = GuardianRig;
    using acting::casting::Rotation;
    auto joint = [pose](int j) { return pose + j * 16; };
    const auto neck = R::transform(joint(2), {0,.13f,0}, 1);
    float glance=0.f;
    if (weight<1.f) {
        const auto delta = R::sub(aim, R::transform(joint(2), {0,.28f,.055f}, 1));
        const float inv = 1.f / std::sqrt(std::max(.0625f, R::dot(delta,delta)));
        const R::Vec axis{-delta[1]*inv, delta[0]*inv, 0};
        const float side = std::sqrt(R::dot(axis,axis));
        const float eyes = .083f * side * acting::beat(weight,0,.24f,.46f,.90f);
        const float head = .185f * side * acting::beat(weight,.045f,.43f,.60f,1);
        if (eyes > 0) {
            Rotation(R::transform(joint(3), {-.067f,.27f,.055f}, 1), axis, eyes).apply(joint(3));
            Rotation(R::transform(joint(4), {.052f,.286f,.055f}, 1), axis, eyes).apply(joint(4));
        }
        const Rotation turn(neck, axis, head);
        for (int j = 2; j <= 12; ++j)
            turn.apply(joint(j));
        glance=head+eyes;
    }
    if (viewerLift>0) {
        const Rotation lift(neck, {1,0,0}, -viewerLift);
        for (int j = 2; j <= 12; ++j)
            lift.apply(joint(j));
    }
    return glance;
}
// Both backends sample the spoken gesture before imposing the target.
// An empty palette lets the portrait use the ordinary GPU idle loop.
inline bool guidePalette(std::vector<float> &bones, const ActorClip &clip, const GuardianRig *pointing,
                         GuardianVoicePose *voice, const GuardianGestureSample *cue,
                         float seconds, const GuideFlight *flight, float *glance = nullptr) {
    if (glance) *glance = 0.f;
    bones.clear();
    const float clock = flight ? flight->time : seconds;
    if ((flight && (!std::isfinite(flight->weight) || !std::isfinite(flight->tilt) ||
                    !std::isfinite(flight->viewerLift))) || !std::isfinite(clock) || clock < 0 || !clip.frames || clip.bones.empty())
        return false;
    const bool spoken = voice && cue && cue->gestureWeight > 0;
    if (spoken) {
        voice->sample(bones, clock, cue->clip, cue->gestureTime, cue->gestureWeight,
                      false, true, cue->explanation, cue->phrase, flight ? flight->weight : 0.f,
                      cue->accentDelay);
        if (bones.size() != clip.bones.size() * 16)
            return false;
    }
    if (!flight)
        return true;
    if (!pointing || !(flight->scale > 0) || !std::isfinite(flight->scale))
        return false;
    const auto aim = guideAim<GuardianRig::Vec>(*flight);
    for (const float v : aim)
        if (!std::isfinite(v))
            return false;
    const float weight = std::clamp(flight->weight, 0.f, 1.f);
    if (spoken) {
        pointing->point(bones.data(), aim, weight, true);
    } else {
        const double phase = std::fmod(clock * clip.rate, double(clip.frames));
        if (!std::isfinite(phase) || phase < 0 ||
            pointing->frames.size() != clip.frames * clip.bones.size() * 16)
            return false;
        // A phase just below the seam can round up to the frame count.
        pointing->sample(bones, clip.bones.size(), float(phase) < clip.frames ? float(phase) : 0.f,
                         aim, weight, true);
    }
    const float angle = guideLook(bones.data(), clip, aim, weight, flight->viewerLift);
    if (glance) *glance = angle;
    // Face the viewer on takeoff, then stand upright before pointing.
    // Rotate the root of the existing column-major palette, including translation.
    if (flight->tilt != 0 && weight == 0) {
        const float c = std::cos(flight->tilt), s = std::sin(flight->tilt);
        for (size_t i = 0; i < bones.size(); i += 4) {
            const float y = bones[i + 1], z = bones[i + 2];
            bones[i + 1] = c*y + s*z;
            bones[i + 2] = c*z - s*y;
        }
    }
    return true;
}
} // namespace wild
