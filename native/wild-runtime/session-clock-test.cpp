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
    // One hour measured by monotonic timestamps, with genuine partial
    // receipts. Every tick belongs either to the authority or to the clock.
    for (int hz : {30,60,90,120,144}) {
        SessionClock r;
        std::int64_t spent=0, previous=0;
        int stops=0;
        for (std::int64_t i=1;i<=3600*hz;++i) {
            const auto now=i*1'000'000'000/hz;
            r.frame(double(now-previous)/1e9);
            previous=now;
            const auto packet=r.take();
            if (packet.kind==K::None) continue;
            const auto next=140'000LL+stops*10'000'123LL;
            const auto used=std::min<std::int64_t>(packet.micros,next-spent);
            r.confirmMicros(used);
            spent+=used;
            if (spent==next) {
                ++stops;
                assert(r.boundaryBlocked()==(used<packet.micros));
                r.setPaused(true);
                r.frame(.25);
                assert(r.take().kind==K::None);
                r.setPaused(false);
                r.resumeBoundary();
            }
        }
        assert(stops==360 && spent+r.backlogMicros()==3'600'000'000LL);
        assert(r.backlog()==wild::simtime::seconds(r.backlogMicros()));
        std::cout << "Hz=" << hz << " applied_us=" << spent << " pending_us=" << r.backlogMicros() << '\n';
    }
    // A speed change scales the next sample only. Restored fractional
    // debt, in-flight packets and a legacy partial receipt keep their value.
    {
        SessionClock r;
        r.setPaused(true);
        assert(r.restorePausedBoundary(.00000037525));
        r.frame(20.);
        r.resumeBoundary();
        r.setPaused(false);
        r.setSpeed(2);
        r.frame(.016000101);
        const auto first=r.take();
        assert(first.micros==32'000);
        r.setSpeed(5);
        r.frame(.008000084);
        r.completeAdvance(.0319999995);
        assert(r.boundaryBlocked() && r.take().kind==K::None);
        r.setPaused(true);
        r.frame(.75);
        r.setSpeed(1);
        r.setPaused(false);
        r.resumeBoundary();
        r.frame(.000000003);
        const auto second=r.take();
        assert(second.micros==40'001);
        r.confirmMicros(second.micros);
        assert(std::abs(r.backlog()-.00000000075)<1e-15);
    }
    {
        SessionClock r;
        r.setPaused(true);
        for (auto i=wild::simtime::limit-128;i<=wild::simtime::limit;++i) {
            const double value=wild::simtime::seconds(i);
            assert(wild::simtime::ticks(value)==i);
            SessionClock restored;
            restored.setPaused(true);
            assert(restored.restorePausedBoundary(value) && restored.backlogMicros()==i);
        }
        const double maxSeconds=wild::simtime::seconds(wild::simtime::limit);
        assert(!r.restorePausedBoundary(std::nextafter(maxSeconds,std::numeric_limits<double>::infinity())));
        assert(r.restorePausedBoundary(maxSeconds));
        r.resumeBoundary();
        r.setPaused(false);
        r.frame(0);
        const auto packet=r.take();
        assert(packet.micros==SessionClock::maxAdvance);
        bool rejected=false;
        try { r.frame(.000001); } catch (const std::overflow_error &) { rejected=true; }
        assert(rejected);
        r.confirmMicros(0);
        assert(r.backlogMicros()==wild::simtime::limit);
    }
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
            assert(!clock.boundaryBlocked() && clock.backlog() > 0 && clock.backlog() + boundary == input);
            clock.setPaused(true);
            clock.frame(1);
            assert(clock.take().kind == K::None && clock.backlog() > 0 && clock.backlog() + boundary == input);
            clock.setPaused(false);
            clock.frame(.035);
            assert(clock.take().micros == 35'000 && clock.backlog() > 0 && clock.backlog() + boundary == input);
            clock.confirmMicros(35'000);
            clock.frame(.035001 - (input - boundary) + 1e-12);
            assert(clock.take().micros == 35'001 && clock.backlog() < 2e-12);
        }
        for (const double input : {std::nextafter(boundary, 0.), boundary + 2e-9}) {
            SessionClock clock;
            clock.frame(input);
            const auto packet=clock.take();
            assert(packet.seconds <= input && std::abs(packet.seconds + clock.backlog() - input)<1e-15);
            clock.completeAdvance(std::nextafter(packet.seconds, 0.));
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
