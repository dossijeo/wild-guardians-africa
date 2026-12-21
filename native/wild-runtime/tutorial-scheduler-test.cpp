#include "tutorial-scheduler.h"
#include <iostream>
#include <stdexcept>
#include <string>
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x)) {                                                                                          \
            std::cerr << "FAIL " << #x << " line=" << __LINE__ << '\n';                                      \
            return 1;                                                                                        \
        }                                                                                                    \
    } while (false)
using S = TutorialScheduler;
int main() {
    TutorialPresentation reading;
    TutorialFlow flow;
    S scheduler(19, reading, flow);
    TutorialView intro{"intro", "", "es", "Hola", true, true};
    scheduler.confirmed(intro);
    S::Inputs running;
    running.advance = true;
    int calls = 0;
    auto send = [&](const S::Decision &d, std::uint64_t id) {
        ++calls;
        return d.session == 19 && id > 0;
    };
    auto a = scheduler.choose(running);
    CHECK(a.kind == S::Kind::Advance);
    auto forged = a;
    forged.kind = S::Kind::Command;
    CHECK(scheduler.admit(forged, 1, send) == S::Admission::stale);
    CHECK(calls == 0);
    CHECK(scheduler.admit(a, 1, send) == S::Admission::accepted);
    CHECK(scheduler.choose(running).kind == S::Kind::None);
    CHECK(!scheduler.complete(19, 99, false, {}));
    CHECK(scheduler.complete(19, 1, false, {}));
    auto p = scheduler.choose(running);
    CHECK(p.kind == S::Kind::Present);
    CHECK(scheduler.admit(p, 2, send) == S::Admission::accepted);
    CHECK(scheduler.complete(19, 2, false, {}));
    CHECK(scheduler.admit(p, 3, send) == S::Admission::stale);
    CHECK(calls == 2);
    auto a2 = scheduler.choose(running);
    CHECK(a2.kind == S::Kind::Advance);
    CHECK(scheduler.admit(a2, 3, send) == S::Admission::accepted);
    CHECK(scheduler.complete(19, 3, false, {}));
    auto u = scheduler.choose(running);
    CHECK(u.kind == S::Kind::Update);
    CHECK(scheduler.admit(u, 4, send) == S::Admission::accepted);
    CHECK(scheduler.complete(19, 4, false, {}));
    CHECK(calls == 4);
    auto reused = scheduler.choose(running);
    CHECK(scheduler.admit(reused, 4, send) == S::Admission::stale);
    CHECK(calls == 4);
    running.userPaused = true;
    CHECK(scheduler.choose(running).kind == S::Kind::None);
    running.userPaused = false;
    running.authorityPaused = true;
    CHECK(scheduler.choose(running).kind == S::Kind::None);
    running.authorityPaused = false;
    CHECK(scheduler.choose(running).kind == S::Kind::Advance);
    // Rejected admission is safe to retry; change of confirmed reading cancels old ticket.
    auto old = reading.dismiss(false);
    CHECK(old && scheduler.queue(*old));
    auto plan = scheduler.choose(running);
    CHECK(plan.kind == S::Kind::Dismiss);
    CHECK(scheduler.admit(plan, 5, [](const auto &, auto) { return false; }) == S::Admission::notAccepted);
    CHECK(reading.waiting());
    S::Inputs hiring;
    hiring.hiring = true;
    hiring.command = true;
    hiring.hiringCommand = true;
    hiring.advance = true;
    auto hire = scheduler.choose(hiring);
    CHECK(hire.kind == S::Kind::Command);
    CHECK(scheduler.admit(hire, 6, send) == S::Admission::accepted);
    TutorialView next{"work", "", "es", "Trabajan", true, false};
    CHECK(scheduler.complete(19, 6, true, next));
    CHECK(!reading.waiting() && reading.view()->id == "work");
    CHECK(scheduler.admit(plan, 5, send) == S::Admission::stale);
    // An accepted old ticket never closes a newer reading; only its own reply resolves it.
    auto ticket = reading.dismiss(false);
    CHECK(ticket && scheduler.queue(*ticket));
    auto d = scheduler.choose(running);
    CHECK(d.kind == S::Kind::Dismiss);
    CHECK(scheduler.admit(d, 7, send) == S::Admission::accepted);
    TutorialView later{"plant", "", "es", "Siembra", true, false};
    scheduler.confirmed(later);
    CHECK(reading.waiting());
    CHECK(!scheduler.complete(20, 7, false, {}));
    CHECK(scheduler.complete(19, 7, true, later));
    CHECK(!reading.waiting() && reading.view()->id == "plant");
    // A skip loses admission when authority revokes permission for the same id.
    TutorialView skippable{"intro", "", "en", "Intro", true, true};
    scheduler.confirmed(skippable);
    auto skip = reading.dismiss(false, true);
    CHECK(skip && scheduler.queue(*skip));
    auto obsolete = scheduler.choose(running);
    skippable.canSkip = false;
    scheduler.confirmed(skippable);
    CHECK(!reading.waiting());
    CHECK(scheduler.admit(obsolete, 8, send) == S::Admission::stale);
    // Uncertain sender does not trigger a retry or fabricate an acknowledgement.
    auto current = reading.dismiss(false);
    CHECK(current && scheduler.queue(*current));
    auto uncertain = scheduler.choose(running);
    CHECK(scheduler.admit(uncertain, 9, [](const auto &, auto) -> bool {
        throw std::runtime_error("unknown");
    }) == S::Admission::unknown);
    CHECK(scheduler.uncertain());
    CHECK(scheduler.choose(running).kind == S::Kind::None);
    CHECK(reading.waiting());
    CHECK(!scheduler.complete(19, 9, false, {}));
    std::cout << "tutorial scheduler fairness, identity and pause checks passed\n";
    return 0;
}
