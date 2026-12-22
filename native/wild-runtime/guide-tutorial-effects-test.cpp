#include "guide-tutorial-effects-consumer.h"
#include <iostream>
#include <stdexcept>
using Q = ResponseEffects;
using J = Q::Json;
using C = GuideTutorialEffectsConsumer;
void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
struct FakeThread {
    bool command(uint64_t, const J &) { return true; }
};
void scenario(const std::string &lang) {
    Q queue(1, 8192);
    check(queue.begin(7), "queue begin");
    TutorialPresentation reading;
    TutorialFlow flow;
    C c(7, lang, reading, flow);
    int writes = 0, attempts = 0;
    bool fail = true;
    auto persist = [&](uint64_t session, uint64_t seq, const std::vector<std::string> &records) {
        ++attempts;
        check(session == 7 && seq == 1 && records.size() == 1, "profile identity");
        if (fail)
            return false;
        ++writes;
        return true;
    };
    J intro = {{"hiring", true},
               {"pauses", J::array({"hiring"})},
               {"cues", J::array({"sound"})},
               {"tutorial",
                {{"presentation",
                  {{"id", "basic.work"}, {"text", lang == "es" ? "Trabajan" : "Working"}, {"reading", true}}},
                 {"hiringNarration",
                  {{"id", "basic.hiring"}, {"text", lang == "es" ? "Contrata" : "Hire"}, {"reading", true}}},
                 {"profileRecords", J::array({"intro"})}}}};
    check(queue.submit(7, 1, "cmd:1", "plant", intro) == Q::Status::accepted, "submit");
    auto b = queue.take();
    check(bool(b), "take");
    check(c.adopt(std::move(*b)), "adopt");
    check(c.apply(persist).status == C::Status::retryProfile, "profile failed");
    check(!reading.view() && writes == 0, "failure preserved");
    check(queue.submit(7, 2, "cmd:2", "tutorialGuide", J{{"guide", J::object()}}) == Q::Status::full,
          "backpressure");
    Q::Batch impostor{7, "other", "save", 2, J::array(), 0};
    check(!c.adopt(std::move(impostor)) && impostor.requestId == "other",
          "replacement rejected without move");
    fail = false;
    check(c.apply(persist).status == C::Status::ready, "retry works");
    check(reading.view() && reading.view()->id == "basic.hiring" &&
              reading.view()->text == (lang == "es" ? "Contrata" : "Hire"),
          "hiring narrative");
    check(writes == 1 && attempts == 2, "profile once");
    check(c.apply(persist).status == C::Status::ready && writes == 1 && attempts == 2, "repeat no effects");
    check(!c.released(7, 99), "incorrect release");
    check(queue.ack(7, 1) && c.released(7, 1), "host ack");
    FakeThread thread;
    c.guide().setTool("center");
    check(c.guide().offer(thread, 2) == GuideEffectsConsumer::Offer::admitted, "guide offered");
    c.guide().setTool("plant");
    J guide = {{"toolKind", "center"}, {"sequence", 1}, {"target", nullptr}};
    check(queue.submit(7, 2, "cmd:2", "tutorialGuide", J{{"guide", guide}}) == Q::Status::accepted,
          "guide submit");
    b = queue.take();
    check(b && c.adopt(std::move(*b)), "adopt guide");
    auto result = c.apply(persist);
    check(result.status == C::Status::ready && result.guide == GuideEffectsConsumer::Apply::stale &&
              !c.guide().target(),
          "stale guide");
    check(reading.view() && reading.view()->id == "basic.hiring", "guide leaves hiring");
    check(queue.ack(7, 2) && c.released(7, 2), "guide ack");
    check(queue.finish(7, 3, "close", "normal") == Q::Status::accepted, "finish");
    b = queue.take();
    check(b && c.adopt(std::move(*b)), "adopt close");
    check(c.apply(persist).status == C::Status::ready && c.guide().closed() && c.tutorial().closed() &&
              !reading.view(),
          "close");
    check(queue.ack(7, 3) && c.released(7, 3), "close ack");
}
void largeSave() {
    Q queue(1, 8u * 1024u * 1024u);
    check(queue.begin(9), "large begin");
    std::string save(3u * 1024u * 1024u, 'x');
    check(queue.submit(9, 1, "cmd:1", "save", J{{"save", save}}) == Q::Status::accepted, "large submit");
    auto item = queue.take();
    check(bool(item), "large take");
    const std::string *stored = nullptr;
    for (const auto &event : item->events)
        if (event.at("type") == "save")
            stored = &event.at("value").get_ref<const std::string &>();
    check(stored && stored->size() == save.size(), "save present");
    const char *address = stored->data();
    TutorialPresentation reading;
    TutorialFlow flow;
    C c(9, "es", reading, flow);
    check(c.adopt(std::move(*item)), "large adopt");
    auto findSave = [&]() -> const std::string * {
        const auto *owned = c.batch();
        if (!owned)
            return nullptr;
        for (const auto &event : owned->events)
            if (event.at("type") == "save")
                return &event.at("value").get_ref<const std::string &>();
        return nullptr;
    };
    check(findSave() && findSave()->data() == address, "save moved, not copied");
    auto persist = [](std::uint64_t, std::uint64_t, const auto &) { return true; };
    check(c.apply(persist).status == C::Status::ready && findSave()->data() == address,
          "apply retains storage");
    check(c.apply(persist).status == C::Status::ready && findSave()->data() == address,
          "retry retains storage");
    check(!c.released(9, 2) && c.batch(), "no premature release");
    check(queue.ack(9, 1) && c.released(9, 1) && !c.batch(), "large release");
}
static void scheduledSkip(const std::string &lang) {
    using S = TutorialScheduler;
    TutorialPresentation reading;
    TutorialFlow flow;
    C c(7, lang, reading, flow);
    S scheduler(7, reading, flow, c.tutorial());
    scheduler.confirmed(TutorialView{"basic.introduction", "", lang, "Intro", true, true});
    auto ticket = reading.dismiss(false, true);
    check(ticket && scheduler.queue(*ticket), "prepare skip");
    auto decision = scheduler.choose({});
    check(decision.kind == S::Kind::Dismiss, "select skip");
    int sent = 0;
    check(scheduler.admit(decision, 1, [](const auto &, auto) { return false; }) ==
                  S::Admission::notAccepted &&
              reading.waiting(),
          "unsent skip retained");
    check(scheduler.admit(decision, 1,
                          [&](const auto &, auto) {
                              ++sent;
                              return true;
                          }) == S::Admission::accepted &&
              sent == 1 && reading.waiting(),
          "skip admitted once");
    check(!c.tutorial().trackSent("cmd:1", *ticket) && reading.waiting(),
          "duplicate tracking must preserve ticket");
    check(!scheduler.complete(7, 1, false, {}), "unconfirmed skip");
    Q q;
    check(q.begin(7) &&
              q.submit(7, 1, "cmd:1", "tutorialSkip",
                       J{{"tutorial", {{"value", true}, {"presentation", nullptr}}}}) == Q::Status::accepted,
          "skip reply");
    auto b = q.take();
    check(b && c.adopt(std::move(*b)) && c.apply({}).status == C::Status::ready, "deliver skip");
    check(!scheduler.complete(7, 2, false, {}) && scheduler.complete(7, 1, false, {}) &&
              !scheduler.complete(7, 1, false, {}),
          "skip completion identity");
    auto result = c.tutorial().takeOutcome();
    check(result && result->accepted.value_or(false) && !reading.waiting() && !reading.view() && sent == 1,
          "resolved skip once");
    check(q.ack(7, 1) && c.released(7, 1), "skip ack");
}
int main() {
    try {
        scenario("es");
        scenario("en");
        largeSave();
        scheduledSkip("es");
        scheduledSkip("en");
        std::cout << "combined guide/tutorial retry ES EN hiring and close PASS\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        return 1;
    }
}
