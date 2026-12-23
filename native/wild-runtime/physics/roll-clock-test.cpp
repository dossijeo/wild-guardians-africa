#include "roll-clock.h"
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>

using namespace wild::physics;
static void check(bool value, const char *why) {
    if (!value)
        throw std::runtime_error(why);
}
static void tick(RollClock &clock, double error, double speed, bool blocked = false) {
    check(clock.step(error, speed, blocked), "valid tick rejected");
}
int main() {
    try {
        RollClock clock;
        for (int i = 0; i < 8; ++i)
            tick(clock, .44, .64);
        check(clock.ticks() == 8 && clock.quiet() == 8 && clock.state() == RollState::running,
              "eight quiet ticks");
        tick(clock, .45, .64);
        check(clock.quiet() == 0 && clock.state() == RollState::running, "angle equality must interrupt");
        for (int i = 0; i < 8; ++i)
            tick(clock, .44, .64);
        tick(clock, .44, .65);
        check(clock.quiet() == 0, "speed equality must interrupt");
        for (int i = 0; i < 9; ++i)
            tick(clock, .44, .64);
        check(clock.quiet() == 9 && clock.state() == RollState::aligned, "nine quiet ticks");
        const auto terminalTicks = clock.ticks(), terminalQuiet = clock.quiet(),
                   terminalDelay = clock.delay();
        check(!clock.step(.1, 0, false) && clock.ticks() == terminalTicks && clock.quiet() == terminalQuiet &&
                  clock.delay() == terminalDelay && clock.state() == RollState::aligned,
              "terminal mutation");
        clock.reset();
        check(clock.state() == RollState::running && clock.ticks() == 0 && clock.quiet() == 0 &&
                  clock.delay() == 0,
              "reset");
        for (double invalid :
             {-1., std::numeric_limits<double>::quiet_NaN(), std::numeric_limits<double>::infinity()}) {
            check(!clock.step(invalid, 0, false) && clock.ticks() == 0 && clock.quiet() == 0 &&
                      clock.delay() == 0 && clock.state() == RollState::running,
                  "invalid error changed state");
            check(!clock.step(1, invalid, false) && clock.ticks() == 0 && clock.quiet() == 0 &&
                      clock.delay() == 0 && clock.state() == RollState::running,
                  "invalid speed changed state");
        }
        for (int i = 0; i < 209; ++i)
            tick(clock, 2., 1.);
        check(clock.state() == RollState::running && clock.ticks() == 209, "early timeout");
        tick(clock, 2., 1.);
        check(clock.state() == RollState::timeout && clock.ticks() == 210, "base timeout");
        check(!clock.step(2., 1., false) && clock.ticks() == 210, "timeout terminal mutation");

        clock.reset();
        for (int i = 0; i < 203; ++i)
            tick(clock, 2., 1., true);
        check(clock.delay() == 0, "contact bonus started early");
        tick(clock, 2., 1., true);
        check(clock.delay() == 1, "contact bonus not started");
        for (int i = 204; i < 359; ++i)
            tick(clock, 2., 1., true);
        check(clock.ticks() == 359 && clock.delay() == 150 && clock.state() == RollState::running,
              "contact bonus cap or premature timeout");
        tick(clock, 2., 1., true);
        check(clock.ticks() == 360 && clock.delay() == 150 && clock.state() == RollState::timeout,
              "contact deadline");

        clock.reset();
        for (int i = 1; i <= 299; ++i)
            tick(clock, 10. - .11 * ((i - 1) / 25), 1.);
        check(clock.ticks() == 299 && clock.state() == RollState::running, "progress grace ended early");
        tick(clock, 10. - .11 * (299 / 25), 1.);
        check(clock.ticks() == 300 && clock.state() == RollState::timeout, "progress absolute cap");

        clock.reset();
        for (int i = 1; i <= 449; ++i)
            tick(clock, 10. - .11 * ((i - 1) / 25), 1., true);
        check(clock.ticks() == 449 && clock.delay() == 150 && clock.state() == RollState::running,
              "combined grace ended early");
        tick(clock, 10. - .11 * (449 / 25), 1., true);
        check(clock.ticks() == 450 && clock.state() == RollState::timeout, "combined absolute cap");

        clock.reset();
        for (int i = 0; i < 201; ++i)
            tick(clock, 2., 1.);
        for (int i = 0; i < 9; ++i)
            tick(clock, .1, 0.);
        check(clock.ticks() == 210 && clock.state() == RollState::aligned, "alignment must win at timeout");
        std::cout << "RollClock boundaries passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "roll-clock-test: " << e.what() << '\n';
        return 1;
    }
}
