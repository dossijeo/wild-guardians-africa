#include "session-delivery.h"
#include "session-results.h"
#include <iostream>
using J = ResponseEffects::Json;
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
struct Sink {
    int cues = 0, closed = 0;
    void cue(const std::string &s) {
        check(s == "hello", "cue");
        ++cues;
    }
    void field(const std::string &, const std::string &, const std::string &, const std::string &, float) {}
    void close() { ++closed; }
};
struct Result {
    int batches = 0, profiles = 0, cues = 0, closed = 0;
    TutorialFlow::Next next;
    std::string id;
};
Result run(bool compact) {
    ResponseEffects q(200, 4 * 1024 * 1024, compact);
    check(q.begin(7), "begin");
    for (int i = 1; i <= 100; ++i) {
        J r = {{"advanceAck", {{"requestId", i}, {"inputSecondsConsumed", .1}}}};
        if (i == 1) {
            r["hiring"] = false;
            r["tutorial"] = {
                {"presentation",
                 {{"id", "basic.introduction"}, {"text", "hello"}, {"reading", true}, {"canSkip", true}}},
                {"profileRecords", J::array({"intro"})}};
        }
        if (i == 3)
            r["cues"] = J::array({"hello"});
        check(q.submit(7, i, std::to_string(i), "advance", r, true) == ResponseEffects::Status::accepted,
              "submit");
    }
    check(q.pending() == (compact ? 4u : 100u), "unexpected queue count");
    check(q.finish(7, 101, "close", "normal") == ResponseEffects::Status::accepted, "finish");
    TutorialPresentation reading;
    TutorialFlow flow;
    ThreadTutorialController tutorial(7, "en", reading, flow);
    AudioEffectsConsumer audio(7);
    SessionDelivery d(7, tutorial, audio);
    Sink sink;
    int profiles = 0;
    SessionResults results(
        7, [](const std::string &) { return SessionResults::SaveResult::written; },
        [](const SessionResults::Notice &) { return true; });
    auto persist = [&](auto, auto, const auto &records) {
        profiles += int(records.size());
        return true;
    };
    int batches = 0;
    while (q.pending() > 1) {
        auto status = d.pump(q, 0, 0, sink, persist, results);
        check(status == SessionDelivery::Status::ready, "consumer failed");
        ++batches;
    }
    const auto next = flow.next(true, false);
    const auto id = reading.view() ? reading.view()->id : std::string{};
    check(id == "basic.introduction" && next == TutorialFlow::Next::Present, "tutorial fairness");
    check(d.pump(q, 0, 0, sink, persist, results) == SessionDelivery::Status::terminal, "terminal");
    ++batches;
    check(q.pending() == 0 && profiles == 1 && sink.cues == 1 && sink.closed == 1 && results.closed(),
          "consumer effects");
    return {batches, profiles, sink.cues, sink.closed, next, id};
}
int main() {
    try {
        const auto normal = run(false), compact = run(true);
        check(normal.batches == 101 && compact.batches == 5, "batch counts");
        check(normal.profiles == compact.profiles && normal.cues == compact.cues &&
                  normal.closed == compact.closed && normal.next == compact.next && normal.id == compact.id,
              "consumer state differs");
        {
            ResponseEffects q(64, 8192, true);
            check(q.begin(8), "loan begin");
            auto submit = [&](int i) {
                J r = {{"advanceAck", {{"requestId", i}, {"inputSecondsConsumed", .1}}}};
                check(q.submit(8, i, std::to_string(i), "advance", r, true) ==
                          ResponseEffects::Status::accepted,
                      "loan submit");
            };
            submit(1);
            auto borrowed = q.take();
            check(borrowed && borrowed->sequence == 1, "loan");
            for (int i = 2; i <= 100; i++)
                submit(i);
            check(borrowed->sequence == 1 && borrowed->requestId == "1" && q.pending() == 2, "mutated loan");
            check(q.ack(8, 1), "loan ack");
            auto tail = q.take();
            check(tail && tail->sequence == 100 && q.ack(8, 100), "loan tail");
        }
        std::cout << "PASS actual tutorial/audio/results consumers, order and borrowed batch\n";
        return 0;
    } catch (std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
