#include "session-owner.h"
#include <atomic>
#include <chrono>
#include <iostream>
#include <thread>
using J = ResponseEffects::Json;
static void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
struct Fake {
    int sends = 0;
    bool busy = false, closed = false, unconfirmed = false, wrong = false, never = false;
    bool partial = false;
    J command;
    void send(std::string s) {
        check(!busy, "overlap");
        command = J::parse(s);
        busy = true;
        sends++;
    }
    bool poll(std::string &out) {
        if (!busy || never)
            return false;
        busy = false;
        J j = {{"money", sends}};
        if (command.at("action") == "advance") {
            auto id = command.at("requestId").get<int>();
            if (unconfirmed)
                j["advanceUnconfirmed"] = {{"requestId", id}};
            else
                j["advanceAck"] = {{"requestId", id + (wrong ? 1 : 0)},
                                   {"inputSecondsConsumed", partial ? J(.05) : command.at("seconds")}};
        } else
            j["save"] = "snapshot";
        out = j.dump();
        return true;
    }
    void close() {
        closed = true;
        busy = false;
    }
};
static void drain(ResponseEffects &q) {
    auto b = q.take();
    check(bool(b), "missing batch");
    check(q.ack(b->session, b->sequence), "ack");
}
int main() {
    try {
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q(2, 8192);
            SessionOwner<Fake> o(t, v, q, 20);
            o.paused(true);
            check(!o.command(1, {{"action", "advance"}, {"seconds", 1}}) &&
                      !o.command(1, {{"action", "save"}, {"requestId", 44}}) &&
                      !o.command(1, {{"action", "start"}}),
                  "forbidden envelope");
            check(!o.command(1, {{"action", "hire"}}) &&
                      !o.command(1, {{"action", "plant"}, {"x", 1}, {"z", 2}, {"crop", 8}}) &&
                      !o.command(1, {{"action", "tutorialDismiss"}}),
                  "malformed input");
            J commands = J::array({J{{"action", "plant"}, {"x", 1}, {"z", 2}, {"crop", 0}},
                                   J{{"action", "hire"}, {"crew", J::array({1, 0, 0, 1})}},
                                   J{{"action", "recommended"}},
                                   J{{"action", "tutorialDismiss"}, {"messageId", "basic"}},
                                   J{{"action", "tutorialSkip"},
                                     {"messageId", "basic.introduction"},
                                     {"variant", ""},
                                     {"automatic", false}},
                                   J{{"action", "save"}}});
            for (uint64_t id = 1; id <= commands.size(); ++id) {
                check(o.command(id, commands.at(id - 1)), "command accepted");
                check(!o.command(id, commands.at(id - 1)), "queue bounded");
                o.step(0);
                o.step(0);
                auto b = q.take();
                check(b && b->requestId == "cmd:" + std::to_string(id) &&
                          b->action == commands.at(id - 1).at("action"),
                      "command identity");
                check(q.ack(20, b->sequence), "command ack");
            }
            check(!o.command(6, {{"action", "save"}}), "stale command id");
            o.close();
        }
        {
            Fake t;
            t.never = true;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            SessionOwner<Fake> o(t, v, q, 21);
            o.paused(true);
            check(o.command(1, {{"action", "plant"}, {"x", 1}, {"z", 2}, {"crop", 0}}), "first command");
            o.step(0);
            check(t.sends == 1 && o.command(2, {{"action", "hire"}, {"crew", J::array({1, 0, 0, 1})}}),
                  "queued behind slow reply");
            o.close();
            auto first = q.take();
            check(first && first->requestId == "cmd:1" &&
                      first->events.at(0).at("value") == "session-outcome-unknown",
                  "inflight identity");
            o.flush();
            check(o.state() == SessionOwner<Fake>::State::Closing, "must wait for effect ack");
            check(q.ack(21, first->sequence), "first ack");
            o.flush();
            auto second = q.take();
            check(second && second->requestId == "cmd:2" &&
                      second->events.at(0).at("value") == "session-closed-before-send",
                  "queued cancellation");
            check(q.ack(21, second->sequence), "second ack");
            o.flush();
            auto end = q.take();
            check(end && end->action == "sessionClose" && end->events.at(0).at("value") == "unknown" &&
                      t.sends == 1,
                  "terminal and no retry");
            check(q.ack(21, end->sequence), "terminal ack");
        }
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            SessionOwner<Fake> o(t, v, q, 1);
            o.speed(5);
            o.step(.04);
            check(t.sends == 1, "first advance");
            o.step(.04);
            check(t.sends == 2, "second advance");
            o.step(.04);
            check(o.hasLocalReply() && t.sends == 2, "full must retain reply");
            check(o.save(), "queue save");
            o.step(.04);
            check(t.sends == 2, "no resend while full");
            drain(q);
            o.step(0);
            check(t.sends == 3 && t.command.at("action") == "save", "priority");
            o.step(0);
            check(o.hasLocalReply(), "save blocked");
            drain(q);
            o.step(0);
            auto b = q.take();
            check(bool(b), "save batch");
            bool saved = false;
            for (auto &e : b->events)
                if (e.at("type") == "save")
                    saved = true;
            check(saved && q.ack(1, b->sequence), "save delivery");
            o.close();
            check(t.closed, "close");
        }
        {
            Fake t;
            t.partial = true;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 7);
            bool rejected = false;
            std::thread wrong([&] {
                try {
                    o.step(1);
                } catch (const std::logic_error &) {
                    rejected = true;
                }
            });
            wrong.join();
            check(rejected && t.sends == 0, "foreign thread used pipe");
            o.step(.15);
            o.step(0);
            o.step(10);
            check(o.boundaryBlocked() && std::abs(o.backlog() - .10) < 1e-10 && t.sends == 1,
                  "boundary debt");
            o.resumeBoundary();
            o.step(0);
            check(t.sends == 2 && std::abs(t.command.at("seconds").get<double>() - .10) < 1e-10,
                  "resume remainder");
            check(o.save(), "queued before close");
            o.close();
            drain(q);
            auto cancelled = q.take();
            check(cancelled && cancelled->action == "save" &&
                      cancelled->events.at(0).at("value") == "session-closed-before-send" && q.ack(7, 2),
                  "silent cancellation");
            auto terminal = q.take();
            check(terminal && terminal->events.at(0).at("value") == "unknown" && t.sends == 2 && q.ack(7, 3),
                  "uncertain advance at close");
        }
        {
            Fake t;
            t.unconfirmed = true;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 2);
            o.step(.04);
            o.step(.04);
            check(o.state() == SessionOwner<Fake>::State::Unknown && o.faulted(), "unknown must stop");
            int n = t.sends;
            o.step(10);
            check(t.sends == n, "unknown retried");
            o.close();
        }
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            SessionOwner<Fake> o(t, v, q, 6);
            o.step(.04);
            o.step(.04);
            o.step(.04);
            check(o.hasLocalReply(), "retained before close");
            auto raw = o.retainedReply();
            o.close();
            check(!raw.empty() && o.retainedReply() == raw, "reply lost on close");
            drain(q);
            o.flush();
            check(!o.hasLocalReply() && o.state() == SessionOwner<Fake>::State::Closing,
                  "local flush after close");
            drain(q);
            o.flush();
            o.flush();
            auto terminal = q.take();
            check(terminal && terminal->action == "sessionClose" && terminal->sequence == 3 &&
                      terminal->events.at(0).at("value") == "normal",
                  "ordered close");
            check(q.ack(6, 3) && q.pending() == 0 && o.state() == SessionOwner<Fake>::State::Closed,
                  "closed once");
        }
        {
            Fake t;
            t.wrong = true;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 3);
            o.step(.04);
            o.step(.04);
            check(o.state() == SessionOwner<Fake>::State::Unknown && o.hasLocalReply(), "wrong ack");
            o.close();
        }
        {
            Fake t;
            t.never = true;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 4);
            o.step(.04);
            o.close();
            check(o.faulted() && t.closed && t.sends == 1, "close unknown");
            auto terminal = q.take();
            check(terminal && terminal->events.at(0).at("value") == "unknown", "unknown terminal");
        }
        {
            VisualPublication v;
            ResponseEffects q(1, 8192);
            std::atomic<bool> done{false}, bad{false};
            std::thread consumer([&] {
                while (!done) {
                    if (auto b = q.take()) {
                        std::this_thread::sleep_for(std::chrono::milliseconds(3));
                        if (!q.ack(b->session, b->sequence))
                            bad = true;
                    } else
                        std::this_thread::sleep_for(std::chrono::milliseconds(1));
                }
            });
            std::thread owner([&] {
                try {
                    Fake t;
                    SessionOwner<Fake> o(t, v, q, 5);
                    for (int i = 0; i < 100; i++) {
                        o.step(.005);
                        std::this_thread::sleep_for(std::chrono::milliseconds(1));
                    }
                    if (o.state() != SessionOwner<Fake>::State::Running)
                        bad = true;
                    o.close();
                    while (o.state() == SessionOwner<Fake>::State::Closing) {
                        o.flush();
                        std::this_thread::yield();
                    }
                } catch (...) {
                    bad = true;
                }
                done = true;
            });
            owner.join();
            consumer.join();
            while (q.pending())
                drain(q);
            check(!bad && bool(v.read(5)), "slow reader");
        }
        std::cout << "PASS: ack, priority, full, unknown, close, slow consumer\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
