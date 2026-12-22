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
    J cmd, reply;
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
        J r = reply;
        if (cmd["action"] == "advance")
            r["advanceAck"] = {{"requestId", cmd["requestId"]},
                               {"inputSecondsConsumed", r.value("consumed", 0.)}};
        r.erase("consumed");
        out = r.dump();
        return true;
    }
    void close() { busy = false; }
};
J hiring(int day = 2) {
    return {{"day", day},    {"hiring", true},    {"pauses", J::array({"hiring"})},
            {"raid", false}, {"result", nullptr}, {"note", ""}};
}
J clear(int day = 2) {
    return {{"day", day},    {"hiring", false},   {"pauses", J::array()},
            {"raid", false}, {"result", nullptr}, {"note", ""}};
}
void drain(ResponseEffects &q) {
    auto b = q.take();
    check(bool(b), "missing batch");
    check(q.ack(b->session, b->sequence), "ack");
}
J hire = {{"action", "hire"}, {"crew", J::array({1, 0, 0, 1})}};
void cut(SessionOwner<Fake> &o, Fake &t, ResponseEffects &q, J reply) {
    o.step(.15);
    check(t.sends == 1, "advance send");
    reply["consumed"] = .05;
    t.reply = reply;
    o.step(0);
    check(o.boundaryBlocked(), "boundary");
    drain(q);
}
void offer(SessionOwner<Fake> &o, Fake &t, ResponseEffects &q, int id, J reply) {
    check(o.command(id, hire), "hire accepted to queue");
    o.step(0);
    check(t.cmd["action"] == "hire", "hire sent");
    t.reply = reply;
    o.step(0);
    drain(q);
}
int main() {
    try {
        for (bool manual : {false, true}) {
            Fake t;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 1);
            cut(o, t, q, hiring());
            if (manual)
                o.paused(true);
            auto rejected = hiring();
            rejected["note"] = "rejected";
            offer(o, t, q, 1, rejected);
            check(o.boundaryBlocked() && t.sends == 2, "reject retained");
            o.step(2.0);
            check(t.sends == 2 && std::abs(o.clockStatus().backlog - .1) < 1e-12, "debt grew during hiring");
            offer(o, t, q, 2, clear());
            if (manual) {
                o.step(2.0);
                check(!o.boundaryBlocked() && o.clockStatus().paused && t.sends == 3,
                      "manual pause preserved");
                o.paused(false);
                o.step(0);
            }
            check(!o.boundaryBlocked() && t.sends == 4 && t.cmd["action"] == "advance" &&
                      std::abs(t.cmd["seconds"].get<double>() - .1) < 1e-12,
                  "remaining debt resumed once");
            o.close();
        }
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 32);
            cut(o, t, q, hiring());
            o.paused(true);
            check(o.command(1, hire), "hire before save");
            o.step(0);
            check(o.save(), "queued save");
            t.reply = clear();
            o.step(0);
            drain(q);
            check(t.sends == 3 && t.cmd["action"] == "save", "save priority");
            t.reply = clear();
            t.reply["save"] = "snapshot";
            o.step(.25);
            drain(q);
            check(t.sends == 3 && o.clockStatus().paused, "save resumed manual pause");
            o.paused(false);
            o.step(0);
            check(t.sends == 4 && t.cmd["action"] == "advance" &&
                      std::abs(t.cmd["seconds"].get<double>() - .1) < 1e-12,
                  "queued save lost debt");
            o.close();
        }
        for (int mode = 0; mode < 7; ++mode) {
            Fake t;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 2 + mode);
            auto first = hiring();
            if (mode == 0)
                first["pauses"] = J::array({"hiring", "menu"});
            if (mode == 1)
                first.erase("day");
            if (mode == 2)
                first["hiring"] = false;
            if (mode == 3)
                first["raid"] = true;
            cut(o, t, q, first);
            auto response = clear();
            if (mode == 4)
                response.erase("note");
            if (mode == 5)
                response["day"] = 3;
            if (mode == 6)
                response["pauses"] = J::array({"menu"});
            offer(o, t, q, 1, response);
            check(o.boundaryBlocked() && t.sends == 2, "ambiguous boundary released");
            o.step(.3);
            check(t.sends == 2, "ambiguous retried");
            o.close();
        }
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 30);
            o.step(.15);
            auto r = hiring();
            r["consumed"] = 0;
            t.reply = r;
            o.step(0);
            check(o.boundaryBlocked(), "zero boundary");
            drain(q);
            offer(o, t, q, 1, clear());
            check(o.boundaryBlocked() && t.sends == 2, "zero lacks cause witness");
            o.close();
        }
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            SessionOwner<Fake> o(t, v, q, 31);
            o.step(.15);
            auto r = hiring();
            r["consumed"] = .05;
            t.reply = r;
            o.step(0);
            check(o.boundaryBlocked(), "full queue cut");
            check(o.command(1, hire), "queue hire");
            o.step(0);
            t.reply = clear();
            o.step(0);
            check(o.hasLocalReply() && o.boundaryBlocked() && t.sends == 2, "retained reply released early");
            drain(q);
            o.step(0);
            check(!o.boundaryBlocked() && t.sends == 3, "retained reply released late");
            drain(q);
            o.close();
        }
        std::cout << "PASS hiring partial rejection retry manual debt and ambiguous boundaries\n";
        return 0;
    } catch (std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
