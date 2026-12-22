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
    check(c.apply(*b, persist).status == C::Status::retryProfile, "profile failed");
    check(!reading.view() && writes == 0, "failure preserved");
    check(queue.submit(7, 2, "cmd:2", "tutorialGuide", J{{"guide", J::object()}}) == Q::Status::full,
          "backpressure");
    auto impostor = *b;
    impostor.events.push_back({{"type", "cue"}, {"value", "extra"}});
    check(c.apply(impostor, persist).status == C::Status::differentBatch, "stable batch");
    fail = false;
    check(c.apply(*b, persist).status == C::Status::ready, "retry works");
    check(reading.view() && reading.view()->id == "basic.hiring" &&
              reading.view()->text == (lang == "es" ? "Contrata" : "Hire"),
          "hiring narrative");
    check(writes == 1 && attempts == 2, "profile once");
    check(c.apply(*b, persist).status == C::Status::ready && writes == 1 && attempts == 2,
          "repeat no effects");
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
    auto result = c.apply(*b, persist);
    check(result.status == C::Status::ready && result.guide == GuideEffectsConsumer::Apply::stale &&
              !c.guide().target(),
          "stale guide");
    check(reading.view() && reading.view()->id == "basic.hiring", "guide leaves hiring");
    check(queue.ack(7, 2) && c.released(7, 2), "guide ack");
    check(queue.finish(7, 3, "close", "normal") == Q::Status::accepted, "finish");
    b = queue.take();
    check(c.apply(*b, persist).status == C::Status::ready && c.guide().closed() && c.tutorial().closed() &&
              !reading.view(),
          "close");
    check(queue.ack(7, 3) && c.released(7, 3), "close ack");
}
int main() {
    try {
        scenario("es");
        scenario("en");
        std::cout << "combined guide/tutorial retry ES EN hiring and close PASS\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        return 1;
    }
}
