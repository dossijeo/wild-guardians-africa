#pragma once
#include "../acting-beat.h"
#include "../animation/motion-asset.h"
#include "../world-frame.h"
#include <array>
#include <cmath>

namespace wild::acting {
using State=WorldActor::Stance;
struct Inclination {float pitch=0,yaw=0,roll=0;};

// One accent per observed entrance, stop or departure. A fixed per-animal
// delay separates a group without advancing a local clock or consuming RNG.
inline Inclination reaction(State state, std::string_view species, uint64_t id,double age) noexcept {
    if (state==State::none || age<0 || age>2.5) return {};
    const uint32_t v=uint32_t(id)*2654435761u;
    const float side=(v&0x80000000u) ? 1.f : -1.f;
    float t=float(age)-.035f-((v>>8)&255)*.00072f;
    t*=.9f+.2f*((v>>16)&255)/255.f;
    const float power=(.82f+.18f*(v&255)/255.f) *
                      (state==State::pause ? 1.f : state==State::leave ? .84f : .65f);
    const float sideLook=side*(state==State::pause ? 1.f : .53f);
    auto pulse=[&](float a,float b,float c,float d){return power*beat(t,a,b,c,d);};
    // Keep forward attention on approach. Individuals differ in how
    // long they check the flank before lining up with the path again.
    if (state==State::enter) {
        const float hold=.17f*((v>>24)&63)/63.f;
        if (species=="lion") {
            const float scan=pulse(.03f,.29f,.42f+hold,1.02f+hold);
            return {-.094f*scan+.055f*pulse(.62f+hold,.86f+hold,.91f+hold,1.31f+hold),
                    side*.205f*scan,-side*.055f*pulse(.11f,.33f,.41f+hold,.88f+hold)};
        }
        if (species=="hyena") {
            const float listen=pulse(.02f,.22f,.28f+hold,.71f+hold);
            return {.054f*listen-.103f*pulse(.38f+hold,.55f+hold,.60f+hold,.86f+hold),
                    side*.206f*listen,
                    -side*.157f*pulse(.09f,.29f,.36f+hold,.78f+hold)};
        }
        if (species=="warthog") {
            const float lead=pulse(.01f,.22f,.33f+hold,.79f+hold);
            return {-.118f*lead+.087f*pulse(.48f+hold,.65f+hold,.70f+hold,.99f+hold),
                    side*.148f*lead,-side*.069f*lead};
        }
        if (species=="buffalo") {
            const float horns=pulse(.07f,.39f,.53f+hold,1.09f+hold);
            return {-.082f*horns+.093f*pulse(.64f+hold,.91f+hold,.99f+hold,1.33f+hold),
                    side*.139f*horns,side*.114f*pulse(.015f,.29f,.39f+hold,.93f+hold)};
        }
        if (species=="rhino") {
            const float lead=pulse(.04f,.41f,.59f+hold,1.18f+hold);
            return {-.077f*lead+.119f*pulse(.59f+hold,.87f+hold,.98f+hold,1.31f+hold),
                    side*.094f*lead,-side*.053f*lead};
        }
        return {};
    }
    // Departure reads as a backward check, not another arrival.
    // Keep the muzzle moving forward on the run and release before 1.9 s.
    if (state==State::leave) {
        if (species=="lion") {
            const float watch=pulse(.03f,.32f,.69f,1.22f);
            return {-.072f*watch+.063f*pulse(.71f,.96f,1.f,1.35f),
                    side*.236f*watch,side*.043f*pulse(.17f,.46f,.64f,1.04f)};
        }
        if (species=="hyena") {
            const float check=pulse(0,.19f,.32f,.65f);
            return {-.066f*check+.064f*pulse(.32f,.5f,.54f,.8f),
                    side*.28f*check,side*.14f*pulse(.08f,.27f,.34f,.7f)};
        }
        if (species=="warthog") {
            const float duck=pulse(0,.18f,.28f,.61f);
            return {.105f*duck-.083f*pulse(.32f,.53f,.58f,.87f),
                    side*.13f*pulse(.12f,.34f,.39f,.74f),-side*.052f*duck};
        }
        if (species=="buffalo") {
            const float swing=pulse(.13f,.46f,.62f,1.21f);
            return {.096f*pulse(0,.31f,.42f,.93f),side*.176f*swing,
                    side*(.052f*pulse(0,.25f,.31f,.59f)-.104f*pulse(.33f,.64f,.72f,1.3f))};
        }
        if (species=="rhino") {
            const float drive=pulse(0,.34f,.63f,1.28f);
            return {.135f*drive-.032f*pulse(.92f,1.16f,1.2f,1.46f),
                    side*.076f*pulse(.22f,.58f,.72f,1.25f),-side*.031f*drive};
        }
        return {};
    }
    if (species=="lion") { // Hold the gaze; a slow lift followed by a quiet tuck.
        float lift=pulse(0,.35f,.83f,1.53f),settle=pulse(.91f,1.19f,1.25f,1.63f);
        return {-.127f*lift+.04f*settle,sideLook*.16f*pulse(.13f,.46f,.81f,1.38f),side*.034f*lift};
    }
    if (species=="hyena") { // A quick double take, the second tilted in the other direction.
        float a=pulse(0,.16f,.31f,.60f),b=pulse(.42f,.64f,.9f,1.24f);
        return {-.075f*a+.051f*b,sideLook*(.245f*a-.16f*b),side*(.136f*a-.078f*b)};
    }
    if (species=="warthog") { // Two short sniffs, then a smaller lift of the snout.
        float sniff=pulse(0,.15f,.19f,.34f)+.72f*pulse(.29f,.42f,.45f,.61f);
        float lift=pulse(.5f,.69f,.78f,1.02f);
        return {.129f*sniff-.14f*lift,sideLook*.12f*lift,side*.037f*sniff};
    }
    if (species=="buffalo") { // Set the horns, then sweep across the horizon.
        float hold=pulse(.21f,.55f,.81f,1.4f);
        return {.109f*pulse(0,.28f,.47f,.85f)-.061f*hold,sideLook*.17f*hold,-side*.097f*hold};
    }
    if (species=="rhino") { // Lead with weight, almost no lateral motion.
        float brace=pulse(0,.39f,.68f,1.19f),release=pulse(.69f,1.09f,1.18f,1.69f);
        return {.142f*brace-.056f*release,sideLook*.088f*release,side*.034f*brace};
    }
    return {};
}

// Waiting without a path holds the walking palette at frame zero.
// Let a quiet animal check its surroundings, with a rest between checks.
inline Inclination watch(std::string_view species,uint64_t id,double still) noexcept {
    if (!(still>2.65) || !std::isfinite(still)) return {};
    const uint32_t v=uint32_t(id)*2654435761u;
    const double age=still-2.65-.006*((v>>8)&255);
    if (age<=0) return {};
    const double interval=4.8+.009*((v>>16)&255);
    const double phase=std::fmod(age,2*interval);
    const bool back=phase>=interval;
    const float t=float(back ? phase-interval : phase);
    if (t>=2.2f) return {};
    const float side=((v&0x80000000u)!=0) == back ? 1.f : -1.f;
    const float strength=(back?.72f:1.f)*(.83f+.17f*(v&255)/255.f);
    auto pulse=[&](float a,float b,float c,float d){return strength*beat(t,a,b,c,d);};
    if (species=="lion") {
        const float turn=pulse(.15f,.64f,1.12f,2.14f);
        return {-.043f*pulse(0,.41f,.84f,1.61f),side*.139f*turn,-side*.031f*turn};
    }
    if (species=="hyena") {
        const float ear=pulse(0,.23f,.58f,1.12f);
        return {-.041f*ear,side*.11f*ear,side*.105f*pulse(.13f,.4f,.69f,1.35f)};
    }
    if (species=="warthog") {
        const float scent=pulse(.08f,.37f,.59f,1.21f);
        return {-.088f*scent+.039f*pulse(.75f,1.03f,1.16f,1.62f),side*.073f*scent,0};
    }
    if (species=="buffalo") {
        const float horns=pulse(.19f,.73f,.92f,1.94f);
        return {.055f*pulse(0,.46f,.58f,1.32f),side*.086f*horns,-side*.067f*horns};
    }
    if (species=="rhino") {
        const float lift=pulse(0,.76f,.93f,2.19f);
        return {-.067f*lift,side*.044f*lift,side*.024f*lift};
    }
    return {};
}

// Inverse bind maps the model to the joint. Solve B * pivot = -translation
// once per resident rig. Avoid assumptions about bone axes, scale or ordering.
class HeadChain {
    using Point=std::array<double,3>;
    std::array<size_t,3> index{};
    Point pivot{};
    bool valid=false;
    static Point cross(Point a,Point b) noexcept {
        return {a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]};
    }
    static double dot(Point a,Point b) noexcept {return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
  public:
    explicit HeadChain(const animation::MotionAsset &asset) noexcept {
        const auto &joints=asset.rig.joints();
        const auto &nodes=asset.rig.nodes();
        if (joints.size()!=asset.jointNames.size()) return;
        const std::string_view names[]{"Neck","Head","Head_top"};
        for (size_t i=0;i<3;i++) {
            auto it=std::find(asset.jointNames.begin(),asset.jointNames.end(),names[i]);
            if (it==asset.jointNames.end()) return;
            index[i]=size_t(it-asset.jointNames.begin());
            if (i && nodes[joints[index[i]].node].parent!=int(joints[index[i-1]].node)) return;
        }
        // Never rotate a chain with unexpected children (tools, horns or other attachments).
        for (size_t n=0;n<nodes.size();++n)
            for (size_t i=0;i<3;++i)
                if (nodes[n].parent==int(joints[index[i]].node) && (i==2 || n!=joints[index[i+1]].node)) return;
        const auto &m=joints[index[0]].inverseBind.v;
        const Point x{m[0],m[1],m[2]},y{m[4],m[5],m[6]},z{m[8],m[9],m[10]},d{-m[12],-m[13],-m[14]};
        const double det=dot(x,cross(y,z));
        if (!(std::abs(det)>1e-14)) return;
        pivot={dot(d,cross(y,z))/det,dot(d,cross(z,x))/det,dot(d,cross(x,y))/det};
        valid=dot(pivot,pivot)<1e10;
    }
    bool ready() const noexcept {return valid;}
    bool apply(motion::JointMatrix *joints,size_t count,float heading,Inclination a) const noexcept {
        if (!valid || !joints || !(a.pitch || a.yaw || a.roll)) return false;
        for (auto j:index) if (j>=count) return false;
        const auto &m=joints[index[0]].v;
        Point anchor{};
        for (int i=0;i<3;++i) anchor[i]=m[i]*pivot[0]+m[i+4]*pivot[1]+m[i+8]*pivot[2]+m[i+12];
        const double ca=std::cos(heading),sa=std::sin(heading);
        const double cy=std::cos(heading+a.yaw),sy=std::sin(heading+a.yaw);
        const double cp=std::cos(a.pitch),sp=std::sin(a.pitch);
        const double cr=std::cos(a.roll),sr=std::sin(a.roll);
        std::array<motion::JointMatrix,3> next{};
        for (size_t n=0;n<3;n++) {
            auto &out=next[n].v;
            out=joints[index[n]].v;
            for (int c=0;c<16;c+=4) {
                const Point p=c==12 ? anchor : Point{};
                const double x=out[c]-p[0],y=out[c+1]-p[1],z=out[c+2]-p[2];
                const double localX=x*ca-z*sa,localZ=x*sa+z*ca;
                const double rx=localX*cr-y*sr,ry=localX*sr+y*cr;
                const double py=ry*cp-localZ*sp,pz=ry*sp+localZ*cp;
                out[c]=float(p[0]+rx*cy+pz*sy);
                out[c+1]=float(p[1]+py);
                out[c+2]=float(p[2]-rx*sy+pz*cy);
                if (!std::isfinite(out[c]) || !std::isfinite(out[c+1]) || !std::isfinite(out[c+2])) return false;
            }
        }
        for (size_t n=0;n<3;++n) joints[index[n]]=next[n];
        return true;
    }
};
}
