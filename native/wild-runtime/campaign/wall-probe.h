#pragma once
#include <array>
#include <cstdint>
#include <vector>

namespace wild::campaign {
// A read-only hint, independent of the command stream, clock and save data.
struct WallProbe {
    using Point = std::array<float,2>;
    std::uint32_t gesture = 0, revision = 0;
    int material = 0;
    std::vector<Point> path;
    // Return 0 for a clear footprint, the first blocked edge (1-based),
    // or a negative value for a limit or an unavailable preview.
    static constexpr int unavailable = -1, budget = -2, tooLong = -3, delivery = -4;
};
// Stable codes for the optional wallIssue receipt. Existing consumers
// still get note="rejected"; prices are in whole spendable coins.
struct WallIssue {
    enum Reason { invalid=0, inactive=1, funds=2, overlap=3, crop=4, entrance=5,
                  water=6, terrain=7, passage=8, length=9, boundary=10, delivery=11 };
    int reason=invalid, cost=0, available=0;
};
}
