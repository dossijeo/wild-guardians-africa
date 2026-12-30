#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <string_view>

namespace wild::acting {
// A gate may open partway through the 180 ms crate lift. Reserve at
// most the remaining lift time before transferring weight to the stride.
inline float liftBeforeStride(float start) noexcept {
    return std::clamp(.18f*(1.f-start),0.f,.052f);
}

// A finite beat with independently timed attack, hold and return. Zero slope
// at each join lets animation freeze and resume on any published frame.
inline float beat(float t, float start, float peak, float release, float end) noexcept {
    if (!(t > start && t < end)) return 0;
    const float s=std::min({(t-start)/(peak-start),1.f,(end-t)/(end-release)});
    return s*s*(3-2*s);
}

// First settle the final moving crate sample onto its nearest key.
// Both the standing release and an immediate restart use this clock.
constexpr float crateLead = .012f / .35f;
inline float crateSettle(float release) noexcept {
    const float r = std::clamp((release - crateLead) / (.34f - crateLead), 0.f, 1.f);
    return r*r*(3-2*r);
}

enum class Phrase { Original, Present, Detail, Listen, Main, Warn, Celebrate, Caution, Encourage };

struct Speech {
    float pitch=0, turn=0, roll=0, eyes=0, tips=0, innerTips=0;
};
inline Speech accent(std::string_view clip,float u,float weight,unsigned explanation=0,
                     Phrase phrasing=Phrase::Original) noexcept {
    if (!(weight>0 && u>0 && u<1)) return {};
    const float gather=weight*beat(u,.015f,.13f,.16f,.31f);
    const float emphasis=weight*beat(u,.14f,.34f,.45f,.73f);
    const float settle=weight*beat(u,.48f,.66f,.69f,.95f);
    const float follow=weight*(beat(u,.26f,.43f,.48f,.66f)-.6f*beat(u,.56f,.73f,.75f,.97f));
    // The short inner feathers brake first. The longer outside pair
    // finishes the movement after the head changes direction.
    const float inner=weight*(beat(u,.21f,.38f,.43f,.61f)-.54f*beat(u,.51f,.68f,.7f,.91f));
    const float focus=weight*beat(u,.01f,.09f,.18f,.41f);
    const float returnLook=weight*beat(u,.49f,.57f,.62f,.78f);
    if (phrasing==Phrase::Warn) {
        const float steady=weight*beat(u,.03f,.14f,.57f,.83f);
        return {.104f*emphasis-.027f*gather-.022f*settle,0,-.018f*emphasis,
                .016f*steady,-.135f*follow,-.097f*inner};
    }
    if (phrasing==Phrase::Celebrate) {
        const float trail=weight*(beat(u,.29f,.48f,.54f,.73f)-.48f*beat(u,.64f,.79f,.82f,.995f));
        return {.067f*gather-.098f*emphasis+.043f*settle,.046f*emphasis,
                .077f*emphasis-.033f*settle,-.048f*focus+.025f*returnLook,.19f*trail,.137f*inner};
    }
    if (phrasing==Phrase::Listen)
        return {-.035f*emphasis+.019f*settle,.009f*emphasis,.047f*emphasis,
                -.012f*focus,.047f*follow,.035f*inner};
    if (clip=="Warning") // Pull back before the shorter, more decisive accent.
        return {.104f*emphasis-.060f*gather-.035f*settle, 0, -.024f*emphasis,
                 .036f*focus-.023f*returnLook,-.135f*follow,-.097f*inner};
    if (clip=="Enthusiasm")
        return {.067f*gather-.098f*emphasis+.043f*settle, .046f*emphasis,
                .077f*emphasis-.033f*settle,-.048f*focus+.038f*returnLook,.19f*follow,.137f*inner};
    if (clip=="Explain" && explanation%3==1) {
        // A brief confirming nod, with less lateral sweep than the opener.
        const float nod=weight*beat(u,.19f,.32f,.36f,.59f);
        return {.080f*nod-.029f*settle,-.024f*emphasis+.012f*settle,
                -.018f*emphasis,-.031f*focus+.025f*returnLook,.123f*follow,.089f*inner};
    }
    if (clip=="Explain" && explanation%3==2)
        // Open out on the third point, keeping the original pointing side.
        return {-.035f*emphasis+.032f*settle,-.057f*emphasis+.018f*settle,
                .052f*emphasis-.020f*settle,-.044f*focus+.040f*returnLook,-.083f*follow,-.060f*inner};
    if (clip=="Explain")
        return {.043f*emphasis-.022f*settle,-.074f*emphasis+.027f*settle,
                -.059f*emphasis,-.055f*focus+.047f*returnLook,.094f*follow,.068f*inner};
    return {};
}

// Parent-space rotation about the joint itself. Preserves its translation,
// scale, authored rotation and descendant offsets.
inline void turnJoint(std::array<double,4>& q, unsigned axis, float angle) noexcept {
    if (!angle) return;
    const auto old=q;
    const unsigned j=(axis+1)%3,k=(axis+2)%3;
    const double s=std::sin(.5*angle), c=std::cos(.5*angle);
    q[axis]=c*old[axis]+s*old[3];
    q[j]=c*old[j]-s*old[k];
    q[k]=c*old[k]+s*old[j];
    q[3]=c*old[3]-s*old[axis];
}
}
