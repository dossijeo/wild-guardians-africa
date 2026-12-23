#pragma once
#include "raid-observations.h"
#include "../../motion/confirmed-impact.h"
#include "../../motion/animal-sampler.h"
#include "../../motion/palette-exchange.h"
#include "../../motion/exit-blend.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>

namespace wild::animation {
inline void checkRaidBatch(const motion::PaletteFrame &frame, const RaidAnimals &rows,
                           const motion::ConfirmedImpact *active, double elapsed,
                           motion::AnimalSampler &reference, Surface surface, void *context,
                           const motion::ExitBlend *transition = nullptr) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    require(frame.batch && frame.sequence && surface && std::isfinite(elapsed) && elapsed >= 0 &&
                rows.count <= rows.rows.size(),
            "Invalid raid batch input");
    const auto &batch = *frame.batch;
    const auto exitRow = transition ? transition->actorPalette() : motion::ActorPalette{};
    if (transition)
        require(exitRow.id && exitRow.data && exitRow.count && transition->species() == reference.species() &&
                    transition->elapsed() == elapsed,
                "Invalid exit transition identity, species or time");
    bool foundExit = false;
    const auto physical = active ? active->sequence().actorPalette() : motion::ActorPalette{};
    if (active)
        require(active->active() && physical.id && physical.data && physical.count && rows.targetTuple &&
                    !rows.targetOrdinary,
                "Invalid physical target");
    require(batch.size() == rows.count + (active ? 1 : 0), "Raid batch size mismatch");
    for (std::size_t i = 0; i < batch.size(); ++i) {
        require(batch.id(i) && batch.count(i) && batch.offset(i) <= batch.used() &&
                    batch.count(i) <= batch.used() - batch.offset(i) && batch.data(),
                "Invalid raid palette span");
        for (std::size_t j = 0; j < i; ++j)
            require(batch.id(i) != batch.id(j), "Duplicate raid palette id");
        for (double v : batch.origin(i))
            require(std::isfinite(v), "Nonfinite raid palette origin");
        for (std::size_t j = 0; j < batch.count(i); ++j)
            for (float v : batch.data()[batch.offset(i) + j].v)
                require(std::isfinite(v), "Nonfinite raid palette");
    }
    auto compare = [&](std::uint64_t id, const std::array<double, 3> &origin, const motion::JointMatrix *data,
                       std::size_t count) {
        require(id && data && count, "Missing reference palette");
        std::size_t i = 0;
        while (i < batch.size() && batch.id(i) != id)
            ++i;
        require(i < batch.size() && batch.count(i) == count, "Raid palette identity mismatch");
        const auto actualOrigin = batch.origin(i);
        for (double v : origin)
            require(std::isfinite(v), "Nonfinite reference origin");
        for (std::size_t j = 0; j < count; ++j)
            for (int k = 0; k < 16; ++k) {
                const bool translation = k >= 12 && k <= 14;
                const double expected = data[j].v[k] + (translation ? origin[k - 12] : 0.);
                const double actual =
                    batch.data()[batch.offset(i) + j].v[k] + (translation ? actualOrigin[k - 12] : 0.);
                require(std::isfinite(expected) && std::isfinite(actual) &&
                            std::abs(expected - actual) <= 2e-5,
                        "Raid world palette differs");
            }
    };
    for (std::size_t i = 0; i < rows.count; ++i) {
        const auto &row = rows.rows[i];
        require(row.species == reference.species() && (!active || row.state.id != physical.id),
                "Unexpected ordinary species or duplicate physical id");
        for (std::size_t j = 0; j < i; ++j)
            require(rows.rows[j].state.id != row.state.id, "Duplicate ordinary id");
        if (transition && row.state.id == exitRow.id) {
            require(!foundExit && row.species == transition->species(), "Exit row mismatch");
            foundExit = true;
            compare(exitRow.id, exitRow.origin, exitRow.data, exitRow.count);
            if (!transition->complete())
                continue;
        }
        require(reference.sample(row.state, elapsed, surface, context), "Independent ordinary sample failed");
        const auto expected = reference.actorPalette();
        require(expected.id == row.state.id, "Independent sample identity mismatch");
        compare(expected.id, expected.origin, expected.data, expected.count);
    }
    require(!transition || foundExit, "Exit actor absent from ordinary rows");
    if (active)
        compare(physical.id, physical.origin, physical.data, physical.count);
}
} // namespace wild::animation
