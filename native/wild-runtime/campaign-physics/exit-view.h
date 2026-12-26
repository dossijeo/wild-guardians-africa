#pragma once
#include "../motion/pose.h"
#include <json.hpp>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <limits>
#include <string>
#include <utility>
#include <vector>

namespace wild::campaign {
struct ExitView {
    std::string id, species;
    double at;
    std::vector<wild::motion::Transform> transforms;
};
inline bool decodeExits(const nlohmann::json &reply, const std::vector<std::uint8_t> &binary,
                        std::size_t &paletteBytes, std::vector<ExitView> &out) {
    try {
        if (!reply.is_object() || binary.size() > 4u * 1024u * 1024u || sizeof(double) != 8 ||
            !std::numeric_limits<double>::is_iec559)
            return false;
        auto owners = reply.find("impactOwners");
        if (owners == reply.end()) {
            paletteBytes = binary.size();
            out.clear();
            return true;
        }
        if (!owners->is_object())
            return false;
        auto exits = owners->find("exits");
        if (exits == owners->end()) {
            paletteBytes = binary.size();
            out.clear();
            return true;
        }
        if (!exits->is_array() || exits->size() > 256 || !owners->contains("rows") ||
            !owners->at("rows").is_array() || !reply.contains("actors") || !reply.at("actors").is_array() ||
            !reply.contains("elapsed") || !reply.at("elapsed").is_number())
            return false;
        const double elapsed = reply.at("elapsed").get<double>();
        if (!std::isfinite(elapsed) || elapsed < 0)
            return false;
        std::size_t bytes = 0;
        for (std::size_t i = 0; i < exits->size(); ++i) {
            const auto &e = exits->at(i);
            if (!e.is_object() || !e.at("id").is_string() || !e.at("species").is_string() ||
                !e.at("at").is_number() || !e.at("bones").is_number_integer())
                return false;
            const auto &id = e.at("id").get_ref<const std::string &>();
            const auto &species = e.at("species").get_ref<const std::string &>();
            if (id.size() < 8 || id.compare(0, 7, "animal-") || id[7] == '0' || species.empty())
                return false;
            for (std::size_t k = 7; k < id.size(); ++k)
                if (id[k] < '0' || id[k] > '9')
                    return false;
            const double at = e.at("at").get<double>();
            if (!std::isfinite(at) || at < 0 || at > elapsed)
                return false;
            const auto &b = e.at("bones");
            if ((!b.is_number_unsigned() && b.get<std::int64_t>() < 1) || b.get<std::uint64_t>() > 256)
                return false;
            const auto count = b.get<std::size_t>();
            if (!count)
                return false;
            for (std::size_t j = 0; j < i; ++j)
                if (exits->at(j).at("id") == id)
                    return false;
            for (const auto &row : owners->at("rows")) {
                if (!row.is_object() || !row.contains("id") || !row.at("id").is_string())
                    return false;
                if (row.at("id") == id)
                    return false;
            }
            std::size_t matches = 0;
            for (const auto &actor : reply.at("actors")) {
                if (actor.is_array() && !actor.empty() && actor.at(std::size_t{0}) == id)
                    return false;
                if (actor.is_object() && actor.contains("id") && actor.at("id") == id) {
                    if (!actor.contains("species") || !actor.at("species").is_string() ||
                        actor.at("species") != species)
                        return false;
                    ++matches;
                }
            }
            if (matches != 1)
                return false;
            bytes += (count + 2) * 10 * sizeof(double);
            if (bytes > binary.size())
                return false;
        }
        const std::size_t prefix = binary.size() - bytes;
        std::size_t offset = prefix;
        std::vector<ExitView> parsed;
        parsed.reserve(exits->size());
        for (const auto &e : *exits) {
            ExitView item{e.at("id").get<std::string>(),
                          e.at("species").get<std::string>(),
                          e.at("at").get<double>(),
                          {}};
            item.transforms.resize(e.at("bones").get<std::size_t>() + 2);
            for (auto &t : item.transforms)
                for (double &value : t.v) {
                    std::uint64_t bits = 0;
                    for (unsigned n = 0; n < 8; ++n)
                        bits |= std::uint64_t(binary[offset++]) << (8 * n);
                    std::memcpy(&value, &bits, sizeof(value));
                    if (!std::isfinite(value))
                        return false;
                }
            for (const auto &t : item.transforms) {
                const auto &v = t.v;
                const double norm = v[3] * v[3] + v[4] * v[4] + v[5] * v[5] + v[6] * v[6];
                if (std::abs(norm - 1.) > 1e-5 || v[7] <= 0 || v[8] <= 0 || v[9] <= 0)
                    return false;
            }
            parsed.push_back(std::move(item));
        }
        out = std::move(parsed);
        paletteBytes = prefix;
        return true;
    } catch (...) {
        return false;
    }
}
} // namespace wild::campaign
