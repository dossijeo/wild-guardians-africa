#pragma once
#include "../../motion/impact-sequence.h"
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <iomanip>
#include <limits>
#include <ostream>

namespace wild::animation {
struct RaidSample {
    std::uint64_t seq;
    double elapsed;
    unsigned rows, updates, steps;
    motion::ImpactPhase phase;
    bool exiting;
    std::uint64_t decodeNs, updateNs, publishNs, acquireNs;
};
class RaidProfile {
    std::array<RaidSample, 256> samples_{};
    std::size_t count_ = 0;
    static const char *phaseName(motion::ImpactPhase phase) noexcept {
        switch (phase) {
        case motion::ImpactPhase::empty:
            return "empty";
        case motion::ImpactPhase::falling:
            return "falling";
        case motion::ImpactPhase::rolling:
            return "rolling";
        case motion::ImpactPhase::rising:
            return "rising";
        case motion::ImpactPhase::generic:
            return "generic";
        case motion::ImpactPhase::complete:
            return "complete";
        default:
            return nullptr;
        }
    }

  public:
    bool add(const RaidSample &sample) noexcept {
        if (count_ == samples_.size() || !sample.seq || !std::isfinite(sample.elapsed) ||
            sample.elapsed < 0 || !sample.updates || !phaseName(sample.phase) ||
            (count_ &&
             (sample.seq <= samples_[count_ - 1].seq || sample.elapsed < samples_[count_ - 1].elapsed)))
            return false;
        samples_[count_++] = sample;
        return true;
    }
    void report(std::ostream &out) const {
        struct Restore {
            std::ostream &out;
            std::ios_base::fmtflags flags;
            std::streamsize precision, width;
            char fill;
            ~Restore() {
                out.flags(flags);
                out.precision(precision);
                out.width(width);
                out.fill(fill);
            }
        } restore{out, out.flags(), out.precision(), out.width(), out.fill()};
        out.flags(std::ios_base::dec | std::ios_base::skipws);
        out.precision(std::numeric_limits<double>::max_digits10);
        out.width(0);
        for (std::size_t i = 0; i < count_; ++i) {
            const auto &s = samples_[i];
            out << "RAID_COST seq=" << s.seq << " elapsed=" << s.elapsed << " rows=" << s.rows
                << " updates=" << s.updates << " steps=" << s.steps << " phase=" << phaseName(s.phase)
                << " exit=" << (s.exiting ? 1 : 0) << " decode_ns=" << s.decodeNs
                << " update_ns=" << s.updateNs << " publish_ns=" << s.publishNs
                << " acquire_ns=" << s.acquireNs << '\n';
        }
    }
};
} // namespace wild::animation
