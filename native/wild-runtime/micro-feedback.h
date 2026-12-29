#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <string_view>

namespace wild::hud::micro {

// Local presentation only. The original controller's learned gestures,
// ticket lifetime, hit testing and payment are not derived from this data.
struct Cue {
    int cell;
    float size;
    bool glow=false;
};
constexpr Cue cueFor(std::string_view type) {
    // Effective values after overrides in src/microevents/feedback.js.
    if (type=="seeds" || type=="beetle" || type=="feather" || type=="goldenleaves" ||
        type=="rareseed" || type=="grain" || type=="butterflies" || type=="flower") return {7,12};
    if (type=="fireflies" || type=="spirit" || type=="star" || type=="pollen" || type=="rainbow")
        return {7,16,true};
    if (type=="birds") return {32,15};
    if (type=="hail") return {18,13};
    if (type=="raincloud" || type=="dew" || type=="fog" || type=="spores" || type=="web" ||
        type=="heat" || type=="smoke" || type=="storm" || type=="lightning" || type=="fire")
        return {24,25};
    if (type=="locusts" || type=="termites" || type=="weeds" || type=="ants" || type=="burrow" ||
        type=="dustdevil" || type=="pathleaves" || type=="debris" || type=="insects" ||
        type=="snake" || type=="thornseeds" || type=="vortex" || type=="gust" ||
        type=="branch" || type=="fallingdebris") return {45,23};
    return {-1,0};
}

struct Feedback {
    static constexpr int limit=24;
    struct Mark {
        float at=-10, x=0, y=0, progress=0;
    };
    std::array<Mark,limit> marks{};
    // Independent of the idle animation clock, including reduced motion.
    float elapsed=0;
    template<class P> void record(int i,const P &piece) {
        auto &m=marks[i];
        if (piece.progress-m.progress>=.18f || (piece.progress>=1 && m.progress<1))
            m={elapsed,piece.x,piece.y,piece.progress};
    }
    template<class Pieces,class Emit>
    void draw(Cue cue,const Pieces &pieces,int count,float ending,bool reduced,Emit emit) const {
        if (reduced || cue.cell<0 || ending>=.55f) return;
        // Particle time stops on local completion. Fade the last marks and
        // the additional completed pieces together, as in billboards.js.
        const float fade=1-ending/.55f;
        for (int i=0;i<count;++i) {
            const auto &p=pieces[i];
            const auto &m=marks[i];
            const float age=elapsed-m.at;
            if (age>=0 && age<.45f) {
                const float travel=32.f*age;
                const float size=cue.size*(1-age/.55f);
                const float alpha=fade*(1-age/.45f)*.7f;
                if (alpha>.005f) for (int j=0;j<3;++j) {
                    const float a=p.phase+j*2.094f;
                    emit(cue,m.x+std::cos(a)*travel,m.y+std::sin(a)*travel-age*(.4f/.045f),size,alpha);
                }
            }
            if (ending>0 && p.progress>.95f && fade*.7f>.005f) {
                const float a=i*2.4f;
                emit(cue,p.x+std::cos(a)*ending*40,p.y+std::sin(a)*ending*40,cue.size,fade*.7f);
            }
        }
    }
};
} // namespace wild::hud::micro
