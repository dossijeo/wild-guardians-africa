#pragma once
#include "../world-frame.h"
#include "../motion/live-animal.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <limits>
#include <string>
#include <vector>
namespace wild::webgpu {
inline constexpr const char *actorNames[] = {
    "youngMale", "youngFemale", "olderMale", "olderFemale", "buffalo", "hyena", "lion", "rhino", "warthog"};
inline int actorIndex(const std::string &model) {
    for (int i = 0; i < 9; i++)
        if (model == actorNames[i])
            return i;
    return -1;
}
struct ActorView {
    std::vector<WorldActor> actors, next;
    std::vector<size_t> order;
    template <class Height> bool build(const nlohmann::json &rows, double elapsed, Height heightAt) {
        try {
            if (!rows.is_array() || !std::isfinite(elapsed) || elapsed < 0)
                return false;
            if (rows.size() > 10000)
                return false;
            next.clear();
            next.reserve(rows.size());
            for (const auto &row : rows) {
                WorldActor a;
                if (row.is_object()) {
                    if (!wild::motion::decodeLiveAnimal(row, elapsed, a))
                        return false;
                } else if (row.is_array() && row.size() >= 7) {
                    if (!row[0].is_string() || !row[1].is_string() || !row[2].is_string())
                        return false;
                    a.id = row[0].get<std::string>();
                    a.model = row[1].get<std::string>();
                    a.clip = row[2].get<std::string>();
                    for (int i = 3; i <= 6; i++)
                        if (!row[i].is_number() || !std::isfinite(row[i].get<double>()) ||
                            std::abs(row[i].get<double>()) > std::numeric_limits<float>::max())
                            return false;
                    a.x = row[3].get<float>();
                    a.z = row[4].get<float>();
                    a.yaw = row[5].get<float>();
                    a.time = row[6].get<float>();
                    if (row.size() > 7) {
                        if (!row[7].is_number())
                            return false;
                        a.recoveryExit = row[7].get<float>();
                        if (!std::isfinite(a.recoveryExit) || a.recoveryExit < 0 || a.recoveryExit > 1)
                            return false;
                    }
                    if (a.id.rfind("worker-", 0) == 0) {
                        std::string person = a.id;
                        if (row.size() > 8 && row[8].is_string())
                            person = row[8].get<std::string>();
                        uint32_t h = 2166136261u;
                        for (unsigned char c : person)
                            h = (h ^ c) * 16777619u;
                        h = (h ^ (h >> 16)) * 0x7feb352du;
                        h = (h ^ (h >> 15)) * 0x846ca68bu;
                        a.faceTraits = std::max(1u, h ^ (h >> 16));
                        if (row.size() > 9) {
                            if (!row[9].is_number_unsigned())
                                return false;
                            a.temperament = row[9].get<uint32_t>();
                        }
                    }
                } else
                    return false;
                if (a.id.empty() || a.clip.empty() || actorIndex(a.model) < 0)
                    return false;
                a.y = heightAt(a.x, a.z) + .025f;
                if (!std::isfinite(a.y))
                    continue;
                next.push_back(std::move(a));
            }
            order.resize(next.size());
            for (size_t i = 0; i < order.size(); ++i)
                order[i] = i;
            std::sort(order.begin(), order.end(),
                      [&](size_t a, size_t b) { return next[a].id < next[b].id; });
            for (size_t i = 1; i < order.size(); ++i)
                if (next[order[i]].id == next[order[i - 1]].id)
                    return false;
            actors.swap(next);
            return true;
        } catch (...) {
            return false;
        }
    }
};
} // namespace wild::webgpu
