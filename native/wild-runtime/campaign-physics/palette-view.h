#pragma once
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <limits>
#include <string>
#include <utility>
#include <vector>

namespace wild::campaign {
struct PaletteView {
    std::string id, species;
    double origin[3]{};
    std::vector<float> bones;
};

// WGP1 bytes are little-endian IEEE-754 regardless of the host byte order.
// Output is replaced only after the entire publication validates.
inline bool decodePalettes(const nlohmann::json &reply, const std::vector<std::uint8_t> &binary,
                           std::size_t paletteBytes, std::vector<PaletteView> &out) {
    try {
        if (!reply.is_object() || paletteBytes > binary.size() || binary.size() > 4u * 1024u * 1024u ||
            sizeof(float) != 4 || sizeof(double) != 8 || !std::numeric_limits<float>::is_iec559 ||
            !std::numeric_limits<double>::is_iec559)
            return false;
        const auto owners = reply.find("impactOwners");
        if (owners == reply.end()) {
            if (paletteBytes != 0)
                return false;
            out.clear();
            return true;
        }
        if (!owners->is_object() || !owners->contains("rows") || !owners->at("rows").is_array() ||
            !reply.contains("actors") || !reply.at("actors").is_array())
            return false;
        const auto &rows = owners->at("rows"), &actors = reply.at("actors");
        if (rows.size() > 256 || rows.size() > actors.size())
            return false;
        if (rows.empty()) {
            if (paletteBytes != 0)
                return false;
            out.clear();
            return true;
        }
        std::vector<PaletteView> parsed;
        parsed.reserve(rows.size());
        std::size_t offset = 0;
        const std::uint16_t one = 1;
        const bool littleEndian = *reinterpret_cast<const unsigned char *>(&one) == 1;
        auto decode = [&](auto *out, std::size_t count) {
            const auto width = sizeof(*out);
            std::memcpy(out, binary.data() + offset, width * count);
            offset += width * count;
            for (std::size_t i = 0; i < count; ++i) {
                if (!littleEndian) {
                    auto *p = reinterpret_cast<unsigned char *>(out + i);
                    std::reverse(p, p + width);
                }
                if (!std::isfinite(out[i]))
                    return false;
            }
            return true;
        };
        for (std::size_t index = 0; index < rows.size(); ++index) {
            const auto &row = rows[index];
            if (!row.is_object() || !row.at("id").is_string() || !row.at("species").is_string() ||
                !row.at("palette").is_boolean() || row.at("palette").get<bool>())
                return false;
            const auto &id = row.at("id").get_ref<const std::string &>();
            const auto &species = row.at("species").get_ref<const std::string &>();
            if (id.empty() || species.empty())
                return false;
            for (std::size_t prior = 0; prior < index; ++prior)
                if (rows[prior].at("id") == id)
                    return false;
            std::size_t matches = 0;
            for (const auto &actor : actors) {
                const nlohmann::json *actorId = nullptr, *actorSpecies = nullptr;
                if (actor.is_array() && !actor.empty()) {
                    actorId = &actor.at(std::size_t(0));
                    if (actor.size() >= 2)
                        actorSpecies = &actor.at(std::size_t(1));
                }
                if (actorId && actorId->is_string() && *actorId == id) {
                    if (!actorSpecies || !actorSpecies->is_string() || *actorSpecies != species)
                        return false;
                    ++matches;
                }
            }
            if (matches != 1)
                return false;
            const auto &jointsValue = row.at("joints");
            if (!jointsValue.is_number_integer())
                return false;
            std::uint64_t joints = 0;
            if (jointsValue.is_number_unsigned())
                joints = jointsValue.get<std::uint64_t>();
            else {
                const auto n = jointsValue.get<std::int64_t>();
                if (n < 0)
                    return false;
                joints = static_cast<std::uint64_t>(n);
            }
            if (joints > 256)
                return false;
            if (!joints)
                continue;
            const std::size_t floats = static_cast<std::size_t>(joints) * 16;
            if (offset > paletteBytes || paletteBytes - offset < 24 + floats * 4)
                return false;
            PaletteView view;
            view.id = id;
            view.species = species;
            view.bones.resize(floats);
            if (!decode(view.origin, 3) || !decode(view.bones.data(), floats))
                return false;
            parsed.push_back(std::move(view));
        }
        if (offset != paletteBytes)
            return false;
        out.swap(parsed);
        return true;
    } catch (...) {
        return false;
    }
}
} // namespace wild::campaign
