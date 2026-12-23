#pragma once
#include "raid-profile.h"
#include "count-new.h"
#include <cmath>
#include <cstdint>
#include <limits>
#include <sstream>
#include <stdexcept>
#include <string>

namespace wild::animation {
inline void checkRaidProfile() {
    auto check = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    RaidProfile profile;
    RaidSample sample{};
    sample.seq = 1;
    sample.elapsed = 10.123456789;
    sample.rows = 7;
    sample.updates = 2;
    sample.steps = 3;
    sample.phase = motion::ImpactPhase::falling;
    sample.exiting = false;
    sample.decodeNs = 101;
    sample.updateNs = 202;
    sample.publishNs = 303;
    sample.acquireNs = 404;
    const auto calls = allocation_test::calls;
    auto bad = sample;
    bad.seq = 0;
    check(!profile.add(bad), "profile accepted zero sequence");
    bad = sample;
    bad.elapsed = std::numeric_limits<double>::quiet_NaN();
    check(!profile.add(bad), "profile accepted NaN time");
    bad.elapsed = -1.;
    check(!profile.add(bad), "profile accepted negative time");
    bad = sample;
    bad.phase = static_cast<motion::ImpactPhase>(999);
    check(!profile.add(bad), "profile accepted invalid phase");
    check(profile.add(sample), "profile rejected first sample");
    check(!profile.add(sample), "profile accepted duplicate sequence");
    bad = sample;
    bad.seq = 2;
    bad.elapsed = sample.elapsed - .01;
    check(!profile.add(bad), "profile accepted backwards time");
    for (unsigned i = 1; i < 256; ++i) {
        RaidSample row = sample;
        row.seq = i + 1;
        row.elapsed = sample.elapsed + double(i) / 8.;
        row.rows += i;
        row.exiting = (i % 2) != 0;
        row.phase = row.exiting ? motion::ImpactPhase::rising : motion::ImpactPhase::complete;
        row.decodeNs += i;
        check(profile.add(row), "profile valid sample rejected");
    }
    bad = sample;
    bad.seq = 257;
    bad.elapsed += 40.;
    check(!profile.add(bad), "profile exceeded capacity");
    check(allocation_test::calls == calls, "profile add allocated");
    std::ostringstream first;
    first.precision(7);
    first.setf(std::ios::scientific, std::ios::floatfield);
    const auto flags = first.flags();
    profile.report(first);
    check(first.precision() == 7 && first.flags() == flags, "report changed stream state");
    std::ostringstream second;
    second.precision(7);
    second.setf(std::ios::scientific, std::ios::floatfield);
    profile.report(second);
    check(first.str() == second.str(), "report is not independent");
    std::istringstream input(first.str());
    std::string line;
    unsigned count = 0;
    while (std::getline(input, line)) {
        check(line.rfind("RAID_COST seq=", 0) == 0, "invalid report line");
        std::istringstream fields(line);
        std::string prefix, seq, elapsed, rows, updates, steps, phase, exit, decode, update, publish, acquire;
        check(bool(fields >> prefix >> seq >> elapsed >> rows >> updates >> steps >> phase >> exit >>
                   decode >> update >> publish >> acquire),
              "missing report fields");
        std::string extra;
        check(!(fields >> extra), "unexpected report fields");
        check(seq == "seq=" + std::to_string(count + 1) && rows == "rows=" + std::to_string(7 + count) &&
                  updates == "updates=2" && steps == "steps=3" &&
                  phase == (count == 0  ? "phase=falling"
                            : count % 2 ? "phase=rising"
                                        : "phase=complete") &&
                  exit == (count % 2 ? "exit=1" : "exit=0") &&
                  decode == "decode_ns=" + std::to_string(101 + count) && update == "update_ns=202" &&
                  publish == "publish_ns=303" && acquire == "acquire_ns=404",
              "report sample differs");
        check(elapsed.rfind("elapsed=", 0) == 0 &&
                  std::abs(std::stod(elapsed.substr(8)) - (sample.elapsed + double(count) / 8.)) < 1e-6,
              "reported elapsed lacks precision");
        ++count;
    }
    check(count == 256, "report lost or added samples");
}
} // namespace wild::animation
