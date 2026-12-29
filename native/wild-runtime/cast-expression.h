#pragma once
#include "acting-beat.h"

namespace wild::acting {
// A cast shares the guide mesh but not the tutorial's speech or face sample.
// Times use the confirmed appearance of this individual cast in the scene.
struct CastExpression {
    float focus=0, joy=0, surprise=0, blink=0;
    explicit operator bool() const noexcept {return focus>0 || joy>0 || surprise>0;}
    float weight(std::string_view target) const noexcept {
        if (blink>0 && target.substr(0,6)=="blink_") return blink;
        return target=="focus" ? focus : target=="joy" ? joy : target=="surprise" ? surprise : 0.f;
    }
};
inline CastExpression castExpression(std::string_view clip,float t) noexcept {
    if (clip=="Spell_Awakening" && t>0 && t<2.8f) {
        const float k=beat(t,.2f,.65f,2.05f,2.5f);
        return {.25f*k,0,0,k};
    }
    if (!(t>0 && t<2.2f)) return {};
    if (clip=="Spell_Attack")
        // Narrow focus just before the confirmed 240 ms hit, then release.
        return {.425f*beat(t,.04f,.16f,.31f,1.18f)+.065f*beat(t,.105f,.205f,.23f,.31f),0,0};
    if (clip=="Spell_Shield")
        return {.38f*beat(t,.16f,.43f,.94f,1.37f),.19f*beat(t,.99f,1.28f,1.39f,1.71f),0};
    if (clip=="Spell_Grow")
        return {.23f*beat(t,.15f,.39f,.48f,.81f),.45f*beat(t,.52f,.95f,1.22f,1.77f),0};
    if (clip=="Spell_Multiply")
        return {0,.37f*beat(t,.72f,1.04f,1.29f,1.82f),.415f*beat(t,.32f,.54f,.64f,.96f)};
    return {};
}
}
