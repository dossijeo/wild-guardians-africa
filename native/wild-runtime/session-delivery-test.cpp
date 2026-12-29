#include "session-delivery.h"
#include <iostream>
using J = nlohmann::json;
using Q = ResponseEffects;
using D = SessionDelivery;
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
struct Sound {
    int cues = 0, fields = 0, closes = 0;
    void cue(const std::string &) { ++cues; }
    void field(const std::string &, const std::string &, const std::string &, const std::string &, float) {
        ++fields;
    }
    void close() { ++closes; }
};
struct Results {
    int attempts = 0, commits = 0;
    bool reject = true;
    const char *savePtr = nullptr;
    bool apply(const Q::Batch &b) {
        ++attempts;
        for (const auto &e : b.events)
            if (e.at("type") == "save") {
                auto p = e.at("value").get_ref<const std::string &>().data();
                if (savePtr)
                    check(savePtr == p, "save copied across retry");
                savePtr = p;
            }
        if (reject)
            return false;
        ++commits;
        return true;
    }
};
struct FakeThread {
    J sent;
    bool command(std::uint64_t, const J &v) {
        sent = v;
        return true;
    }
};
int main() {
    try {
        for (const auto *lang : {"es", "en"}) {
            Q q(4, 4 * 1024 * 1024);
            check(q.begin(7), "begin");
            TutorialPresentation reading;
            TutorialFlow flow;
            ThreadTutorialController t(7, lang, reading, flow);
            AudioEffectsConsumer a(7);
            D delivery(7, t, a);
            int musicCalls = 0, flashes = 0;
            delivery.feedbackSink([&](const J &j) { if (j.at("payments")[0]=="-5") ++flashes; });
            delivery.musicSink([&](const J &m, std::uint64_t id) { check(id == 7 && m.at("sequence") == 1, "music payload"); ++musicCalls; });
            Sound sound;
            Results results;
            bool profileFail = true;
            int profiles = 0;
            auto persist = [&](auto, auto, const auto &) {
                if (profileFail)
                    return false;
                ++profiles;
                return true;
            };
            check(delivery.pump(q, 0, 0, sound, persist, results) == D::Status::empty, "empty");
            J intro = {
                {"hiring", false},
                {"hudFeedback", {{"payments",J::array({"-5"})}}},
                {"music", {{"sequence", 1}, {"facts", J::array()}}},
                {"cues", J::array({"hello"})},
                {"save", std::string(1024 * 1024, 'x')},
                {"tutorial",
                 {{"presentation",
                   {{"id", "basic.introduction"}, {"text", "hello"}, {"reading", true}, {"canSkip", true}}},
                  {"profileRecords", J::array({"intro"})}}}};
            check(q.submit(7, 1, "cmd:1", "save", intro) == Q::Status::accepted, "submit");
            check(delivery.pump(q, 0, 0, sound, persist, results) == D::Status::retry && sound.cues == 1 &&
                      profiles == 0 && results.attempts == 0 && musicCalls == 1,
                  "profile retry");
            profileFail = false;
            check(delivery.pump(q, 0, 0, sound, persist, results) == D::Status::retry && profiles == 1 &&
                      results.attempts == 1,
                  "result retry");
            check(delivery.pump(q, 0, 0, sound, persist, results) == D::Status::retry && profiles == 1 &&
                      sound.cues == 1 && results.attempts == 2 && musicCalls == 1,
                  "no repeated effects");
            results.reject = false;
            check(delivery.pump(q, 0, 0, sound, persist, results) == D::Status::ready && q.pending() == 0 &&
                      results.commits == 1 && flashes == 1 && reading.view(),
                  "commit");
            auto skip = reading.dismiss(false, true);
            check(skip && t.queueDismiss(*skip), "skip");
            FakeThread thread;
            check(t.dispatch(thread, 2, {}) == ThreadTutorialController::Dispatch::admitted, "skip dispatch");
            check(q.submit(7, 2, "cmd:2", "tutorialSkip", J{{"tutorial", {{"value", true}}}}) ==
                      Q::Status::accepted,
                  "skip reply");
            check(delivery.pump(q, 0, 0, sound, persist, results) == D::Status::ready, "skip delivery");
            auto outcome = delivery.takeOutcome();
            check(outcome && outcome->accepted && *outcome->accepted && !delivery.takeOutcome(),
                  "outcome once");
            check(q.finish(7, 3, "close", "normal") == Q::Status::accepted, "finish");
            check(delivery.pump(q, 0, 0, sound, persist, results) == D::Status::terminal &&
                      sound.closes == 1 && q.pending() == 0,
                  "terminal");
            check(delivery.pump(q, 0, 0, sound, persist, results) == D::Status::terminal && sound.closes == 1,
                  "terminal stable");
        }
        {
            Q q;
            check(q.begin(4), "wrong queue");
            check(q.submit(4, 1, "start", "start", J{{"money", 1}}) == Q::Status::accepted, "wrong submit");
            TutorialPresentation p;
            TutorialFlow f;
            ThreadTutorialController t(5, "en", p, f);
            AudioEffectsConsumer a(5);
            D d(5, t, a);
            Sound s;
            Results r;
            check(d.pump(q, 0, 0, s, {}, r) == D::Status::error &&
                      d.pump(q, 0, 0, s, {}, r) == D::Status::error,
                  "wrong session");
            check(q.take().has_value(), "foreign consumer stole batch");
        }
        {
            Q first, other;
            TutorialPresentation reading;
            TutorialFlow flow;
            ThreadTutorialController controller(6, "es", reading, flow);
            AudioEffectsConsumer audio(6);
            D delivery(6, controller, audio);
            int musicCalls = 0;
            delivery.musicSink([&](const J &m, std::uint64_t id) { check(id == 7 && m.at("sequence") == 1, "music payload"); ++musicCalls; });
            Sound sound;
            Results results;
            for (auto *q : {&first, &other})
                check(q->begin(6) &&
                          q->submit(6, 1, "start", "start", J{{"money", 42}}) == Q::Status::accepted,
                      "queue setup");
            check(delivery.pump(first, 0, 0, sound, {}, results) == D::Status::retry, "retain batch");
            results.reject = false;
            check(delivery.pump(other, 0, 0, sound, {}, results) == D::Status::error &&
                      results.commits == 0 && other.take().has_value(),
                  "retained batch switched queues");
        }
        {
            Q q(32, 65536);
            check(q.begin(7), "begin slow frame");
            TutorialPresentation reading;
            TutorialFlow flow;
            ThreadTutorialController t(7, "en", reading, flow);
            AudioEffectsConsumer a(7);
            D delivery(7, t, a);
            int musicCalls = 0;
            delivery.musicSink([&](const J &m, std::uint64_t id) { check(id == 7 && m.at("sequence") == 1, "music payload"); ++musicCalls; });
            Sound sound;
            Results results;
            results.reject = false;
            for (int i = 1; i <= 22; ++i) {
                J reply = {{"advanceAck", {{"requestId", i}, {"inputSecondsConsumed", .1}}}};
                if (i == 18)
                    reply["hiring"] = true;
                if (i == 20)
                    reply["note"] = "show me";
                check(q.submit(7, i, std::to_string(i), "advance", reply) == Q::Status::accepted,
                      "submit frame");
            }
            auto frame = [&](int count) {
                check(delivery.pumpFrame(q, 0, 0, sound, {}, results) == D::Status::ready, "frame status");
                check(results.commits == count && q.pending() == size_t(22 - count), "frame boundary");
            };
            frame(16);
            frame(18);
            frame(20);
            frame(22);
        }
        std::cout << "PASS empty retry no duplicates large-save ES EN outcome terminal error\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
