#pragma once
#include "awakening-root-plan.h"
#include "defense-effects.h"
#include <array>
#include <cstdint>
#include <map>
#include <string_view>

namespace wild::roots {
// Same FNV-1a seeds as awakening-roots-data.js. Campaign IDs are ASCII.
inline double seed(std::string_view text) {
    uint32_t h=2166136261u;
    for (unsigned char c:text) h=(h^c)*16777619u;
    return h/4294967296.;
}
struct Node { double x,z,strength; };

// Keep the authored paths, sampling fewer points for the depth-tested
// triangle strips. Join the two side shoots exactly at samples 16 and 27.
template<class Terrain>
void trace(std::vector<DefenseVertex> &dst,const Plan &layout,float y,const Terrain &surface,bool detailed) {
    constexpr double pi=3.141592653589793;
    const auto &s=layout.source;
    auto line=[&](int count,auto sample) {
        std::array<DefenseVertex,2> previous{};
        auto a=sample(0.);
        for (int i=0;i<=count;++i) {
            const auto v=sample(double(i)/count),b=sample(double(std::min(i+1,count))/count);
            const auto dx=b.x-a.x,dz=b.z-a.z;
            // Effective width of a 5 mm stroke filtered on a 48 m / 1024 mask.
            const double scale=.021/std::max(.000001,std::hypot(dx,dz));
            auto edge=[&](double side) {
                float x=float(v.x-side*dz*scale),z=float(v.z+side*dx*scale);
                return DefenseVertex{x,surface.height(x,z,y)+.024f,z,.08f,1.f,.77f,float(.82*v.strength)};
            };
            const std::array<DefenseVertex,2> pair{edge(-1),edge(1)};
            if (i) dst.insert(dst.end(),{previous[0],previous[1],pair[0],pair[0],previous[1],pair[1]});
            previous=pair;
            a=v;
        }
    };
    auto ring=[&](const Point &p,double r,double strength) {
        const double phase=seed(p.id)*6;
        line(detailed?24:8,[&](double t) {
            double a=2*pi*t,rad=r*(1+.035*std::sin(a*5+phase));
            return Node{p.x+std::cos(a)*rad,p.z+std::sin(a)*rad,strength};
        });
    };
    if (!layout.wall) ring(s,.61,1);
    for (const auto &p:layout.neighbors) {
        ring(p,.60,.85);
        const double dx=p.x-s.x,dz=p.z-s.z,len=std::hypot(dx,dz),phase=seed(s.id+p.id)*6.28;
        line(detailed?12:3,[&](double t) {
            const auto d=.43+(len-.86)*t,bend=std::sin(t*pi)*std::sin(t*8+phase)*.12;
            return Node{s.x+(dx*d-dz*bend)/len,s.z+(dz*d+dx*bend)/len,.92-.2*t};
        });
    }
    const bool extended=layout.wall || !layout.neighbors.empty();
    const int branches=layout.wall?10:12;
    for (int j=0;j<branches;++j) {
        const auto n=std::to_string(j);
        const double a=seed(s.id)*6.28+j*2*pi/branches+(seed("angle"+s.id+n)-.5)*.32;
        const double len=(extended?2.8:1.6)+seed(s.id+n)*(extended?1.3:1.1),phase=seed("curl"+n+s.id)*6.28;
        auto point=[&](double t) {
            const auto d=.44+(len-.44)*t,angle=a+std::sin(t*6+phase)*.16*t;
            return Node{s.x+std::cos(angle)*d,s.z+std::sin(angle)*d,(.85-.55*t)*std::min(1.,(1-t)*7)};
        };
        if (!detailed) { line(3,point); continue; }
        line(10,[&](double t) { return point(t==.7 ? .675 : t); });
        for (int k:{16,27}) {
            const auto start=point(k/40.);
            const int side=seed(s.id+n+std::to_string(k))>.5?1:-1;
            line(3,[&](double t) {
                const double d=t*(k==16?.65:.4),angle=a+side*(.65+t*.55);
                return Node{start.x+std::cos(angle)*d,start.z+std::sin(angle)*d,start.strength*(1-t)*.65};
            });
        }
    }
}

class Ground {
    struct Layer {
        std::shared_ptr<const Plan> plan;
        std::vector<DefenseVertex> current,previous;
        double changed=-1;
        bool seen=false,waiting=false,detailed=false;
    };
    std::map<std::string,Layer> layers;
    float x=0,z=0;
    bool resample=false;
  public:
    void invalidate() { resample=true; }
    bool moved(const WorldCamera &camera) const {
        return !layers.empty() && (std::abs(camera.x-x)>1 || std::abs(camera.z-z)>1);
    }
    template<class Terrain>
    void append(std::vector<DefenseVertex> &dst,const std::vector<WorldEffect> &items,
                const Terrain &surface,const WorldCamera &camera) {
        x=camera.x;
        z=camera.z;
        std::array<const WorldEffect *,WorldEffect::limit> sources{};
        size_t count=0;
        for (const auto &e:items) if (e.roots && count<sources.size()) sources[count++]=&e;
        // Full curls near the camera target. Distant sources retain their
        // actual beneficiary rings, links and main branches.
        auto distance=[&](const auto *e) { return (e->x-x)*(e->x-x)+(e->z-z)*(e->z-z); };
        std::sort(sources.begin(),sources.begin()+count,[&](auto a,auto b){return distance(a)<distance(b);});
        for (auto &entry:layers) entry.second.seen=false;
        for (size_t i=0;i<count;++i) {
            const auto &e=*sources[i];
            const auto &p=*e.roots;
            auto &layer=layers[p.source.id];
            layer.seen=true;
            if (e.blessingWeight<=0) {
                layer.waiting=true;
                layer.current.clear();
                layer.previous.clear();
                continue;
            }
            const bool detailed=i<12;
            if (layer.plan && p.clock<layer.plan->clock) layer=Layer{};
            layer.seen=true;
            const bool changed=layer.plan && !p.samePaths(*layer.plan);
            if (!layer.plan || layer.waiting || (e.blessingWeight==1 && (changed || resample || detailed!=layer.detailed))) {
                if (layer.waiting || changed) {
                    layer.current.swap(layer.previous);
                    layer.changed=p.clock;
                }
                layer.current.clear();
                trace(layer.current,p,e.y,surface,detailed);
                layer.detailed=detailed;
                layer.waiting=false;
            }
            layer.plan=e.roots;
            const double t=std::clamp((p.clock-layer.changed)/.65,0.,1.);
            const float blend=float(t*t*(3-2*t));
            const float pulse=.92f+.08f*std::sin(float(p.clock*.72)+e.x*.25f+e.z*.1875f);
            auto add=[&](const auto &mesh,float weight) {
                if (weight<=0) return;
                const auto first=dst.size();
                dst.insert(dst.end(),mesh.begin(),mesh.end());
                for (auto j=first;j<dst.size();++j) dst[j].a*=pulse*weight*e.blessingWeight;
            };
            if (blend>=1) layer.previous.clear();
            else add(layer.previous,1-blend);
            add(layer.current,blend);
        }
        resample=false;
        for (auto it=layers.begin();it!=layers.end();)
            if (!it->second.seen) it=layers.erase(it); else ++it;
    }
};
} // namespace wild::roots
