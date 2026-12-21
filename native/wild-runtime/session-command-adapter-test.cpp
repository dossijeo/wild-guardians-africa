#include "session-command-adapter.h"
#include "session-owner.h"
#include "world-controls.h"
#include <iostream>
#include <limits>
#include <stdexcept>
#include <vector>
using A = SessionCommandAdapter;
using J = nlohmann::json;
using S = TutorialScheduler;
float WorldFrame::heightAt(float, float) const { return 0; }
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x)) {                                                                                          \
            std::cerr << "FAIL " << #x << " line=" << __LINE__ << '\n';                                      \
            return 1;                                                                                        \
        }                                                                                                    \
    } while (false)
struct Fake {
    bool busy = false;
    std::vector<J> sent;
    void send(const std::string &raw) {
        if (busy)
            throw std::runtime_error("overlap");
        sent.push_back(J::parse(raw));
        busy = true;
    }
    bool poll(std::string &out) {
        if (!busy)
            return false;
        busy = false;
        out = J{{"note", ""}}.dump();
        return true;
    }
    void close() { busy = false; }
};
int main() {
    constexpr std::uint64_t session = 91;
    Fake transport;
    VisualPublication visual;
    ResponseEffects effects;
    SessionOwner<Fake> owner(transport, visual, effects, session);
    owner.paused(true);
    WorldControls c;
    std::uint64_t id = 1;
    auto submit = [&](const A::Result &result, const J &expected) {
        if (result.error != A::Error::none || !result.command || result.command->session != session ||
            result.command->payload != expected)
            return false;
        if (!owner.command(result.command->id, result.command->payload))
            return false;
        owner.step(0);
        if (transport.sent.empty() || transport.sent.back() != expected)
            return false;
        owner.step(0);
        auto b = effects.take();
        if (!b || b->requestId != "cmd:" + std::to_string(result.command->id) ||
            b->action != expected.at("action"))
            return false;
        return effects.ack(session, b->sequence);
    };
    c.action = "recommended";
    CHECK(submit(A::controls(session, id++, c), J{{"action", "recommended"}}));
    c.action = "plant";
    c.pointX = 1.25f;
    c.pointZ = -3.5f;
    c.crop = 7;
    CHECK(submit(A::controls(session, id++, c),
                 (J{{"action", "plant"}, {"x", 1.25}, {"z", -3.5}, {"crop", 7}})));
    c.action = "hire";
    c.crew = {1, 0, 2, 1};
    CHECK(submit(A::controls(session, id++, c), (J{{"action", "hire"}, {"crew", J::array({1, 0, 2, 1})}})));
    c.action = "save";
    CHECK(submit(A::controls(session, id++, c), J{{"action", "save"}}));
    c.action = "center";
    CHECK(A::controls(session, id, c).error == A::Error::unsupported);
    for (const char *x : {"extra", "wall", "attack", "play", "pause", "speed", ""}) {
        c.action = x;
        CHECK(A::controls(session, id, c).error == A::Error::unsupported);
    }
    c.action = "plant";
    c.crop = 8;
    CHECK(A::controls(session, id, c).error == A::Error::invalidData);
    c.crop = 0;
    c.pointX = std::numeric_limits<float>::quiet_NaN();
    CHECK(A::controls(session, id, c).error == A::Error::invalidData);
    c.pointX = 0;
    CHECK(A::controls(0, id, c).error == A::Error::invalidIdentity);
    CHECK(A::controls(session, 0, c).error == A::Error::invalidIdentity);
    c.action = "hire";
    c.crew = {-1, 0, 0, 0};
    CHECK(A::controls(session, id, c).error == A::Error::invalidData);
    TutorialPresentation reading;
    TutorialFlow flow;
    TutorialScheduler scheduler(session, reading, flow);
    TutorialView view{"basic.introduction", "", "es", "Hola", true, true};
    scheduler.confirmed(view);
    S::Inputs paused;
    paused.userPaused = true;
    auto takeTutorial = [&](const S::Decision &decision, const J &expected) {
        auto made = A::tutorial(session, id, decision, reading);
        if (made.error != A::Error::none || !made.command || made.command->payload != expected)
            return false;
        auto accepted = scheduler.admit(decision, id, [&](const S::Decision &, std::uint64_t request) {
            return owner.command(request, made.command->payload);
        });
        if (accepted != S::Admission::accepted)
            return false;
        owner.step(0);
        if (transport.sent.back() != expected)
            return false;
        owner.step(0);
        auto batch = effects.take();
        if (!batch || batch->requestId != "cmd:" + std::to_string(id) ||
            !effects.ack(session, batch->sequence))
            return false;
        if (!scheduler.complete(session, id, false, {}))
            return false;
        ++id;
        return true;
    };
    auto present = scheduler.choose(paused);
    CHECK(present.kind == S::Kind::Present);
    CHECK(takeTutorial(present, J{{"action", "tutorialPresent"}}));
    auto update = scheduler.choose(paused);
    CHECK(update.kind == S::Kind::Update);
    CHECK(takeTutorial(update, J{{"action", "tutorialUpdate"}}));
    auto ticket = reading.dismiss(false);
    CHECK(ticket && scheduler.queue(*ticket));
    auto d = scheduler.choose(paused);
    CHECK(d.kind == S::Kind::Dismiss);
    CHECK(A::tutorial(session + 1, id, d, reading).error == A::Error::invalidIdentity);
    auto forged = d;
    forged.ticket->variant = "wrong";
    CHECK(A::tutorial(session, id, forged, reading).error == A::Error::staleTutorial);
    auto built = A::tutorial(session, id, d, reading);
    CHECK(built.command && built.command->ticket && built.command->ticket->ticket == ticket->ticket);
    CHECK(takeTutorial(d, (J{{"action", "tutorialDismiss"},
                             {"messageId", "basic.introduction"},
                             {"variant", ""},
                             {"automatic", false}})));
    CHECK(!reading.waiting());
    auto skip = reading.dismiss(false, true);
    CHECK(skip && scheduler.queue(*skip));
    auto sk = scheduler.choose(paused);
    CHECK(takeTutorial(sk, (J{{"action", "tutorialSkip"},
                              {"messageId", "basic.introduction"},
                              {"variant", ""},
                              {"automatic", false}})));
    CHECK(!reading.waiting());
    TutorialView invalidView{"magic.growth", "", "es", "Texto", true, true};
    scheduler.confirmed(invalidView);
    auto wrong = reading.dismiss(false, true);
    CHECK(wrong && scheduler.queue(*wrong));
    auto bad = scheduler.choose(paused);
    CHECK(A::tutorial(session, id, bad, reading).error == A::Error::staleTutorial);
    scheduler.cancelUnsent();
    CHECK(!reading.waiting());
    CHECK(!owner.command(id - 1, J{{"action", "save"}}));
    owner.close();
    std::cout << "strict adapter with real SessionOwner and fake transport passed\n";
    return 0;
}
