#include "session-owner.h"
#include <iostream>

using J = ResponseEffects::Json;
static void check(bool b, const char *why) {
    if (!b)
        throw std::runtime_error(why);
}
static void drain(ResponseEffects &queue) {
    auto entry = queue.take();
    check(entry && queue.ack(entry->session, entry->sequence), "ack");
}
namespace wild::campaign {
struct FrameBody {
    int value;
};
} // namespace wild::campaign
struct Framed {
    int captures = 0;
    J extra = J::object();
    std::optional<J> pending;
    void send(const std::string &text) {
        check(!pending, "overlap");
        pending = J::parse(text);
    }
    void close() { pending.reset(); }
    bool poll(std::string &out) {
        if (!pending)
            return false;
        J reply = extra;
        if (pending->at("action") == "advance")
            reply["advanceAck"] = {{"requestId", pending->at("requestId")},
                                   {"inputSecondsConsumed", pending->at("seconds")}};
        if (pending->at("action") == "save" && !reply.contains("error"))
            reply["save"] = "snapshot";
        if (pending->at("action") == "tutorialGuide")
            reply["guide"] = J::object();
        out = reply.dump();
        pending.reset();
        return true;
    }
    std::shared_ptr<const wild::campaign::FrameBody> captureFrame(const J &) {
        return std::make_shared<const wild::campaign::FrameBody>(wild::campaign::FrameBody{++captures});
    }
};
int main() {
    try {
        Framed t;
        VisualPublication v;
        ResponseEffects q;
        SessionOwner<Framed> o(t, v, q, 1);
        check(o.startCampaign(J{{"action", "start"}}), "start");
        auto first = v.read(1);
        check(first && first->latest->body && first->latest->body->value == 1, "start body");
        o.step(.1);
        o.step(0, false);
        auto second = v.read(1);
        check(second && second->latest->body && second->latest->body->value == 2 &&
                  second->previous->body->value == 1 && t.captures == 2,
              "advance coherence");
        check(o.command(1, J{{"action", "save"}}), "command");
        o.step(0);
        o.step(0, false);
        auto third = v.read(1);
        check(third && third->latest->body && third->latest->body->value == 3 &&
                  third->previous->body->value == 2 && t.captures == 3,
              "command coherence");
        check(o.command(2, J{{"action", "tutorialGuide"}, {"toolKind", "plant"}}), "guide");
        o.step(0);
        o.step(0, false);
        check(t.captures == 4 && v.read(1)->latest == third->latest, "guide leaked into visual lane");
        o.step(.1);
        o.step(0, false);
        auto after = v.read(1);
        check(t.captures == 5 && after->latest->body->value == 5 && after->previous == third->latest,
              "guide displaced next pose");
        o.close();
        {
            Framed blocked;
            VisualPublication visual;
            ResponseEffects effects(1);
            SessionOwner<Framed> owner(blocked, visual, effects, 9);
            check(owner.startCampaign(J{{"action", "start"}}), "blocked start");
            owner.step(.1);
            owner.step(0, false);
            check(owner.hasLocalReply() && blocked.captures == 2 && visual.read(9)->latest->body->value == 1,
                  "retained body");
            owner.flush();
            check(blocked.captures == 2 && owner.hasLocalReply(), "duplicate capture on retry");
            drain(effects);
            owner.flush();
            check(!owner.hasLocalReply() && visual.read(9)->latest->body->value == 2 && blocked.captures == 2,
                  "retry body");
            owner.close();
        }
        {
            Framed broken;
            VisualPublication visual;
            ResponseEffects effects;
            SessionOwner<Framed> owner(broken, visual, effects, 11);
            check(owner.startCampaign(J{{"action", "start"}}), "error start");
            broken.extra = {{"error", "denied"}};
            check(owner.command(1, J{{"action", "save"}}), "error command");
            owner.step(0);
            owner.step(0, false);
            check(broken.captures == 2 && owner.state() == SessionOwner<Framed>::State::Unknown &&
                      visual.read(11)->latest->body->value == 1,
                  "error leaked frame");
            owner.close();
        }
        std::cout << "frame body OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
