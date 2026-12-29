#pragma once
#include "world-frame.h"
#include "receiver-view.h"
#include "awakening-root-plan.h"
#include <json.hpp>
#include <cmath>
#include <limits>
#include <algorithm>
#include <vector>

// The worker publishes rows [kind,x,z,radius,age,duration]. Persistent
// blessing rows can append [targetId,foliageHeightOrZero,weight]. Invalid input
// leaves out unchanged; missing terrain and elapsed effects are omitted.
template <class Height>
bool readDefenseEffects(const nlohmann::json &effects, Height heightAt, std::vector<WorldEffect> &out,
                        const nlohmann::json *state=nullptr,double clock=0) {
    if (!effects.is_array())
        return false;
    // Validate before touching the destination or sampling terrain.
    for (const auto &row : effects) {
        if (!row.is_array() || (row.size() != 6 && row.size() != 9) || !row[0].is_string())
            return false;
        const auto &kind = row[0].get_ref<const std::string &>();
        if (row.size()==9 && (kind!="blessing" || !row[6].is_string() ||
            row[6].get_ref<const std::string &>().empty() || !row[7].is_number() || !row[8].is_number() ||
            !(row[7].get<double>()>=0 && row[7].get<double>()<=10) ||
            !(row[8].get<double>()>=0 && row[8].get<double>()<=1))) return false;
        if (kind != "shield" && kind != "growth" && kind != "multiply" && kind != "attack" &&
            kind != "blessing")
            return false;
        float values[5];
        for (int i = 0; i < 5; ++i) {
            if (!row[i + 1].is_number())
                return false;
            const double n = row[i + 1].get<double>();
            if (!std::isfinite(n) || std::abs(n) > double(std::numeric_limits<float>::max()))
                return false;
            values[i] = static_cast<float>(n);
            if (!std::isfinite(values[i]))
                return false;
        }
        if (values[2] <= 0 || values[2] > 100 || values[3] < 0 || values[4] <= 0)
            return false;
    }
    // Same visible limit as WorldRenderer. Keep the allocation across updates.
    constexpr size_t limit = WorldEffect::limit;
    out.reserve(WorldEffect::fitting(effects.size()));
    out.clear();
    std::vector<wild::roots::Point> plants;
    bool havePlants=false;
    for (const auto &row : effects) {
        // The last instant of a cycle can round up to its end in float.
        // Test expiry on the published clock, then keep the GPU phase in [0, duration).
        const double elapsed = row[4].get<double>(), end = row[5].get<double>();
        if (elapsed >= end)
            continue;
        const float duration = static_cast<float>(end);
        float age = static_cast<float>(elapsed);
        if (age >= duration)
            age = std::nextafter(duration, 0.f);
        const float x = row[1].get<float>(), z = row[2].get<float>(), y = heightAt(x, z);
        if (!std::isfinite(y))
            continue;
        out.push_back({row[0].get_ref<const std::string &>(), x, y, z, row[3].get<float>(), age, duration});
        if (row.size()==9) {
            auto &e=out.back();
            for (char c:row[6].get_ref<const std::string &>())
                if (c>='0' && c<='9') e.blessingSeed=(e.blessingSeed*10u+unsigned(c-'0'))%1000000u;
            e.blessingHeight=row[7].get<float>();
            e.blessingWeight=row[8].get<float>();
            if (state) {
                if (!havePlants && e.blessingHeight>0) {
                    plants=wild::roots::crops(*state);
                    havePlants=true;
                }
                e.roots=wild::roots::plan(row,plants,clock);
            }
        }
        if (out.size() == limit)
            break;
    }
    return true;
}
