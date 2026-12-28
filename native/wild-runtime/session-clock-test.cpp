#ifdef NDEBUG
#undef NDEBUG
#endif
#include "session-clock.h"
#include <cassert>
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>
using K = SessionClock::Kind;
static bool near(double a, double b) { return std::abs(a-b) < 1e-10; }
static double drain(SessionClock& c, int& packets) {
    double sent=0;
    while(c.backlog() >= SessionClock::kMinAdvance) {
        c.frame(0);
        const auto r=c.take();assert(r.kind==K::Advance && r.seconds<=.15);
        assert(c.take().kind==K::None); // One in-flight and one per frame.
        sent+=r.seconds;++packets;c.completeAdvance(r.seconds);
        assert(c.take().kind==K::None); // Completion does not grant another turn.
    }
    return sent;
}
int main() {
    // Real Edge day-nine frame. A retry restores the original interval,
    // and a short receipt for the reduced packet still blocks the clock.
    {
        constexpr double input = .1400000000372529;
        SessionClock edge;
        edge.frame(input);
        assert(edge.take().seconds == .14);
        edge.markUnknown();
        edge.resolveNotExecuted();
        assert(edge.backlog() == input);
        edge.frame(0);
        assert(edge.take().seconds == .14);
        const double applied = std::nextafter(.14, 0.);
        edge.completeAdvance(applied);
        assert(edge.boundaryBlocked() && edge.backlog() == input - applied);
    }
    // Preserve unconsumable tails across pause and the next frame.
    for (unsigned ticks = 2; ticks <= 7; ++ticks) {
        const double boundary = ticks / 50.;
        for (const double input : {std::nextafter(boundary, 1.), std::nextafter(std::nextafter(boundary, 1.), 1.),
                                   boundary + 2e-11, boundary + 5e-10, boundary + 1e-9}) {
            SessionClock clock;
            clock.frame(input);
            auto packet = clock.take();
            assert(packet.kind == K::Advance && packet.seconds == boundary);
            clock.completeAdvance(boundary);
            assert(!clock.boundaryBlocked() && clock.backlog() == input - boundary);
            clock.setPaused(true);
            clock.frame(1);
            assert(clock.take().kind == K::None && clock.backlog() == input - boundary);
            clock.setPaused(false);
            clock.frame(.035);
            assert(clock.take().seconds == .035 + (input - boundary));
        }
        for (const double input : {std::nextafter(boundary, 0.), boundary + 2e-9}) {
            SessionClock clock;
            clock.frame(input);
            assert(clock.take().seconds == input);
            clock.completeAdvance(std::nextafter(input, 0.));
            assert(clock.boundaryBlocked() && clock.backlog() > 0);
        }
    }
    {
        SessionClock r;
        assert(!r.restorePausedBoundary(.05));
        r.setPaused(true);
        assert(!r.restorePausedBoundary(-.1));
        assert(!r.restorePausedBoundary(std::numeric_limits<double>::quiet_NaN()));
        assert(!r.restorePausedBoundary(std::numeric_limits<double>::infinity()));
        assert(r.restorePausedBoundary(.05) && !r.restorePausedBoundary(.05));
        r.setSpeed(5);
        r.frame(0);
        assert(r.paused() && r.boundaryBlocked() && near(r.backlog(), .05));
        assert(r.take().kind == K::None);
        r.setPaused(false);
        r.frame(0);
        assert(r.take().kind == K::None && near(r.backlog(), .05));
        r.resumeBoundary();
        auto x = r.take();
        assert(x.kind == K::Advance && near(x.seconds, .05));
        r.completeAdvance(x.seconds);
        assert(r.backlog() == 0 && !r.pending());
    }
    {
        SessionClock r;
        r.setPaused(true);
        r.frame(0);
        assert(!r.restorePausedBoundary(.05));
    }
    {
        SessionClock r;
        r.setPaused(true);
        assert(r.queueCommand());
        assert(!r.restorePausedBoundary(.05));
    }
    {
        SessionClock r;
        r.setPaused(true);
        assert(r.restorePausedBoundary(0) && r.boundaryBlocked());
    }
    for (int speed : {1,2,5}) for(double delta : {.25,1.0}) {
        SessionClock c;c.setSpeed(speed);c.frame(delta);
        assert(near(c.backlog(),delta*speed));int n=0;double sent=drain(c,n);
        assert(near(sent+c.backlog(),delta*speed));assert(n>=1 && n<=34);
        std::cout << "stall=" << delta << " speed=" << speed << " packets=" << n << " sent=" << sent << " remainder=" << c.backlog() << '\n';
    }
    SessionClock c;c.frame(.1);c.setSpeed(5);c.frame(.1);assert(near(c.backlog(),.6));
    auto a=c.take();assert(a.kind==K::Advance&&near(a.seconds,.15));
    c.frame(.2);assert(near(c.backlog(),1.45));assert(c.queueCommand());assert(!c.queueCommand());
    assert(c.take().kind==K::None);c.completeAdvance(a.seconds);
    auto command=c.take();assert(command.kind==K::Command);assert(c.take().kind==K::None);
    c.setPaused(true);c.frame(1);const double held=c.backlog();c.completeCommand();
    assert(c.take().kind==K::None);assert(near(c.backlog(),held));
    assert(c.queueCommand());assert(c.take().kind==K::Command);c.completeCommand();
    c.frame(0);assert(c.take().kind==K::None);c.setPaused(false);c.frame(0);
    a=c.take();assert(a.kind==K::Advance);double before=c.backlog();c.completeAdvance(.05);
    assert(c.boundaryBlocked()&&near(c.backlog(),before+a.seconds-.05));c.frame(0);assert(c.take().kind==K::None);
    c.resumeBoundary();a=c.take();assert(a.kind==K::Advance);before=c.backlog();c.markUnknown();
    c.frame(0);assert(c.take().kind==K::None&&c.pending()&&c.faulted());c.resolveNotExecuted();
    assert(near(c.backlog(),before+a.seconds));a=c.take();assert(a.kind==K::Advance);c.completeAdvance(a.seconds);
    c.frame(0);a=c.take();assert(a.kind==K::Advance);before=c.backlog();
    bool invalidApplied=false;try{c.completeAdvance(a.seconds+.01);}catch(const std::invalid_argument&){invalidApplied=true;}
    assert(invalidApplied&&c.pending());c.completeAdvance(0);assert(near(c.backlog(),before+a.seconds));
    c.frame(0);assert(c.take().kind==K::None);assert(c.queueCommand());assert(c.take().kind==K::Command);c.completeCommand();
    bool bad=false;try{c.setSpeed(3);}catch(const std::invalid_argument&){bad=true;}assert(bad);
    bad=false;try{c.frame(-1);}catch(const std::invalid_argument&){bad=true;}assert(bad);
    std::cout << "PASS speed, stalls, one per frame, priority, pause, failure and backlog\n";
}
