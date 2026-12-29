#pragma once
#include <algorithm>
#include <array>
#include <charconv>
#include <cmath>
#include <cstdint>
#include <limits>
#include <numeric>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::campaign::workforce {
// Slots in player commands and in the HUD. The simulation allocates the
// older profiles first, preserving the order used in campaign saves.
using Crew = std::array<int, 4>;
// Male and female shifts are the same for both age groups. Only the
// comparison host and standalone controls lack a campaign timetable.
using ShiftEnds = std::array<int, 2>;
inline constexpr ShiftEnds referenceShifts{250, 300};
inline constexpr std::int64_t invoicePeriod(ShiftEnds shifts) {
    if (shifts[0] <= 0 || shifts[1] <= 0) return 0;
    const auto period = std::lcm<std::int64_t>(shifts[0], shifts[1]);
    // The decimal boundary check below accumulates up to ten times the rate.
    return period <= std::numeric_limits<std::int64_t>::max() / std::numeric_limits<int>::max() / 10 ? period : 0;
}
inline constexpr Crew allocationOrder{2, 3, 0, 1};
inline constexpr std::array<const char *, 4> names{"youngMale", "youngFemale", "olderMale", "olderFemale"};

inline constexpr int minimumWage(int young,int older) { return std::min(young,older); }

struct Quote {
    int cost = 0;
    int count = 0;
    bool ended = false;
    bool payable(int balance) const { return count > 0 && !ended && cost <= balance; }
};

// Discount the whole invoice once. The common period is the least
// common multiple of the two shift durations.
// Only calculate decimal digits when rounding could change the last coin.
inline std::int64_t discount(double time, std::int64_t rate, std::int64_t period) {
    if (!rate || time == 0) return 0;
    const auto product = time * double(rate);
    const auto approx = std::int64_t(product / double(period));
    if (std::abs(std::remainder(product, double(period))) > 2 * product * std::numeric_limits<double>::epsilon())
        return approx;
    char text[48];
    auto result = std::to_chars(text, text + sizeof(text), time, std::chars_format::fixed);
    if (result.ec != std::errc{}) throw std::invalid_argument("Invalid shift time");
    auto point = std::find(text, result.ptr, '.');
    std::int64_t fraction = 0;
    if (point != result.ptr)
        for (auto p = result.ptr; p != point + 1;)
            fraction = (fraction + (*--p - '0') * rate) / 10;
    return (std::int64_t(time) * rate + fraction) / period;
}

inline Quote quote(const Crew &crew, int young, int older, double time, ShiftEnds shifts = referenceShifts) {
    const auto period = invoicePeriod(shifts);
    if (!period || !std::isfinite(time) || time < 0 || young < 0 || older < 0)
        throw std::invalid_argument("Invalid hiring conditions");
    Quote result;
    std::int64_t full = 0, rate = 0;
    for (unsigned i = 0; i < crew.size(); ++i) {
        if (crew[i] < 0 || crew[i] > 999) throw std::invalid_argument("Invalid worker count");
        result.count += crew[i];
        const auto end = shifts[i % 2];
        if (time >= end) {
            if (crew[i]) result.ended = true;
            continue;
        }
        const auto wage = std::int64_t(crew[i]) * (i < 2 ? young : older);
        full += wage;
        if (full > std::numeric_limits<int>::max()) throw std::overflow_error("Hiring cost out of range");
        rate += wage * (period / end);
    }
    result.cost = int(full - discount(time, rate, period));
    return result;
}

struct Center {
    std::string id;
    double created;
    unsigned plants;
};
struct Assignment {
    std::string center;
    Crew crew{};
};

// The remaining seats go to the largest remainders. Ties use the original
// order of centers. Integer products fit because a command has four slots
// of at most 999 workers and each weight is a 32-bit count.
template<class Weight>
inline std::vector<int> apportion(size_t size, int count, Weight weight) {
    std::vector<int> seats(size);
    if (size == 0 || count == 0) return seats;
    std::uint64_t total = 0;
    for (size_t i = 0; i < size; ++i) total += weight(i);
    if (!total) {
        for (size_t i = 0; i < size; ++i) seats[i] = int(count / size + (i < count % size));
        return seats;
    }
    struct Residue { size_t index; std::uint64_t value; };
    std::vector<Residue> residues;
    residues.reserve(size);
    int left = count;
    for (size_t i = 0; i < size; ++i) {
        const auto product = std::uint64_t(count) * weight(i);
        seats[i] = int(product / total);
        left -= seats[i];
        residues.push_back({i, product % total});
    }
    std::stable_sort(residues.begin(), residues.end(), [](auto a, auto b) { return a.value > b.value; });
    for (int i = 0; i < left; ++i) ++seats[residues[i].index];
    return seats;
}

// Only intact centers and living, unblessed crops participate. A village
// with no operational center keeps the new roster waiting at the entrance.
inline std::vector<Assignment> assign(std::vector<Center> centers, const Crew &crew) {
    int count = quote(crew, 0, 0, 0).count;
    if (centers.empty()) return {{std::string{}, crew}};
    for (const auto &c : centers)
        if (c.id.empty() || !std::isfinite(c.created)) throw std::invalid_argument("Invalid work center");
    std::sort(centers.begin(), centers.end(), [](const Center &a, const Center &b) {
        return a.created != b.created ? a.created < b.created : a.id < b.id;
    });
    const auto n = centers.size();
    std::vector<int> free(n);
    if (size_t(count) < n) {
        std::vector<size_t> order(n);
        for (size_t i = 0; i < n; ++i) order[i] = i;
        std::stable_sort(order.begin(), order.end(), [&](size_t a, size_t b) {
            return centers[a].plants > centers[b].plants;
        });
        for (int i = 0; i < count; ++i) free[order[i]] = 1;
    } else {
        free = apportion(n, count - int(n), [&](size_t i) { return centers[i].plants; });
        for (int &seats : free) ++seats;
    }
    std::vector<Assignment> result;
    result.reserve(n);
    for (const auto &c : centers) result.push_back({c.id, {}});
    for (int profile : allocationOrder) {
        const auto seats = apportion(n, crew[profile], [&](size_t i) { return free[i]; });
        for (size_t i = 0; i < n; ++i) {
            result[i].crew[profile] = seats[i];
            free[i] -= seats[i];
        }
    }
    return result;
}
} // namespace wild::campaign::workforce
