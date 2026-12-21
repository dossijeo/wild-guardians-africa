#include "tutorial-effects-consumer.h"
#include <iostream>
#include <stdexcept>
#include <vector>
using Q = ResponseEffects;
using Json = Q::Json;
using Consumer = TutorialEffectsConsumer;
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x)) {                                                                                          \
            std::cerr << "FAIL " << #x << " line=" << __LINE__ << '\n';                                      \
            return 1;                                                                                        \
        }                                                                                                    \
    } while (false)
int main() {
    Q queue(8, 65536);
    CHECK(queue.begin(7));
    TutorialPresentation reading;
    TutorialFlow flow;
    Consumer consumer(7, "es", reading, flow);
    std::vector<std::string> stored;
    bool fail = true;
    auto persist = [&](std::uint64_t session, std::uint64_t sequence,
                       const std::vector<std::string> &values) {
        if (session != 7 || sequence < 1)
            throw std::runtime_error("identity");
        if (fail)
            return false;
        stored.insert(stored.end(), values.begin(), values.end());
        return true;
    };
    Json hiring = {{"id", "basic.hiring"}, {"variant", nullptr}, {"text", "Contrata"}, {"reading", true}};
    Json work = {{"id", "basic.work"}, {"variant", nullptr}, {"text", "Trabajan"}, {"reading", true}};
    Json plant = {{"hiring", true},
                  {"tutorial",
                   {{"presentation", work},
                    {"hiringNarration", hiring},
                    {"profileRecords", Json::array({"basic.introduction"})},
                    {"value", nullptr}}}};
    CHECK(queue.submit(7, 1, "plant-1", "plant", plant) == Q::Status::accepted);
    auto first = queue.take();
    CHECK(first);
    CHECK(consumer.apply(*first, persist) == Consumer::Status::profileFailed);
    CHECK(!reading.view() && stored.empty());
    fail = false;
    CHECK(consumer.apply(*first, persist) == Consumer::Status::applied);
    CHECK(stored == std::vector<std::string>{"basic.introduction"});
    CHECK(reading.view() && reading.view()->id == "basic.hiring" && reading.view()->text == "Contrata");
    CHECK(queue.ack(7, 1));
    auto voice = reading.beginVoice(true);
    CHECK(voice);
    Json refresh = {{"hiring", true},
                    {"tutorial",
                     {{"presentation", work},
                      {"hiringNarration", hiring},
                      {"profileRecords", Json::array()},
                      {"value", hiring}}}};
    CHECK(queue.submit(7, 2, "present-2", "tutorialPresent", refresh) == Q::Status::accepted);
    auto second = queue.take();
    CHECK(second);
    CHECK(consumer.apply(*second, persist) == Consumer::Status::applied);
    CHECK(reading.beginVoice(true) == 0);
    CHECK(consumer.apply(*second, persist) == Consumer::Status::duplicate);
    CHECK(stored.size() == 1);
    CHECK(queue.ack(7, 2));
    auto old = reading.dismiss(false);
    CHECK(old);
    auto fake = *old;
    fake.id = "wrong";
    CHECK(!consumer.trackSent("wrong", fake));
    CHECK(reading.pendingMatches(*old));
    CHECK(consumer.trackSent("dismiss-3", *old));
    Json hired = {{"hiring", false},
                  {"tutorial",
                   {{"presentation", work},
                    {"hiringNarration", nullptr},
                    {"profileRecords", Json::array({"basic.hiring"})},
                    {"value", nullptr}}}};
    CHECK(queue.submit(7, 3, "hire-3", "hire", hired) == Q::Status::accepted);
    auto third = queue.take();
    CHECK(third);
    CHECK(consumer.apply(*third, persist) == Consumer::Status::applied);
    CHECK(reading.view() && reading.view()->id == "basic.work" && reading.waiting());
    auto voiceWork = reading.beginVoice(true);
    CHECK(voiceWork && voiceWork != voice);
    CHECK(queue.ack(7, 3));
    Json dismissal = {{"hiring", false},
                      {"tutorial",
                       {{"presentation", work},
                        {"hiringNarration", nullptr},
                        {"profileRecords", Json::array()},
                        {"value", false}}}};
    CHECK(queue.submit(7, 4, "dismiss-3", "tutorialDismiss", dismissal) == Q::Status::accepted);
    auto fourth = queue.take();
    CHECK(fourth);
    auto wrong = *fourth;
    wrong.requestId = "unrelated";
    CHECK(consumer.apply(wrong, persist) == Consumer::Status::unmatched);
    auto wrongAction = *fourth;
    wrongAction.action = "tutorialSkip";
    for (auto &event : wrongAction.events)
        if (event.at("type") == "commandResult")
            event["action"] = wrongAction.action;
    CHECK(consumer.apply(wrongAction, persist) == Consumer::Status::unmatched);
    CHECK(reading.waiting() && reading.view()->id == "basic.work");
    CHECK(consumer.apply(*fourth, persist) == Consumer::Status::applied);
    CHECK(!reading.waiting() && reading.view()->id == "basic.work");
    CHECK(reading.beginVoice(true) == 0);
    CHECK(queue.ack(7, 4));
    CHECK(consumer.apply(*second, persist) == Consumer::Status::outOfOrder);
    auto other = *fourth;
    other.session = 8;
    CHECK(consumer.apply(other, persist) == Consumer::Status::wrongSession);
    CHECK(queue.finish(7, 5, "close-5", "normal") == Q::Status::accepted);
    auto closing = queue.take();
    CHECK(closing);
    CHECK(consumer.apply(*closing, persist) == Consumer::Status::outcomePending);
    CHECK(!consumer.closed());
    auto outcome = consumer.takeOutcome();
    CHECK(outcome && outcome->ticket == old->ticket && outcome->accepted && !*outcome->accepted);
    CHECK(!consumer.takeOutcome());
    CHECK(consumer.apply(*closing, persist) == Consumer::Status::applied);
    CHECK(consumer.closed() && consumer.closeReason() == "normal" && !reading.view());
    CHECK(queue.ack(7, 5));
    // A formerly sent ticket must not resolve a newer ticket, even with a matching request id.
    Q q2;
    CHECK(q2.begin(9));
    TutorialPresentation r2;
    TutorialFlow f2;
    Consumer c2(9, "en", r2, f2);
    auto sink = [](std::uint64_t, std::uint64_t, const auto &) { return true; };
    Json intro = {{"hiring", false},
                  {"tutorial",
                   {{"presentation", {{"id", "intro"}, {"text", "Hello"}, {"reading", true}}},
                    {"hiringNarration", nullptr},
                    {"profileRecords", Json::array()}}}};
    CHECK(q2.submit(9, 1, "start-1", "start", intro) == Q::Status::accepted);
    auto s = q2.take();
    CHECK(s && c2.apply(*s, sink) == Consumer::Status::applied);
    CHECK(q2.ack(9, 1));
    auto prior = r2.dismiss(false);
    CHECK(prior && c2.trackSent("old", *prior));
    CHECK(r2.resolved(prior->ticket));
    auto replacement = r2.dismiss(false);
    CHECK(replacement && replacement->ticket != prior->ticket);
    CHECK(q2.submit(9, 2, "old", "tutorialDismiss", {{"tutorial", {{"value", false}}}}) ==
          Q::Status::accepted);
    auto stale = q2.take();
    CHECK(stale);
    CHECK(c2.apply(*stale, sink) == Consumer::Status::unmatched);
    CHECK(r2.pendingMatches(*replacement) && r2.view()->id == "intro");
    std::cout << "tutorial effect ordering, tickets and voice identity passed\n";
    return 0;
}
