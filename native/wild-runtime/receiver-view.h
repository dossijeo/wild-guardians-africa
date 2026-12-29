#pragma once
#include "receiver-art.h"
#include "world-frame.h"
#include <json.hpp>
#include <cmath>
#include <string>
#include <unordered_set>

namespace wild::render {
// Both envelopes use the same local origin. toX holds yaw, toY and toZ
// are the roof and depth for a house. All three are in EffectMesh's key.
template<class Height>
bool readReceiverEffects(const nlohmann::json &state,Height heightAt,bool animated,
                         std::vector<WorldEffect> &out) {
    const auto &envelope=!state.contains("defense") && state.contains("hud")?state.at("hud"):state;
    const auto d=envelope.find("defense");
    if (d==envelope.end() || !d->contains("receiverHits")) return true;
    const auto &rows=d->at("receiverHits");
    if (!rows.is_array() || rows.size()>WorldEffect::limit) return false;
    std::unordered_set<std::string_view> ids;
    for (const auto &r:rows) {
        if (!r.is_array() || r.size()!=10 || !r[0].is_string() || !r[1].is_string()) return false;
        const auto &id=r[0].get_ref<const std::string &>(),&kind=r[1].get_ref<const std::string &>();
        if (id.empty() || !ids.insert(id).second) return false;
        for (size_t j=2;j<10;++j) if (!r[j].is_number() || !std::isfinite(r[j].get<float>())) return false;
        const double age=r[5],duration=r[6],span=receiver::lifetime(kind);
        if (age<0 || age>=duration || r[4]<=0 || r[4]>100) return false;
        if (span>0) {
            if (duration!=span) return false;
        } else {
            if (r[8]<=0 || r[9]<=0 || r[8]>100 || r[9]>100) return false;
            if (kind=="receiver-haze" || kind=="receiver-smoke") {
                if (duration!=4.8) return false;
            } else if ((kind!="receiver-fall" && kind!="receiver-ash") ||
                       duration<=receiver::debrisLife+.01 || duration>60) return false;
        }
    }
    for (const auto &r:rows) {
        if (out.size()>=WorldEffect::limit) break;
        const float x=r[2],z=r[3],y=heightAt(x,z);
        if (!std::isfinite(y)) continue;
        WorldEffect e{r[1].get<std::string>(),x,y,z,r[4],r[5],r[6],r[7],r[8],r[9]};
        e.age=std::min(e.age,std::nextafter(e.duration,0.f));
        if (!animated) {
            if (e.kind=="receiver-fall" && e.age>=e.duration-float(receiver::debrisLife))
                e.kind="receiver-ash";
            if (receiver::lifetime(e.kind)>0 && e.age>=.65f) continue;
            e.age=e.kind=="receiver-fall"?0.f:.16f;
        }
        out.push_back(std::move(e));
    }
    return true;
}
} // namespace wild::render
