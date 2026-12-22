#include "session-owner.h"
#include <iostream>
#include <stdexcept>
using J = nlohmann::json;
using Q = ResponseEffects;
static void check(bool b, const char *text) {
    if (!b)
        throw std::runtime_error(text);
}
static J water(const char *kind) {
    return {{"kind", kind}, {"workerId", "w1"}, {"taskId", "t1"}, {"targetId", "p1"}};
}
struct Fake {
    int sends = 0;
    bool busy = false, closed = false;
    J request;
    void send(const std::string &raw) {
        check(!busy, "overlap");
        request = J::parse(raw);
        busy = true;
        ++sends;
    }
    bool poll(std::string &out) {
        if (!busy)
            return false;
        busy = false;
        out = J{{"money", sends},
                {"harvestAudio", J::array({water("contact-start"), water("farm_harvest_pick")})},
                {"sowAudio", J::array({water("plant-start"), water("farm_sow")})},
                {"waterAudio", J::array({water(sends == 1 ? "can-start" : "soil"), water("can-stop")})}}
                  .dump();
        return true;
    }
    void close() {
        closed = true;
        busy = false;
    }
};
int main() {
    try {
        {
            Q q(1, 8192);
            check(q.begin(1), "begin");
            J a = {{"sowAudio", J::array({water("plant-start")})},
                   {"waterAudio", J::array({water("can-start"), water("soil"), water("can-stop")})}};
            check(q.submit(1, 1, "1", "advance", a) == Q::Status::accepted, "first");
            check(q.submit(1, 2, "2", "advance", a) == Q::Status::full, "full");
            auto first = q.take();
            check(first && first->events.size() == 4 && first->events[3]["type"] == "sowAudio" &&
                      first->events[3]["value"]["kind"] == "plant-start",
                  "events");
            check(first->events[0]["value"]["kind"] == "can-start" &&
                      first->events[1]["value"]["kind"] == "soil" &&
                      first->events[2]["value"]["kind"] == "can-stop",
                  "order");
            check(q.submit(1, 2, "2", "advance", a) == Q::Status::full, "inflight capacity");
            check(q.ack(1, 1), "ack");
            check(q.submit(1, 2, "2", "advance", a) == Q::Status::accepted, "retry local");
            check(q.submit(1, 2, "2", "advance", a) == Q::Status::stale, "no replay");
            auto second = q.take();
            check(second && second->events == first->events, "no dedup");
            check(q.ack(1, 2), "ack second");
            check(q.submit(1, 3, "3", "advance", J{{"waterAudio", J::array({"bad"})}}) == Q::Status::invalid,
                  "bad event");
            check(q.submit(1, 3, "3", "advance", J{{"waterAudio", 5}}) == Q::Status::invalid, "bad field");
            check(q.submit(1, 3, "3", "advance", J::object()) == Q::Status::accepted, "optional");
            check(q.finish(1, 4, "close", "normal") == Q::Status::accepted, "finish");
            auto terminal = q.take();
            check(terminal && terminal->sequence == 4, "terminal");
            check(q.ack(1, 4), "terminal ack");
            check(q.begin(2), "next session");
        }
        {
            Fake t;
            VisualPublication v;
            Q q(1, 8192);
            SessionOwner<Fake> owner(t, v, q, 9);
            check(owner.save(), "save one");
            owner.step(0);
            owner.step(0);
            check(t.sends == 1, "one sent");
            auto view = v.read(9);
            check(view && view->latest, "view");
            auto snapshot = J::parse(view->latest->payload);
            check(!snapshot.contains("waterAudio") && !snapshot.contains("sowAudio") &&
                      !snapshot.contains("harvestAudio"),
                  "audio leaked into view");
            check(owner.save(), "save two");
            owner.step(0);
            owner.step(0);
            check(owner.hasLocalReply() && t.sends == 2, "blocked reply retained");
            owner.close();
            check(t.closed && owner.hasLocalReply(), "close retains reply");
            auto a = q.take();
            check(a && a->sequence == 1, "first batch");
            check(q.ack(9, 1), "first ack");
            owner.flush();
            check(t.sends == 2, "no resend");
            auto b = q.take();
            check(b && b->sequence == 2, "second batch");
            check(b->events[0]["type"] == "transition" && b->events[1]["value"]["kind"] == "soil" &&
                      b->events[2]["value"]["kind"] == "can-stop" && b->events[3]["type"] == "sowAudio" &&
                      b->events[4]["value"]["kind"] == "farm_sow" && b->events[5]["type"] == "harvestAudio" &&
                      b->events[6]["value"]["kind"] == "farm_harvest_pick",
                  "ordered second");
            check(q.ack(9, 2), "second ack");
            owner.flush();
            auto end = q.take();
            check(end && end->events[0]["type"] == "sessionClosed", "close delivered");
            check(q.ack(9, end->sequence), "close ack");
        }
        std::cout << "water events ordered, backpressure, close and visual exclusion PASS\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        return 1;
    }
}
