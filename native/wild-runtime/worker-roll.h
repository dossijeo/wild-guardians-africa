#pragma once
#include "worker-grip.h"
#include <algorithm>
namespace wild::acting::stride {
struct FootChain { grip::V hip, knee, ankle; };
struct WalkRig { std::string_view model; FootChain left, right; };
inline constexpr WalkRig walkRigs[]{
    {"youngMale",{{.084379f,.772539f,-.033567f},{.120998f,.395224f,.025054f},{.146692f,.153189f,-.025997f}},
                 {{-.077226f,.771073f,-.033567f},{-.110043f,.387895f,.025053f},{-.135736f,.153189f,-.025998f}}},
    {"olderMale",{{.088782f,.602838f,-.012309f},{.135697f,.366380f,.059756f},{.154020f,.153663f,.010032f}},
                 {{-.088628f,.603571f,-.012309f},{-.135737f,.370044f,.059756f},{-.146731f,.153663f,.010031f}}},
    {"olderFemale",{{.095147f,.651808f,.025255f},{.146692f,.353717f,.118644f},{.146691f,.133669f,.039232f}},
                   {{-.099166f,.651808f,.025255f},{-.143067f,.353717f,.118644f},{-.139402f,.130005f,.039232f}}},
    {"youngFemale",{{.080155f,.710391f,.076858f},{.117332f,.368291f,.149923f},{.099009f,.122549f,.060249f}},
                   {{-.065831f,.708184f,.076858f},{-.091720f,.357256f,.149923f},{-.091720f,.118886f,.060249f}}}
};
// Shorten the reach at toe-off and heel strike, holding ankle height and boot angle.
// Solve in the sagittal plane, retaining both lateral offsets and both link lengths.
inline void rollFoot(float *leg, const FootChain &rig, float dz) {
    using namespace grip;
    const V hip=point(leg,rig.hip), knee=point(leg+16,rig.knee), foot=point(leg+32,rig.ankle);
    const V a=knee-hip, b=foot-knee, axis=foot-hip;
    if (dz*axis.z>=0 || a.y*axis.z-a.z*axis.y<=0) return;
    dz*=std::min(1.f,std::abs(axis.z)/.12f);
    const V target{axis.x,axis.y,axis.z+dz};
    const auto planar=[](V u,V v){return u.y*v.y+u.z*v.z;};
    const float d=planar(target,target), aa=planar(a,a), bb=planar(b,b);
    if (!(d>.01f && aa>.005f && bb>.005f)) return;
    const float t=(aa-bb+d)/ (2*d);
    const float s=std::sqrt(std::max(0.f,aa/d-t*t));
    const V next{a.x,t*target.y+s*target.z,t*target.z-s*target.y};
    if (!(dot(next-a,next-a)<.035f*.035f)) return;
    const auto pivot=[&](float *m,V origin,V dest,V u,V v) {
        const float inv=1.f/std::sqrt(planar(u,u)*planar(v,v));
        const float c=planar(u,v)*inv, sn=(u.y*v.z-u.z*v.y)*inv;
        transform(m,origin,dest,[=](V p){return V{p.x,c*p.y-sn*p.z,sn*p.y+c*p.z};});
    };
    pivot(leg,hip,hip,a,next);
    pivot(leg+16,knee,hip+next,b,target-next);
    for (unsigned j=2;j<5;++j) leg[16*j+14]+=dz;
}
// Called after validating both 88-row loops. Leave the recovery and packed rows alone.
inline void rollingStep(std::string_view model,const ActorPackage &asset,
                        std::vector<float> &walk,std::vector<float> &carry) {
    const auto *rig=std::find_if(std::begin(walkRigs),std::end(walkRigs),[&](const auto &r){return r.model==model;});
    if (rig==std::end(walkRigs) || walk.size()!=88*5*28*16 || carry.size()!=88*37*16) return;
    const auto w=std::find_if(asset.clips.begin(),asset.clips.end(),[](const auto &c){return c.name=="Walk_Skip";});
    if (w==asset.clips.end() || w->bones.size()!=28) return;
    constexpr const char *names[]{"mixamorigLeftUpLeg","mixamorigLeftLeg","mixamorigLeftFoot","mixamorigLeftToeBase",
        "mixamorigLeftToe_End","mixamorigRightUpLeg","mixamorigRightLeg","mixamorigRightFoot","mixamorigRightToeBase","mixamorigRightToe_End"};
    if (!std::equal(std::begin(names),std::end(names),w->bones.begin()+18)) return;
    constexpr float loop=43.125f;
    for (unsigned i=0;i<88;++i) for (unsigned side=0;side<2;++side) {
        float phase=float(i%87)-side*.5f*loop;
        if (phase<0) phase+=loop;
        if (phase>=loop) phase-=loop;
        const auto ease=[&](float centre,float radius){
            const float distance=std::abs(phase-centre);
            const float u=std::max(0.f,1.f-std::min(distance,loop-distance)/radius);
            return u*u*(3.f-2.f*u);
        };
        const float shift=.0238f*ease(18.15f,3.8f)-.01785f*ease(36.3f,6.2f);
        if (!shift) continue;
        const auto &chain=side ? rig->right : rig->left;
        const unsigned bone=18+5*side;
        rollFoot(walk.data()+(28*i+bone)*16,chain,shift);
        rollFoot(carry.data()+(37*i+bone)*16,chain,shift);
    }
}
} // namespace wild::acting::stride
