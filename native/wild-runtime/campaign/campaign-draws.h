#pragma once
#include <cstdint>
#include <stdexcept>

namespace wild::campaign {
// The draw state belongs to the campaign and is part of every checkpoint.
// A candidate can be discarded before advancing the live state.
struct Draws {
    std::uint32_t state;
    double next() {
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        return state/4294967296.;
    }
    int index(int count) {
        if (count<=0) throw std::invalid_argument("Empty draw");
        return int(next()*count);
    }
};
} // namespace wild::campaign
