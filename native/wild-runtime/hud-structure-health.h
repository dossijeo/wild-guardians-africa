#pragma once
#include "receiver-art.h"
#include "world-camera.h"
#include "world-frame.h"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

namespace wild::hud {
// Read the placed structures, including targets that cannot currently be
// repaired (during a raid or while a worker already owns the repair).
class StructureHealth {
    struct Anchor {
        float x, y, z, fraction, yaw, halfWidth, halfDepth;
        bool center;
    };
    std::vector<Anchor> anchors;

    // Top of the wall mesh in wild-labs.wgl, including the gate frame scale.
    static float wallTop(const std::string &material, bool gate) {
        if (material=="reforzado") return gate ? 1.98f*1.6f : 1.82f;
        if (material=="adobe") return gate ? 1.73f*1.4f : 1.64f;
        if (material=="piedra") return gate ? 1.65f*1.4f : 1.30f;
        if (material=="empalizada") return gate ? 2.22f : 2.18f;
        return gate ? 2.27f : 2.02f;
    }

  public:
    template<class Json, class Height> void read(const Json &placed, Height height) {
        anchors.clear();
        const auto rows=placed.find("structures");
        if (rows==placed.end() || !rows->is_array()) return;
        for (const auto &s:*rows) {
            const double hp=s.value("hp",0.), max=s.value("maxHp",0.);
            if (!(hp>0 && hp<max) || !std::isfinite(max) || s.at("status")!="intact") continue;
            const bool center=s.at("kind")=="center";
            if (!center && s.at("kind")!="wall") continue;
            const float x=s.at("x"), z=s.at("z"), ground=height(x,z);
            if (!std::isfinite(ground)) continue;
            const auto shape=center ? receiver::house(s.value("culture","")) :
                receiver::House{1.15f,.5f,wallTop(s.value("material",""),s.value("gate",false))};
            anchors.push_back({x,ground+shape.roof,z,float(hp/max),s.value("yaw",0.f),
                               shape.width,shape.depth,center});
        }
    }

    template<class UI, class Blocked>
    void draw(UI &ui,const WorldCamera &cam,int width,int height,float scale,Blocked blocked) const {
        if (anchors.empty()) return;
        WorldScene scene{};
        float vp[16];
        if (!worldView(cam.x,cam.y,cam.z,cam.yaw,cam.pitch,cam.distance,width,height,scene,vp)) return;
        const float focal=.5f*height/std::tan(worldHalfFov);
        const float edge=std::max(1.f,std::round(scale));
        for (const auto &a:anchors) {
            float u,v;
            if (!worldNdc(vp,a.x,a.y,a.z,u,v) || std::abs(u)>1 || std::abs(v)>1) continue;
            const float depth=vp[3]*a.x+vp[7]*a.y+vp[11]*a.z+vp[15];
            const float ppm=focal/depth;
            const float angle=cam.yaw-a.yaw;
            const float rear=a.halfDepth*std::abs(std::cos(angle))+a.halfWidth*std::abs(std::sin(angle));
            const float lift=rear*std::max(0.f,std::sin(cam.pitch))*focal/
                             (depth+rear*std::cos(cam.pitch));
            const float w=std::round(a.center ? std::clamp(4*ppm,46*scale,98*scale)
                                               : std::clamp(1.45f*ppm,22*scale,48*scale));
            const float h=std::max(3.f,std::round((a.center?6.f:4.f)*scale));
            const float x=std::round((1+u)*width*.5f-w*.5f);
            const float y=std::round((1-v)*height*.5f-lift-7*scale-h);
            if (x<2*edge || x+w+2*edge>width || y<2*edge || y+h+2*edge>height ||
                blocked(x-2*edge,y-2*edge,w+4*edge,h+4*edge)) continue;
            // A narrow brass rim and dark empty track stay legible on grass
            // and at night. Leave at least one pixel of damage until repaired.
            const float filled=std::clamp(std::round(w*a.fraction),1.f,w-1.f);
            const uint32_t color=a.fraction<=.25f?0xf45440ff:a.fraction<=.5f?0xf5ab39ff:0x96d849ff;
            auto rect=[&](float l,float t,float b,float d,uint32_t tint) {
                ui.sprite("white",l,t,b,d,tint);
            };
            rect(x-2*edge,y-edge,w+4*edge,h+3*edge,0x1b0e08dc);
            rect(x-edge,y-2*edge,w+2*edge,h+4*edge,0x2d190eff);
            rect(x-edge,y-edge,w+2*edge,h+2*edge,0xd7a45aff);
            rect(x,y,w,h,0x351e19ff);
            rect(x,y,filled,h,color);
            rect(x,y,filled,edge,0xfff0a680);
        }
    }
};
} // namespace wild::hud
