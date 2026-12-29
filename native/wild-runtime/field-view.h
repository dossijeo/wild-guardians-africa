#pragma once
#include "village-acting.h"
#include <json.hpp>

namespace wild::render {
// [kind,x,z,age,heading,worker] for tools. Trails omit the worker and
// carry either a ground heading or the sampled canyon water elevation.
inline float fieldDuration(const nlohmann::json &kind) {
    return kind=="dust"?1.6f:kind=="ripple"?.85f:kind=="dig"?3.5f:
           kind=="pour"?4.3f:kind=="reap"?3.9f:0.f;
}
inline bool validFieldEffects(const nlohmann::json &rows) {
    if (!rows.is_array() || rows.size()>96) return false;
    for (const auto &row:rows) {
        if (!row.is_array() || row.size()<5 || !fieldDuration(row[0])) return false;
        const bool tool=row[0]!="dust" && row[0]!="ripple";
        if (row.size()!=(tool?6u:5u) || (tool && !row[5].is_string())) return false;
        for (unsigned i=1;i<=4;++i)
            if (!row[i].is_number() || !std::isfinite(row[i].get<float>())) return false;
        if (row[3]<0) return false;
    }
    return true;
}

template<class Height>
void appendFieldEffects(const nlohmann::json &rows,const std::vector<WorldActor> &people,
                        std::vector<WorldEffect> &out,Height heightAt) {
    for (const auto &row:rows) {
        if (out.size()>=WorldEffect::limit) break;
        WorldEffect e;
        e.kind="field-"+row[0].get<std::string>();
        e.x=row[1]; e.z=row[2]; e.age=row[3]; e.duration=fieldDuration(row[0]);
        if (e.age>=e.duration) continue;
        e.y=heightAt(e.x,e.z);
        if (!std::isfinite(e.y)) continue;
        if (e.kind=="field-ripple") e.y=row[4];
        else if (e.kind=="field-pour") {
            for (const auto &w:people) if (w.id==row[5] && w.clip=="water") {
                acting::pourOrigin(e,w);
                break;
            }
        } else e.toX=row[4];
        out.push_back(std::move(e));
    }
}
} // namespace wild::render
