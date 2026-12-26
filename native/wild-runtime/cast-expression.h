#pragma once
#include "acting-beat.h"

namespace wild::acting {
// A cast shares the guide mesh but not the tutorial's speech or face sample.
// Times use the confirmed appearance of this individual cast in the scene.
struct CastExpression {
    float focus=0, joy=0, surprise=0;
    explicit operator bool() const noexcept {return focus>0 || joy>0 || surprise>0;}
    float weight(std::string_view target) const noexcept {
        return target=="focus" ? focus : target=="joy" ? joy : target=="surprise" ? surprise : 0.f;
    }
};
inline CastExpression castExpression(std::string_view clip,float t) noexcept {
    if (!(t>0 && t<2.2f)) return {};
    if (clip=="Spell_Attack")
        return {.47f*beat(t,.04f,.20f,.52f,1.18f),0,0};
    if (clip=="Spell_Shield")
        return {.36f*beat(t,.16f,.45f,.85f,1.43f),.16f*beat(t,.88f,1.21f,1.35f,1.71f),0};
    if (clip=="Spell_Grow")
        return {.19f*beat(t,.15f,.42f,.52f,.87f),.44f*beat(t,.52f,.91f,1.23f,1.77f),0};
    if (clip=="Spell_Multiply")
        return {0,.32f*beat(t,.72f,1.08f,1.33f,1.82f),.39f*beat(t,.32f,.57f,.68f,1.02f)};
    return {};
}
}
