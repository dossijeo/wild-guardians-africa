#pragma once
#include <json.hpp>
#include <charconv>
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

namespace wild::motion {
struct ImpactOwner {
    std::string session, species, phase;
    std::uint64_t id = 0, seq = 0;
    double since = 0, at = 0, impactAt = 0;
    bool palette = false, hasHit = false;
};
enum class OwnerRead { invalid, absent, present };
// Validates the complete diagnostic publication before returning a selected row.
inline OwnerRead readImpactOwner(const nlohmann::json &view, std::uint64_t id, ImpactOwner &out) noexcept {
    try {
        if (!id || !view.is_object())
            return OwnerRead::invalid;
        const auto &time = view.at("elapsed"), &owners = view.at("impactOwners");
        if (!time.is_number() || !owners.is_object())
            return OwnerRead::invalid;
        const double elapsed = time.get<double>();
        if (!std::isfinite(elapsed) || elapsed < 0)
            return OwnerRead::invalid;
        const auto &session = owners.at("session").get_ref<const std::string &>();
        const auto &sequence = owners.at("seq"), &rows = owners.at("rows");
        if (session.empty() || !sequence.is_number_integer() || !rows.is_array())
            return OwnerRead::invalid;
        const double seqNumber = sequence.get<double>();
        if (!std::isfinite(seqNumber) || seqNumber < 1 || seqNumber > 9007199254740991.0 ||
            std::floor(seqNumber) != seqNumber)
            return OwnerRead::invalid;
        const auto seq = static_cast<std::uint64_t>(seqNumber);
        std::vector<std::uint64_t> seen;
        seen.reserve(rows.size());
        ImpactOwner selected{};
        bool found = false;
        for (const auto &row : rows) {
            if (!row.is_object())
                return OwnerRead::invalid;
            const auto &name = row.at("id").get_ref<const std::string &>();
            if (name.size() <= 7 || name.compare(0, 7, "animal-") != 0 || (name.size() > 8 && name[7] == '0'))
                return OwnerRead::invalid;
            std::uint64_t rowId = 0;
            const auto parsed = std::from_chars(name.data() + 7, name.data() + name.size(), rowId);
            if (parsed.ec != std::errc{} || parsed.ptr != name.data() + name.size() || !rowId)
                return OwnerRead::invalid;
            for (auto prior : seen)
                if (prior == rowId)
                    return OwnerRead::invalid;
            seen.push_back(rowId);
            const auto &species = row.at("species").get_ref<const std::string &>();
            const auto &phase = row.at("phase").get_ref<const std::string &>();
            const auto &sinceValue = row.at("since"), &atValue = row.at("at"), &cueValue = row.at("impactAt"),
                       &paletteValue = row.at("palette");
            if (species.empty() || phase.empty() || !sinceValue.is_number() || !paletteValue.is_boolean() ||
                !(atValue.is_null() || atValue.is_number()) || !(cueValue.is_null() || cueValue.is_number()))
                return OwnerRead::invalid;
            const double since = sinceValue.get<double>();
            if (!std::isfinite(since) || since < 0 || since > elapsed)
                return OwnerRead::invalid;
            const bool hasHit = !atValue.is_null();
            if (!hasHit && !cueValue.is_null())
                return OwnerRead::invalid;
            double at = 0, cue = 0;
            if (hasHit) {
                at = atValue.get<double>();
                cue = cueValue.is_null() ? at : cueValue.get<double>();
                if (!std::isfinite(at) || !std::isfinite(cue) || at < 0 || at > elapsed || cue < at)
                    return OwnerRead::invalid;
            }
            if (rowId == id) {
                selected = {session, species, phase, rowId, seq, since, at, cue, paletteValue.get<bool>(),
                            hasHit};
                found = true;
            }
        }
        if (!found)
            return OwnerRead::absent;
        out = std::move(selected);
        return OwnerRead::present;
    } catch (...) {
        return OwnerRead::invalid;
    }
}
} // namespace wild::motion
