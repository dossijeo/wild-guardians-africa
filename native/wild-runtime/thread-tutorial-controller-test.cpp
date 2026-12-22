#include "thread-tutorial-controller.h"
#include <iostream>
#include <stdexcept>
using J = nlohmann::json;
using Q = ResponseEffects;
using C = ThreadTutorialController;
using S = TutorialScheduler;
void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
struct FakeThread {
    bool reject = false;
    std::uint64_t id = 0;
    J sent;
    int count = 0;
    bool command(std::uint64_t n, const J &p) {
        if (reject)
            return false;
        id = n;
        sent = p;
        ++count;
        return true;
    }
};
void test(const std::string &lang) {
    Q q(1, 8192);
    check(q.begin(7), "queue");
    TutorialPresentation reading;
    TutorialFlow flow;
    C c(7, lang, reading, flow);
    FakeThread thread;
    int writes = 0;
    bool fail = true;
    auto persist = [&](auto, auto, const auto &) {
        if (fail)
            return false;
        ++writes;
        return true;
    };
    J intro = {{"hiring", false},
               {"tutorial",
                {{"presentation",
                  {{"id", "basic.introduction"},
                   {"text", lang == "es" ? "Hola" : "Hello"},
                   {"reading", true},
                   {"canSkip", true}}},
                 {"profileRecords", J::array({"intro"})}}}};
    auto send = [&](std::uint64_t seq, std::string id, std::string action, J reply) {
        check(q.submit(7, seq, id, action, reply) == Q::Status::accepted, "submit");
        auto b = q.take();
        check(b && c.adopt(std::move(*b)), "adopt");
    };
    auto finish = [&](std::uint64_t seq) { check(q.ack(7, seq) && c.released(7, seq), "ack"); };
    send(1, "start", "start", intro);
    check(c.apply(persist) == C::Delivery::retryProfile && !reading.view(), "profile reject");
    fail = false;
    check(c.apply(persist) == C::Delivery::ready && writes == 1 && reading.view(), "profile retry");
    finish(1);
    auto skip = reading.dismiss(false, true);
    check(skip && c.queueDismiss(*skip), "queue skip");
    thread.reject = true;
    check(c.dispatch(thread, 1, {}) == C::Dispatch::rejected && reading.waiting(), "skip rejected");
    thread.reject = false;
    S::Inputs hire;
    hire.hiring = true;
    check(c.dispatch(thread, 2, hire, J{{"action", "tutorialSkip"}}) == C::Dispatch::invalid,
          "reserved action");
    J hirePayload = {{"action", "hire"}, {"crew", J::array({1, 0, 0, 0})}};
    check(c.dispatch(thread, 2, hire, hirePayload) == C::Dispatch::userAdmitted &&
              thread.sent["action"] == "hire",
          "hire priority");
    J hireReply = {
        {"hiring", true},
        {"tutorial",
         {{"hiringNarration", intro.at("tutorial").at("presentation")}, {"profileRecords", J::array()}}}};
    send(2, "cmd:2", "hire", hireReply);
    check(c.apply(persist) == C::Delivery::ready, "hire reply");
    finish(2);
    check(c.dispatch(thread, 3, {}, J{{"action", "save"}}) == C::Dispatch::admitted &&
              thread.sent["action"] == "tutorialSkip",
          "skip retry");
    J skipReply = {{"hiring", false}, {"tutorial", {{"value", true}, {"profileRecords", J::array()}}}};
    send(3, "cmd:3", "tutorialSkip", skipReply);
    check(c.apply(persist) == C::Delivery::ready && !reading.waiting(), "skip delivered");
    auto outcome = c.takeOutcome();
    check(outcome && outcome->accepted && *outcome->accepted, "outcome");
    finish(3);
    for (int i = 4; i <= 5; i++) {
        auto r = c.dispatch(thread, i, {});
        if (r != C::Dispatch::admitted)
            break;
        std::string action = thread.sent["action"];
        if (action != "tutorialPresent" && action != "tutorialUpdate")
            throw std::runtime_error("unexpected action");
        send(i, "cmd:" + std::to_string(i), action, J{{"tutorial", {{"profileRecords", J::array()}}}});
        check(c.apply(persist) == C::Delivery::ready, "tutorial response");
        finish(i);
    }
    c.tool("center");
    c.tool("plant");
    auto r = c.dispatch(thread, 6, {});
    check(r == C::Dispatch::admitted && thread.sent["action"] == "tutorialGuide" &&
              thread.sent["toolKind"] == "plant",
          "latest tool only");
    c.tool("center");
    J oldGuide = {{"toolKind", "plant"}, {"sequence", 1}, {"target", nullptr}};
    send(6, "cmd:6", "tutorialGuide", J{{"guide", oldGuide}});
    check(c.apply(persist) == C::Delivery::ready && !c.guideTarget(), "stale guide dropped");
    finish(6);
    check(c.dispatch(thread, 7, {}) == C::Dispatch::admitted && thread.sent["toolKind"] == "center",
          "new guide after stale");
    send(7, "cmd:7", "tutorialGuide", J{{"error", "session-closed-before-send"}});
    check(c.apply(persist) == C::Delivery::ready, "cancel guide");
    finish(7);
    check(q.finish(7, 8, "close", "normal") == Q::Status::accepted, "close submit");
    auto end = q.take();
    check(end && c.adopt(std::move(*end)) && c.apply(persist) == C::Delivery::ready, "close");
    finish(8);
    check(c.dispatch(thread, 8, {}) == C::Dispatch::closed, "closed dispatch");
    std::cout << lang << " PASS\n";
}
int main() {
    try {
        test("es");
        test("en");
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        return 1;
    }
}
