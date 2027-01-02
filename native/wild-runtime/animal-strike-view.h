#pragma once
#include "animal-strike.h"
#include "world-frame.h"
#include <json.hpp>
#include <cmath>
#include <unordered_set>

namespace wild::render {
// SDL receives the campaign reply. The existing WebGPU actor transport puts
// defense permissions and additional rows in hud.defense. Do not mix the
// six-field guardian spell protocol with animal strikes.
template<class Height>
bool readAnimalStrikes(const nlohmann::json &state, Height height, std::vector<WorldEffect> &out) {
    const auto *envelope=&state;
    if (!state.contains("defense") && state.contains("hud")) envelope=&state.at("hud");
    const auto defense=envelope->find("defense");
    if (defense==envelope->end() || !defense->contains("animalStrikes")) return true;
    const auto &rows=defense->at("animalStrikes");
    if (!rows.is_array() || rows.size()>WorldEffect::limit) return false;
    std::unordered_set<std::string_view> ids;
    for (const auto &row : rows) {
        if (!row.is_array() || (row.size()!=7 && row.size()!=8) || !row[0].is_string() || !row[1].is_string() ||
            !row[6].is_boolean()) return false;
        const auto &id=row[0].get_ref<const std::string &>();
        if (id.empty() || !ids.insert(id).second) return false;
        const auto *d=strike::find(row[1].get_ref<const std::string &>());
        if (!d) return false;
        if (row.size()==8 && ((d->species!="warthog" && d->species!="rhino") ||
            !row[7].is_number() || !std::isfinite(row[7].get<float>()) ||
            row[7]<0 || row[7]>8)) return false;
        for (size_t i=2;i<6;++i)
            if (!row[i].is_number() || !std::isfinite(row[i].get<float>())) return false;
        const double age=row[5].get<double>();
        if (age<0 || age>=d->duration) return false;
    }
    for (const auto &row : rows) {
        if (out.size()>=WorldEffect::limit) break;
        const auto *d=strike::find(row[1].get_ref<const std::string &>());
        const float x=row[2].get<float>(), z=row[3].get<float>(), y=height(x,z);
        if (!std::isfinite(y)) continue;
        const double time=row[5].get<double>();
        const float contact=float(d->contact), duration=float(d->duration);
        const float age=std::min(float(time),std::nextafter(time<d->contact?contact:duration,0.f));
        WorldEffect e{d->kind,x,y,z,d->height/1.1f,age,duration};
        e.strikeYaw=row[4].get<float>();
        e.blocked=row[6].get<bool>();
        if (row.size()==8) e.chargeLength=row[7].get<float>();
        out.push_back(std::move(e));
    }
    return true;
}
} // namespace wild::render
