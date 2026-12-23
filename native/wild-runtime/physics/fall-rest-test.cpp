#include "fall-rest.h"
#include <cmath>
#include <cstdint>
#include <iostream>
#include <limits>
#include <stdexcept>

using namespace wild::physics;
static void check(bool value, const char *why) {
    if (!value)
        throw std::runtime_error(why);
}
static void steps(FallRest &rest, const Bodies &bodies, unsigned n) {
    for (unsigned i = 0; i < n; ++i)
        check(rest.step(bodies), "valid step rejected");
}
int main() {
    try {
        Bodies still{};
        FallRest rest;
        steps(rest, still, 36);
        check(rest.ticks() == 36 && rest.quietTicks() == 36 && !rest.settled() &&
                  rest.reason() == RollReason::none,
              "tick 36 boundary");
        steps(rest, still, 1);
        check(rest.ticks() == 37 && rest.settled() && rest.reason() == RollReason::none,
              "tick 37 settlement");
        steps(rest, still, 18);
        check(rest.ticks() == 55 && rest.reason() == RollReason::none, "tick 55 boundary");
        steps(rest, still, 1);
        check(rest.ticks() == 56 && rest.reason() == RollReason::settled, "tick 56 reason");
        steps(rest, still, 1);
        check(rest.ticks() == 57 && rest.reason() == RollReason::settled, "reason froze clock");

        Bodies moving{};
        moving.back().linear = {.28, 0., 0.};
        rest.reset();
        steps(rest, moving, 300);
        check(rest.ticks() == 300 && rest.quietTicks() == 0 && !rest.settled() &&
                  rest.reason() == RollReason::none && rest.speed() == .28,
              "threshold or tick 300");
        steps(rest, moving, 1);
        check(rest.ticks() == 301 && rest.reason() == RollReason::timeout, "timeout tick 301");
        steps(rest, moving, 1);
        check(rest.ticks() == 302, "timeout froze clock");

        rest.reset();
        Bodies vector{};
        vector.back().linear = {.06, .08, 0.};
        vector.back().angular = {0., 3., 4.};
        check(rest.step(vector) && std::abs(rest.speed() - .7) < 1e-12 && rest.quietTicks() == 0,
              "vector norms or last body ignored");
        vector.back().linear = {0., 0., 0.};
        vector.back().angular = {0., 0., 0.};
        steps(rest, vector, 36);
        check(rest.ticks() == 37 && rest.settled(), "settlement after movement");
        vector.back().linear = {.29, 0., 0.};
        check(rest.step(vector) && !rest.settled() && rest.quietTicks() == 0 &&
                  rest.reason() == RollReason::none,
              "impulse did not disrupt settlement");
        vector.back().linear = {0., 0., 0.};
        steps(rest, vector, 15);
        check(!rest.settled(), "quiet boundary 15");
        steps(rest, vector, 1);
        check(rest.settled() && rest.reason() == RollReason::none, "settlement did not restart");

        const auto ticks = rest.ticks(), quiet = rest.quietTicks();
        const auto speed = rest.speed();
        const auto settled = rest.settled();
        const auto reason = rest.reason();
        vector.back().angular[2] = std::numeric_limits<double>::quiet_NaN();
        check(!rest.step(vector) && rest.ticks() == ticks && rest.quietTicks() == quiet &&
                  rest.speed() == speed && rest.settled() == settled && rest.reason() == reason,
              "invalid input changed state");
        vector.back().angular[2] = std::numeric_limits<double>::infinity();
        check(!rest.step(vector) && rest.ticks() == ticks && rest.quietTicks() == quiet &&
                  rest.speed() == speed && rest.settled() == settled && rest.reason() == reason,
              "infinite input changed state");
        rest.reset();
        check(rest.ticks() == 0 && rest.quietTicks() == 0 && rest.speed() == 0 && !rest.settled() &&
                  rest.reason() == RollReason::none,
              "reset state");

        // The nineteenth tick after settlement coincides with timeout at 301.
        moving.back().linear = {.29, 0., 0.};
        steps(rest, moving, 266);
        steps(rest, still, 35);
        check(rest.ticks() == 301 && rest.reason() == RollReason::settled,
              "settled must win over simultaneous timeout");
        std::cout << "FallRest boundaries passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "fall-rest-test: " << e.what() << '\n';
        return 1;
    }
}
