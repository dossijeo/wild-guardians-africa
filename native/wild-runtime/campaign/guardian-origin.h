#pragma once
#include "../attack-view.h"
#include "../world-camera.h"
#include "../world-terrain-state.h"
#include "../../../src/world/wild-engine/spatial-site.h"
#include <limits>

extern "C" float spatial_surface_anywhere(float,float);

namespace wild::campaign::raids {
struct GuardianOrigin { double x,y,z; };

// Only the campaign thread can query resident terrain and obstacles. This
// selection has no route, RNG or clock side effects. Keep the chosen origin
// for the full cast, even if the player orbits afterwards.
inline GuardianOrigin attackOrigin(const nlohmann::json &game,const nlohmann::json &center,
                                   const nlohmann::json &input,double x,double ground,double z,double radius) {
    using spatial::Point;
    const auto hull=terrain::centerFootprint(center,game.at("villages").front(),game);
    const double outward=std::atan2(x-center.at("x").get<double>(),z-center.at("z").get<double>());
    double base=outward;
    WorldScene scene{};
    float vp[16]{},sx=0,sy=0;
    bool framed=false;
    if (input.contains("attackView") && validAttackView(input.at("attackView"))) {
        const auto &v=input.at("attackView");
        if (worldView(v[0],v[1],v[2],v[3],v[4],v[5],v[6],v[7],scene,vp) &&
            worldNdc(vp,float(x),float(ground+.7),float(z),sx,sy) && std::abs(sx)<=1.2 && std::abs(sy)<=1.2) {
            framed=true;
            base=std::atan2(scene.eyeNight[0]-x,scene.eyeNight[2]-z);
        }
    }
    // Broad phase once per command, including neighbours during evacuation.
    struct Disk { Point at; double gap; };
    std::vector<Disk> nearby;
    auto add=[&](const auto &row,double gap) {
        const Point p{row.at("x"),row.at("z")};
        if (spatial::distance(p,{x,z})<=radius+6.6+gap) nearby.push_back({p,gap});
    };
    for (const auto &p:game.at("plants")) if (p.at("alive")==true) add(p,1.2);
    for (const auto &w:game.at("workers"))
        if (w.at("status")!="gone" && w.at("status")!="home") add(w,1.2);
    for (const auto &a:game.at("raid").at("animals"))
        if (a.at("status")!="gone") add(a,1.2+a.at("radius").get<double>());

    // If even the wider ring has no resident free disk, stay aloft on
    // the side away from the work centre. Never load a chunk for a cast.
    GuardianOrigin best{x+2*std::sin(outward),ground+5,z+2*std::cos(outward)};
    double score=std::numeric_limits<double>::infinity();
    bool fitted=false;
    auto consider=[&](double distance,double turn) {
        const double px=x+distance*std::sin(base+turn),pz=z+distance*std::cos(base+turn);
        const Point p{px,pz};
        if (spatial::clearance(hull,p)<1.2) return;
        for (const auto &d:nearby) if (spatial::distance(p,d.at)<d.gap) return;
        if (spatial::diskAvailable(float(px),float(pz),1.2)!=1) return;
        const double floor=spatial_surface_anywhere(float(px),float(pz)),py=floor+1.7;
        if (!std::isfinite(floor)) return;
        // A free footprint on the far side of the roof would still put
        // the beam through the building. Test the horizontal corridor.
        const int steps=int(std::ceil(distance/.25));
        for (int j=1;j<steps;++j)
            if (spatial::clearance(hull,{x+(px-x)*j/steps,z+(pz-z)*j/steps})<.14) return;
        double cost=distance*.12+std::abs(floor-ground)*3;
        bool inside=true;
        if (framed) {
            float u,v;
            if (!worldNdc(vp,float(px),float(py),float(pz),u,v)) return;
            cost+=8*std::abs(std::hypot(u-sx,v-sy)-.19);
            // Reserve screen space for the raised arms and the vortex.
            double outside=0;
            for (float dx:{-.9f,.9f}) for (float dz:{-.9f,.9f}) for (float dy:{-1.6f,1.4f}) {
                if (!worldNdc(vp,float(px)+dx,float(py)+dy,float(pz)+dz,u,v)) return;
                outside=std::max(outside,std::max(std::abs(u)-.94,std::abs(v)-.90));
            }
            inside=outside==0;
            cost+=100*outside;
        }
        if ((inside && !fitted) || (inside==fitted && cost<score)) {
            best={px,py,pz};
            score=cost;
            fitted=inside;
        }
    };
    for (double d:{2.1,3.4}) for (double turn:{-.9,.9,-1.5,1.5,-.4,.4,2.,-2.})
        consider(radius+d,turn);
    if (!fitted) for (double d:{5.,6.6}) for (double turn:{0.,-.4,.4,-.9,.9,-1.5,1.5,-2.,2.})
        consider(radius+d,turn);
    return best;
}
} // namespace wild::campaign::raids
