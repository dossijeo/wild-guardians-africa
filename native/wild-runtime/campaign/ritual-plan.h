#pragma once
#include "blessing-lights.h"
#include "../attack-view.h"
#include "../world-camera.h"
#include <array>
#include <vector>
#include <limits>

namespace wild::campaign::ritual {
using J = nlohmann::json;
struct Point { double x=0,y=0,z=0; };
struct Obstacle { Point top; double radius; };
struct View {
    float vp[16]{};
    Point eye;
    bool framed=false;
    bool visible(Point p, float margin) const {
        if (!framed) return true;
        float u,v;
        return worldNdc(vp,float(p.x),float(p.y),float(p.z),u,v) &&
               std::abs(u)<=margin && std::abs(v)<=margin;
    }
};
inline bool blocked(const std::vector<Obstacle> &obstacles,Point a,Point b,double clearance) {
    const double dx=b.x-a.x,dz=b.z-a.z,den=dx*dx+dz*dz;
    for (const auto &o:obstacles) {
        const auto t=den>0?std::clamp(((o.top.x-a.x)*dx+(o.top.z-a.z)*dz)/den,0.,1.):0.;
        if (a.y+t*(b.y-a.y)-clearance<o.top.y &&
            std::hypot(a.x+dx*t-o.top.x,a.z+dz*t-o.top.z)<o.radius+clearance) return true;
    }
    return false;
}

// guardian-ritual-path.js. One bounded search at command acceptance. A direct
// descent uses no bend. Neither the camera nor any path reservation is changed.
inline Point arc(Point start,Point end,const View &view,const std::vector<Obstacle> &obstacles) {
    const double dx=end.x-start.x,dz=end.z-start.z,d=std::hypot(dx,dz);
    if (d<2) return {};
    Point best{};
    double cost=std::numeric_limits<double>::infinity();
    for (int side:{0,-2,2,-4,4,-6,6,-8,8,-10,10}) for (int lift:{0,2,4,6}) {
        const double score=std::abs(side)+lift*1.3;
        if (score>=cost) continue;
        Point bend{-dz/d*side,double(lift),dx/d*side},last=start;
        bool clear=true;
        for (int i=1;i<=12;++i) {
            const double t=i/12.,w=std::sin(3.141592653589793*t);
            Point p{start.x+dx*t+bend.x*w,start.y+(end.y-start.y)*t+bend.y*w,start.z+dz*t+bend.z*w};
            if (!view.visible(p,.88f) || blocked(obstacles,last,p,.5) ||
                (view.framed && i>=3 && i<=6 && blocked(obstacles,view.eye,p,0))) {
                clear=false;
                break;
            }
            last=p;
        }
        if (clear) {cost=score;best=bend;}
    }
    return best;
}
template<class Height> J begin(const J &game,const J &input,Height heightAt) {
    const auto &id=input.at("targetId");
    const J *target=nullptr;
    bool wall=false;
    for (const auto &p:game.at("plants")) if (p.at("id")==id) {target=&p;break;}
    if (!target) for (const auto &p:game.at("structures")) if (p.at("id")==id) {
        target=&p;wall=true;break;
    }
    if (!target || !target->contains("blessing")) return nullptr;
    const double x=target->at("x"),z=target->at("z"),floor=heightAt(float(x),float(z));
    if (!std::isfinite(floor)) return nullptr;
    const double h=wall?2.5:presentation::lightHeight(*target);
    const double radius=wall?1.8:std::clamp(h*.6,.8,1.6);
    const Point end{x,floor+.2,z};
    View view;
    view.eye={x+10,floor+8,z+15};
    if (input.contains("attackView") && validAttackView(input.at("attackView"))) {
        const auto &v=input.at("attackView");
        WorldScene scene{};
        view.framed=worldView(v[0],v[1],v[2],v[3],v[4],v[5],v[6],v[7],scene,view.vp);
        if (view.framed) view.eye={scene.eyeNight[0],scene.eyeNight[1],scene.eyeNight[2]};
    }
    double ceiling=floor+h;
    std::vector<Obstacle> obstacles;
    for (const auto &row:game.at("structures")) {
        if (row.at("status")!="intact" || row.at("id")==id) continue;
        const double u=row.at("x"),v=row.at("z"),distance=std::hypot(u-x,v-z);
        if (distance>15) continue;
        const double y=heightAt(float(u),float(v));
        if (!std::isfinite(y)) continue;
        const bool fence=row.at("kind")=="wall";
        if (fence && distance<3) ceiling=std::max(ceiling,y+2.5);
        obstacles.push_back({{u,y+(fence?2.5:4.5),v},fence?1.1:2.5});
    }
    Point origin{x,ceiling+1.7,z};
    auto framed=[&](Point p) {
        for (double dx:{-1.4,1.4}) for (double dz:{-1.4,1.4}) for (double dy:{-1.2,1.4})
            if (!view.visible({p.x+dx,p.y+dy,p.z+dz},.92f)) return false;
        return true;
    };
    if (!framed(origin) || blocked(obstacles,view.eye,origin,.8)) {
        double best=std::numeric_limits<double>::infinity();
        const double bearing=std::atan2(view.eye.x-x,view.eye.z-z);
        for (double distance:{2.8,4.1,5.7,7.3}) for (double turn:{-.9,.9,-1.5,1.5,-.4,.4,2.,-2.}) {
            const double u=x+distance*std::sin(bearing+turn),v=z+distance*std::cos(bearing+turn);
            const double y=heightAt(float(u),float(v));
            if (!std::isfinite(y)) continue;
            Point p{u,std::max(y+1.7,floor+2.+h*.35),v};
            if (!view.visible(p,.88f) || blocked(obstacles,view.eye,p,.7) ||
                blocked(obstacles,p,p,1.2)) continue;
            const double score=(framed(p)?0.:100.)+distance*.12+std::abs(y-floor)*3;
            if (score<best) {best=score;origin=p;}
        }
    }
    auto xyz=[](Point p) {return J{{"x",p.x},{"y",p.y},{"z",p.z}};};
    return J{{"kind","awakening"},{"at",game.at("elapsed")},{"targetId",id},
             {"origin",xyz(origin)},{"contact",xyz(end)},{"radius",radius},
             {"yaw",std::atan2(view.eye.x-origin.x,view.eye.z-origin.z)},
             {"arc",xyz(arc(origin,end,view,obstacles))}};
}
} // namespace wild::campaign::ritual
