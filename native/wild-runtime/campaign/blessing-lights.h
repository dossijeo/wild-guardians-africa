#pragma once
#include "crop-growth.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <map>
#include <string>
#include <string_view>

namespace wild::campaign::presentation {
// Match crop-authored-height.js, sampling the same normalized growth as the
// world crop meshes. These are the five authored heights, never LOD bounds.
inline double lightHeight(const nlohmann::json &target) {
    if (!target.contains("species")) return 0.; // walls use 1 m and have no foliage aura
    struct Crop { std::string_view id; double h[5]; };
    static constexpr Crop crops[] = {
        {"maiz",{0.691505,1.181945,1.59503,1.76704,1.782705}},
        {"algodon",{0.504635,0.804835,0.989625,1.055175,1.076865}},
        {"girasol",{0.44062,0.92411,1.22322,1.22101,1.532585}},
        {"platano",{0.76827,0.910825,1.53861,1.57439,1.739935}},
        {"sorgo",{0.594985,1.16933,1.5556,1.79749,1.975415}},
        {"mijo",{0.640955,1.01331,1.279775,1.38116,1.40142}},
        {"yuca",{0.612865,1.01924,1.201675,1.22964,1.293525}},
        {"batata",{0.517105,0.44854,0.47377,0.56544,0.563435}},
    };
    static constexpr double marks[]={.065,.27,.53,.78,1.};
    const auto &id=target.at("species").get_ref<const std::string &>();
    auto smooth=[](double t){return t*t*(3-2*t);};
    for (const auto &crop:crops) if (crop.id==id) {
        const double seconds=growthSeconds(id);
        if (!(seconds>0)) break;
        const double g=std::clamp(target.at("growth").get<double>()/seconds,0.,1.);
        const auto &h=crop.h;
        if (g<marks[0]) return std::max(.2,.1+(h[0]-.1)*(.045+.955*smooth(g/marks[0])));
        int i=0;
        while (i<3 && g>=marks[i+1]) ++i;
        const double u=smooth((g-marks[i])/(marks[i+1]-marks[i]));
        return std::max(.2,h[i]+(h[i+1]-h[i])*u);
    }
    return 1.;
}

// No save fields or event history. On restore a committed blessing is
// already visible. Only a new application waits for the awakening pulse.
class BlessingLights {
    using J=nlohmann::json;
    struct Source { double x=0,z=0,height=0,reveal=0,dead=-1; bool listed=false,visible=false; };
    std::map<std::string,Source> sources;
  public:
    static constexpr double pulse=2.05, fade=.65;
    void publish(J &effects,const J &events,double now) {
        for (auto &entry:sources) entry.second.listed=false;
        for (const auto &e:events) {
            const auto &kind=e.at("type");
            if (kind!="BlessingApplied" && kind!="BlessingRemoved" && kind!="BlessingDestroyed") continue;
            const auto &id=e.at("targetId").get_ref<const std::string &>();
            const double at=e.at("presentation").at("elapsed");
            if (kind=="BlessingApplied") {
                sources[id]={0,0,0,at+pulse,-1};
            } else {
                const auto it=sources.find(id);
                if (it==sources.end() || it->second.dead>=0) continue;
                auto &s=it->second;
                if (!s.visible) sources.erase(it);
                else s.dead=at;
            }
        }
        for (auto &row:effects) {
            if (row.at(0)!="blessing" || row.size()!=9) continue;
            auto &s=sources[row[6].get_ref<const std::string &>()];
            s.x=row[1]; s.z=row[2]; s.height=row[7]; s.dead=-1;
            s.listed=true;
            s.visible=now+1e-8>=s.reveal;
            row[8]=s.visible?1.:0.;
        }
        for (auto it=sources.begin();it!=sources.end();) {
            const auto &s=it->second;
            if (s.listed) { ++it; continue; }
            const double age=now-s.dead;
            if (s.dead<0 || age<0 || age+1e-8>=fade) { it=sources.erase(it); continue; }
            const double u=age/fade;
            effects.push_back(J::array({"blessing",s.x,s.z,.75,std::fmod(now,10.),10,it->first,s.height,
                                        1.-u*u*(3.-2.*u)}));
            ++it;
        }
    }
};
} // namespace wild::campaign::presentation
