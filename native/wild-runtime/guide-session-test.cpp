#include "session-command-adapter.h"
#include "session-owner.h"
#include <iostream>
#include <stdexcept>
#include <vector>
using J = nlohmann::json;
using A = SessionCommandAdapter;
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
struct Fake {
    bool busy = false;
    std::vector<J> sent;
    J current;
    void send(const std::string &raw) {
        check(!busy, "overlap");
        current = J::parse(raw);
        sent.push_back(current);
        busy = true;
    }
    bool poll(std::string &out) {
        if (!busy)
            return false;
        busy = false;
        J reply = {{"money", 42},
                   {"cues", J::array({"do-not-replay"})},
                   {"tutorial", {{"profileRecords", J::array({"no-repeat"})}}}};
        if (current["action"] == "tutorialGuide")
            reply["guide"] = {
                {"toolKind", current["toolKind"]},
                {"sequence", 1},
                {"target",
                 {{"target", "center-site"}, {"kind", "point"}, {"position", J::array({1, 2, 3})}}}};
        out = reply.dump();
        return true;
    }
    void close() { busy = false; }
};
int main() {
    try {
        GuideQuery guide;
        guide.setTool("center");
        auto request = guide.begin();
        check(bool(request), "request");
        check(!A::guide(0, 1, *request).command && !A::guide(1, 0, *request).command, "identities");
        check(!A::guide(1, 1, GuideRequest{"bad", 1}).command &&
                  !A::guide(1, 1, GuideRequest{"center", 0}).command,
              "fields");
        auto plant = A::guide(1, 4, GuideRequest{"plant", 8});
        check(plant.command && plant.command->payload.at("toolKind") == "plant", "plant payload");
        GuideQuery fresh;
        fresh.setTool("center");
        auto freshRequest = fresh.begin();
        check(
            freshRequest &&
                fresh.complete(
                    *freshRequest,
                    J{{"toolKind", "center"},
                      {"sequence", 1},
                      {"target",
                       {{"target", "center-site"}, {"kind", "point"}, {"position", J::array({1, 2, 3})}}}}) &&
                fresh.target() && fresh.target()->x == 1,
            "fresh guide");
        auto prepared = A::guide(1, 2, *request);
        check(prepared.command && prepared.command->guide->epoch == request->epoch, "local epoch");
        J payload = prepared.command->payload;
        check(payload == J{{"action", "tutorialGuide"}, {"toolKind", "center"}}, "payload");
        check(!SessionOwner<Fake>::acceptsCommand(J{{"action", "tutorialGuide"}, {"toolKind", "bad"}}),
              "bad tool");
        J injected = payload;
        injected["epoch"] = 1;
        check(!SessionOwner<Fake>::acceptsCommand(injected), "reject reserved");
        Fake t;
        VisualPublication v;
        ResponseEffects effects(1, 8192);
        SessionOwner<Fake> owner(t, v, effects, 1);
        owner.paused(true);
        check(owner.command(1, J{{"action", "save"}}), "user first");
        owner.step(0);
        owner.step(0);
        auto view = v.read(1);
        check(view && view->latest, "initial view");
        check(owner.command(2, payload), "guide admitted");
        owner.step(0);
        check(t.sent.size() == 2 && t.sent[1] == payload, "guide sent second");
        check(owner.command(3, J{{"action", "save"}}), "user while guide in flight");
        guide.setTool("plant");
        owner.step(0);
        check(owner.hasLocalReply() && t.sent.size() == 2, "queue full retains guide");
        auto first = effects.take();
        check(first && first->requestId == "cmd:1", "first identity");
        check(effects.ack(1, first->sequence), "first ack");
        owner.step(0);
        check(t.sent.size() == 3 && t.sent[2]["action"] == "save", "user order");
        auto observed = effects.take();
        check(observed && observed->requestId == "cmd:2" && observed->events.size() == 1 &&
                  observed->events[0]["type"] == "guide",
              "exactly guide");
        check(!guide.complete(*prepared.command->guide, observed->events[0]["value"]) && !guide.target(),
              "stale epoch discarded");
        check(effects.ack(1, observed->sequence), "guide ack");
        check(!effects.take(), "not replayed");
        auto after = v.read(1);
        check(after == view && owner.backlog() == 0, "no view or clock");
        owner.step(0);
        check(t.sent.size() == 3, "no resend");
        std::cout << "guide identity, epoch, ordered delivery, backpressure and observation PASS\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        return 1;
    }
}
