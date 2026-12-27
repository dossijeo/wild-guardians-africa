#pragma once
#include "actor-assets.h"
#include "guardian-voice-pose.h"
#include "guide-flight.h"
#include "tutorial-guardian-gestures.h"

namespace wild {
// Both backends sample the spoken gesture before imposing the target.
// An empty palette lets the portrait use the ordinary GPU idle loop.
inline bool guidePalette(std::vector<float> &bones, const ActorClip &clip, const GuardianRig *pointing,
                         GuardianVoicePose *voice, const GuardianGestureSample *cue,
                         float seconds, const GuideFlight *flight) {
    bones.clear();
    const float clock = flight ? flight->time : seconds;
    if ((flight && (!std::isfinite(flight->weight) || !std::isfinite(flight->tilt))) || !std::isfinite(clock) || clock < 0 || !clip.frames || clip.bones.empty())
        return false;
    const bool spoken = voice && cue && cue->gestureWeight > 0;
    if (spoken) {
        voice->sample(bones, clock, cue->clip, cue->gestureTime, cue->gestureWeight,
                      false, true, cue->explanation, cue->phrase, flight ? flight->weight : 0.f);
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
