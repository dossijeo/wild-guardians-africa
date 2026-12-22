#include "session-owner.h"
#include <cmath>
#include <iostream>
using J = ResponseEffects::Json;
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
struct Fake {
    int sends = 0;
    bool busy = false;
    int cueAt = 0, errorAt = 0, partialAt = 0;
    J cmd;
    void send(std::string s) {
        check(!busy, "overlap");
        cmd = J::parse(s);
        busy = true;
        ++sends;
    }
    bool poll(std::string &out) {
        if (!busy)
            return false;
        busy = false;
        double seconds = cmd.at("seconds");
        J r = {{"money", 10},
               {"hiring", false},
               {"pauses", J::array()},
               {"result", nullptr},
               {"raid", false},
               {"advanceAck",
                {{"requestId", cmd.at("requestId")},
                 {"inputSecondsConsumed", sends == partialAt ? seconds / 2 : seconds}}}};
        if (sends == cueAt)
            r["cues"] = J::array({"special"});
        if (sends == errorAt)
            r["error"] = "fault";
        out = r.dump();
        return true;
    }
    void close() { busy = false; }
};
void advance(SessionOwner<Fake> &o) {
    o.step(.1);
    o.step(0);
}
ResponseEffects::Batch take(ResponseEffects &q) {
    auto b = q.take();
    check(bool(b), "missing batch");
    return std::move(*b);
}
void ack(ResponseEffects &q, const ResponseEffects::Batch &b) {
    check(q.ack(b.session, b.sequence), "bad ack");
}
int main() {
    try {
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q(64, 4 * 1024 * 1024, true);
            SessionOwner<Fake> o(t, v, q, 1);
            for (int i = 0; i < 100; i++)
                advance(o);
            auto z = o.inputTotals();
            check(t.sends == 100 && z.count == 100 && z.lastRequestId == 100 &&
                      std::abs(z.consumed - 10) < 1e-10 && std::abs(z.lastConsumed - .1) < 1e-12,
                  "ledger");
            check(q.pending() == 2, "compact capacity");
            auto initial = take(q);
            check(initial.sequence == 1 && initial.events.size() > 1, "initial transition");
            ack(q, initial);
            auto tail = take(q);
            check(tail.sequence == 100 && tail.requestId == "100" && tail.events.size() == 1 &&
                      tail.events[0]["type"] == "advanceAck" && tail.events[0]["value"]["requestId"] == 100,
                  "latest receipt identity");
            ack(q, tail);
            o.close();
            auto end = take(q);
            check(end.sequence == 101 && end.action == "sessionClose", "terminal order");
            ack(q, end);
        }
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 2);
            for (int i = 0; i < 65; i++)
                advance(o);
            check(t.sends == 65 && q.pending() == 64 && o.hasLocalReply() && o.inputTotals().count == 64,
                  "default backpressure");
            auto first = take(q);
            ack(q, first);
            o.step(0);
            check(o.inputTotals().count == 65 && q.pending() == 64, "retained retry counted twice");
            o.close();
        }
        {
            Fake t;
            t.cueAt = 66;
            VisualPublication v;
            ResponseEffects q(64, 4 * 1024 * 1024, true);
            SessionOwner<Fake> o(t, v, q, 3);
            for (int i = 0; i < 100; i++)
                advance(o);
            check(q.pending() == 4, "mixed boundary compacted");
            for (int i = 0; i < 4; i++) {
                auto b = take(q);
                const int expected[] = {1, 65, 66, 100};
                check(b.sequence == unsigned(expected[i]), "mixed order");
                if (i == 2) {
                    check(b.events.size() == 2 && b.events[0]["type"] == "cue" &&
                              b.events[1]["type"] == "advanceAck",
                          "cue lost");
                }
                ack(q, b);
            }
            o.close();
            auto end = take(q);
            ack(q, end);
        }
        {
            Fake t;
            t.errorAt = 5;
            VisualPublication v;
            ResponseEffects q(64, 4 * 1024 * 1024, true);
            SessionOwner<Fake> o(t, v, q, 4);
            for (int i = 0; i < 5; i++)
                advance(o);
            check(o.faulted() && o.inputTotals().count == 4 && q.pending() == 3, "error suppressed");
            auto a = take(q);
            ack(q, a);
            auto b = take(q);
            ack(q, b);
            auto c = take(q);
            check(c.sequence == 5 && c.events.size() == 2 && c.events[0]["type"] == "error", "error order");
            ack(q, c);
            o.close();
            auto end = take(q);
            check(end.events[0]["value"] == "unknown", "unknown terminal");
            ack(q, end);
        }
        {
            Fake t;
            t.partialAt = 3;
            VisualPublication v;
            ResponseEffects q(64, 4 * 1024 * 1024, true);
            SessionOwner<Fake> o(t, v, q, 5);
            for (int i = 0; i < 3; i++)
                advance(o);
            check(o.boundaryBlocked() && q.pending() == 3 && o.inputTotals().count == 3,
                  "partial boundary lost");
            o.close();
        }
        {
            Fake t;
            t.cueAt = 3;
            VisualPublication v;
            ResponseEffects q(2, 8192, true);
            SessionOwner<Fake> o(t, v, q, 6);
            for (int i = 0; i < 3; i++)
                advance(o);
            check(o.hasLocalReply() && o.inputTotals().count == 2 && q.pending() == 2,
                  "mixed full must retain");
            auto first = take(q);
            ack(q, first);
            o.step(0);
            check(!o.hasLocalReply() && o.inputTotals().count == 3 && q.pending() == 2,
                  "mixed retry accounting");
            auto second = take(q);
            ack(q, second);
            auto mixed = take(q);
            check(mixed.sequence == 3 && mixed.events[0]["type"] == "cue", "mixed retry lost cue");
            ack(q, mixed);
            o.close();
            auto end = take(q);
            ack(q, end);
        }
        std::cout << "PASS opt-in 100, default backpressure, identity, mixed event, error, partial\n";
        return 0;
    } catch (std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
