#include "session-thread.h"
#include <atomic>
#include <chrono>
#include <iostream>
#include <cmath>
#include <thread>
#include <vector>
using J = ResponseEffects::Json;
static void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
struct Counters {
    std::atomic<int> sends{0}, closes{0}, wrongThread{0}, saves{0}, replies{0};
    std::atomic<bool> hold{false};
    std::atomic<bool> partial{false};
};
struct Fake {
    Counters &c;
    std::thread::id id;
    bool busy = false, uncertain = false;
    J cmd;
    Fake(Counters &n, bool u) : c(n), id(std::this_thread::get_id()), uncertain(u) {}
    ~Fake() {
        if (std::this_thread::get_id() != id)
            c.wrongThread++;
    }
    void send(std::string s) {
        if (std::this_thread::get_id() != id)
            c.wrongThread++;
        check(!busy, "overlap");
        cmd = J::parse(s);
        busy = true;
        c.sends++;
    }
    bool poll(std::string &out) {
        if (std::this_thread::get_id() != id)
            c.wrongThread++;
        if (!busy)
            return false;
        if (c.hold)
            return false;
        busy = false;
        J j = {{"money", c.sends.load()}};
        if (cmd.at("action") == "advance") {
            auto n = cmd.at("requestId");
            if (uncertain)
                j["advanceUnconfirmed"] = {{"requestId", n}};
            else
                j["advanceAck"] = {{"requestId", n},
                                   {"inputSecondsConsumed", c.partial ? J(.001) : cmd.at("seconds")}};
        } else {
            c.saves++;
            j["save"] = "snapshot";
        }
        out = j.dump();
        c.replies++;
        return true;
    }
    void close() {
        if (std::this_thread::get_id() != id)
            c.wrongThread++;
        c.closes++;
        busy = false;
    }
};
static void nap(int n) { std::this_thread::sleep_for(std::chrono::milliseconds(n)); }
static void drain(ResponseEffects &q, int &batches, bool &terminal) {
    if (auto b = q.take()) {
        for (auto &x : b->events)
            if (x.at("type") == "sessionClosed")
                terminal = true;
        check(q.ack(b->session, b->sequence), "effect ack");
        batches++;
    }
}
int main() {
    try {
        {
            Counters c;
            c.hold = true;
            VisualPublication views;
            ResponseEffects queue;
            SessionThread<Fake> thread([&] { return std::make_unique<Fake>(c, false); }, views, queue, 44);
            for (int i = 0; i < 1000 && c.sends == 0; ++i)
                nap(1);
            check(c.sends == 1 && thread.speed(2) && thread.pause(true), "queue pause in flight");
            for (int i = 0; i < 1000 && !thread.status().clock.paused; ++i)
                nap(1);
            auto state = thread.status().clock;
            check(state.paused && state.speed == 2 && state.transportPending, "pause acknowledgement");
            c.hold = false;
            for (int i = 0; i < 1000 && thread.status().clock.transportPending; ++i)
                nap(1);
            nap(55);
            check(c.sends == 1 && c.replies == 1 && thread.status().clock.paused,
                  "advance after pause acknowledgement");
            check(thread.pause(false), "resume accepted");
            for (int i = 0; i < 1000 && c.sends < 2; ++i)
                nap(1);
            check(c.sends >= 2, "resume stalled");
        }

        {
            Counters c;
            VisualPublication v;
            ResponseEffects q(8, 8192);
            using T = SessionThread<Fake>;
            T t([&] { return std::make_unique<Fake>(c, false); }, v, q, 94, 5, true, .05);
            for (int i = 0; i < 500 && t.status().phase == T::Phase::Starting; i++)
                nap(1);
            auto s = t.status();
            check(s.phase == T::Phase::Running && s.clock.paused && s.clock.boundaryBlocked &&
                      std::abs(s.clock.backlog - .05) < 1e-14 && c.sends == 0,
                  "thread restored paused debt");
            check(t.pause(false), "unpause transfer");
            for (int i = 0; i < 500 && t.status().clock.paused; i++)
                nap(1);
            nap(60);
            s = t.status();
            check(!s.clock.paused && s.clock.boundaryBlocked && std::abs(s.clock.backlog - .05) < 1e-14 &&
                      c.sends == 0,
                  "thread boundary remains");
            check(t.resumeBoundary(), "boundary resume");
            int batches = 0;
            bool terminal = false;
            for (int i = 0; i < 500 && c.sends == 0; i++) {
                drain(q, batches, terminal);
                nap(1);
            }
            check(c.sends > 0, "thread restored advance");
            t.requestStop();
            for (int i = 0; i < 500 && !t.joinIfFinished(); i++) {
                drain(q, batches, terminal);
                t.wake();
                nap(1);
            }
            check(t.joinIfFinished(), "thread restore close");
            while (q.pending())
                drain(q, batches, terminal);
            check(terminal, "thread restore terminal");
        }
        {
            Counters c;
            VisualPublication v;
            ResponseEffects q;
            using T = SessionThread<Fake>;
            T t([&] { return std::make_unique<Fake>(c, false); }, v, q, 95, 1, false, .05);
            for (int i = 0; i < 500 && !t.joinIfFinished(); i++)
                nap(1);
            check(t.joinIfFinished() && t.status().phase == T::Phase::Error && c.sends == 0,
                  "invalid startup rejected");
            int batches = 0;
            bool terminal = false;
            while (q.pending())
                drain(q, batches, terminal);
            check(terminal, "invalid startup terminal");
        }
        {
            Counters c;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            using T = SessionThread<Fake>;
            T t([&] { return std::make_unique<Fake>(c, false); }, v, q, 42, 5, false);
            for (int i = 0; i < 500 && !t.status().clock.replyRetained; i++)
                nap(1);
            auto s = t.status();
            check(s.clockAvailable && s.clock.replyRetained && !s.clock.transportPending &&
                      s.clock.reservedAdvance > 0,
                  "retained reply distinct from transport");
            t.requestStop();
            int batches = 0;
            bool terminal = false;
            for (int i = 0; i < 200 && !t.joinIfFinished(); i++) {
                drain(q, batches, terminal);
                t.wake();
                nap(2);
            }
            check(t.joinIfFinished(), "retained close");
            while (q.pending())
                drain(q, batches, terminal);
            check(terminal && !t.status().clock.replyRetained, "retained final status");
        }
        {
            Counters c;
            c.partial = true;
            VisualPublication v;
            ResponseEffects q(8, 8192);
            using T = SessionThread<Fake>;
            T t([&] { return std::make_unique<Fake>(c, false); }, v, q, 40, 5, false);
            // No visual or status reader while the owner reaches a real partial boundary.
            nap(160);
            auto s = t.status();
            check(s.clockAvailable && s.clock.boundaryBlocked && !s.clock.unknown &&
                      !s.clock.transportPending && s.clock.backlog > 0 && s.clock.speed == 5 &&
                      s.clockRevision > 0 && s.sampledAt != std::chrono::steady_clock::time_point{},
                  "unobserved boundary status");
            t.requestStop();
            int batches = 0;
            bool terminal = false;
            for (int i = 0; i < 200 && !t.joinIfFinished(); i++) {
                drain(q, batches, terminal);
                t.wake();
                nap(2);
            }
            check(t.joinIfFinished(), "boundary close");
            while (q.pending())
                drain(q, batches, terminal);
            s = t.status();
            check(s.phase == T::Phase::Closed && s.clock.boundaryBlocked && terminal,
                  "final boundary status");
        }
        {
            Counters c;
            c.hold = true;
            VisualPublication v;
            ResponseEffects q(8, 8192);
            using T = SessionThread<Fake>;
            T t([&] { return std::make_unique<Fake>(c, false); }, v, q, 41, 5, true);
            for (int i = 0; i < 500 && t.status().phase != T::Phase::Running; i++)
                nap(1);
            auto s = t.status();
            check(s.clockAvailable && s.clock.paused && !s.clock.transportPending, "initial paused clock");
            check(t.pause(false), "local unpause");
            for (int i = 0; i < 500 && !t.status().clock.transportPending; i++)
                nap(1);
            s = t.status();
            check(!s.clock.paused && s.clock.transportPending && s.clock.reservedAdvance > 0,
                  "pending transport clock");
            t.requestStop();
            int batches = 0;
            bool terminal = false;
            for (int i = 0; i < 200 && !t.joinIfFinished(); i++) {
                drain(q, batches, terminal);
                t.wake();
                nap(2);
            }
            check(t.joinIfFinished(), "unknown close");
            while (q.pending())
                drain(q, batches, terminal);
            s = t.status();
            check(s.phase == T::Phase::Error && s.clock.unknown && !s.clock.transportPending &&
                      s.clock.reservedAdvance > 0 && terminal,
                  "unknown final status");
        }
        {
            Counters c;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            using T = SessionThread<Fake>;
            {
                T t([&] { return std::make_unique<Fake>(c, false); }, v, q, 12, 1, true);
                for (int i = 0; i < 500 && t.status().phase != T::Phase::Running; i++)
                    nap(1);
                check(t.command(1, {{"action", "save"}}), "accepted successful command");
                for (int i = 0; i < 500 && q.pending() == 0; i++)
                    nap(1);
                check(q.pending() == 1, "successful result absent");
                c.hold = true;
                bool accepted = false;
                for (int i = 0; i < 500 && !accepted; i++) {
                    accepted = t.command(2, {{"action", "recommended"}});
                    if (!accepted)
                        nap(1);
                }
                check(accepted, "second admitted");
                for (int i = 0; i < 500 && c.sends < 2; i++)
                    nap(1);
                check(c.sends == 2, "second sent");
                accepted = false;
                for (int i = 0; i < 500 && !accepted; i++) {
                    accepted = t.command(3, {{"action", "save"}});
                    if (!accepted)
                        nap(1);
                }
                check(accepted && !t.command(3, {{"action", "save"}}), "third reserved");
            }
            std::vector<std::string> ids;
            bool terminal = false;
            while (auto b = q.take()) {
                ids.push_back(b->requestId);
                for (auto &e : b->events)
                    if (e.at("type") == "sessionClosed")
                        terminal = true;
                check(q.ack(b->session, b->sequence), "shutdown ack");
            }
            check(ids == std::vector<std::string>({"cmd:1", "cmd:2", "cmd:3", "close"}) && terminal &&
                      c.sends == 2,
                  "destructor tail or identity");
        }
        {
            Counters c;
            c.hold = true;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            using T = SessionThread<Fake>;
            std::atomic<bool> start{false};
            T t(
                [&] {
                    for (int i = 0; !start && i < 1000; ++i)
                        nap(1);
                    return std::make_unique<Fake>(c, false);
                },
                v, q, 11, 1, true);
            check(!t.command(1, {{"action", "save"}}), "accepted before running");
            start = true;
            for (int i = 0; i < 500 && t.status().phase != T::Phase::Running; i++)
                nap(1);
            check(t.status().phase == T::Phase::Running, "startup");
            check(!t.command(1, {{"action", "advance"}, {"seconds", 1}}), "injected advance");
            check(t.command(1, {{"action", "save"}}), "first command accepted");
            for (int i = 0; i < 500 && c.sends < 1; i++)
                nap(1);
            check(c.sends == 1, "first command dispatched");
            bool accepted = false;
            for (int i = 0; i < 500 && !accepted; i++) {
                accepted = t.command(2, {{"action", "recommended"}});
                if (!accepted)
                    nap(1);
            }
            check(accepted && !t.command(3, {{"action", "save"}}), "bounded reservation");
            t.requestStop();
            std::vector<std::string> ids, errors;
            bool terminal = false;
            for (int i = 0; i < 500 && !t.joinIfFinished(); i++) {
                if (auto b = q.take()) {
                    ids.push_back(b->requestId);
                    for (auto &e : b->events) {
                        auto type = e.at("type");
                        if (type == "error")
                            errors.push_back(e.at("value"));
                        if (type == "sessionClosed")
                            terminal = true;
                    }
                    check(q.ack(b->session, b->sequence), "close ack");
                }
                t.wake();
                nap(1);
            }
            check(t.joinIfFinished(), "identified close");
            while (auto b = q.take()) {
                ids.push_back(b->requestId);
                for (auto &e : b->events) {
                    auto type = e.at("type");
                    if (type == "error")
                        errors.push_back(e.at("value"));
                    if (type == "sessionClosed")
                        terminal = true;
                }
                check(q.ack(b->session, b->sequence), "tail ack");
            }
            check(ids == std::vector<std::string>({"cmd:1", "cmd:2", "close"}), "outcome ordering");
            check(errors ==
                      std::vector<std::string>({"session-outcome-unknown", "session-closed-before-send"}),
                  "distinct outcomes");
            check(terminal && c.sends == 1 && c.closes == 1 && !t.command(4, {{"action", "save"}}),
                  "close or retry");
        }
        for (int period : {1, 30, 0}) {
            Counters c;
            VisualPublication v;
            ResponseEffects q(2, 8192);
            using T = SessionThread<Fake>;
            T t([&] { return std::make_unique<Fake>(c, false); }, v, q, 1, 5, false);
            check(t.save(), "save enqueue");
            check(t.speed(2) && t.speed(5), "speed enqueue");
            auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(350);
            int batches = 0, reads = 0;
            bool terminal = false;
            while (std::chrono::steady_clock::now() < deadline) {
                drain(q, batches, terminal);
                if (period && v.read(1))
                    reads++;
                nap(period ? period : 5);
            }
            check(t.pause(true), "pause before stop");
            auto until = std::chrono::steady_clock::now() + std::chrono::milliseconds(200);
            while (std::chrono::steady_clock::now() < until) {
                drain(q, batches, terminal);
                nap(2);
            }
            t.requestStop();
            for (int i = 0; i < 200 && !t.joinIfFinished(); i++) {
                drain(q, batches, terminal);
                t.wake();
                nap(2);
            }
            check(t.joinIfFinished(), "nonblocking close not finished");
            while (q.pending())
                drain(q, batches, terminal);
            check(t.status().phase == T::Phase::Closed && terminal, "normal terminal");
            check(c.closes == 1 && c.wrongThread == 0 && c.saves == 1, "transport ownership/save");
            check(c.sends > 1 && bool(v.read(1)) && (period == 0 || reads > 0),
                  "visual-independent advancement");
        }
        {
            Counters c;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            using T = SessionThread<Fake>;
            T t([&] { return std::make_unique<Fake>(c, false); }, v, q, 2, 5, false);
            nap(120);
            t.requestStop();
            nap(30);
            check(!t.joinIfFinished(), "must retain closing effects");
            int batches = 0;
            bool terminal = false;
            for (int i = 0; i < 200 && !t.joinIfFinished(); i++) {
                drain(q, batches, terminal);
                t.wake();
                nap(2);
            }
            check(t.joinIfFinished(), "closing did not drain");
            while (q.pending())
                drain(q, batches, terminal);
            check(terminal && c.closes == 1, "closing terminal");
        }
        {
            Counters c;
            VisualPublication v;
            ResponseEffects q(4, 8192);
            using T = SessionThread<Fake>;
            T t([&] { return std::make_unique<Fake>(c, false); }, v, q, 4, 5, true);
            nap(80);
            check(c.sends == 0, "initial pause");
            check(t.pause(false), "resume enqueue");
            int batches = 0;
            bool terminal = false;
            for (int i = 0; i < 80 && c.sends == 0; i++) {
                drain(q, batches, terminal);
                nap(2);
            }
            check(c.sends > 0, "resume did not advance");
            t.requestStop();
            for (int i = 0; i < 200 && !t.joinIfFinished(); i++) {
                drain(q, batches, terminal);
                t.wake();
                nap(2);
            }
            check(t.joinIfFinished(), "resume close");
            while (q.pending())
                drain(q, batches, terminal);
            check(terminal, "resume terminal");
        }
        {
            Counters c;
            VisualPublication v;
            ResponseEffects q(2, 8192);
            using T = SessionThread<Fake>;
            T t([&] { return std::make_unique<Fake>(c, true); }, v, q, 3, 5, false);
            int batches = 0;
            bool terminal = false;
            for (int i = 0; i < 200 && !t.joinIfFinished(); i++) {
                drain(q, batches, terminal);
                t.wake();
                nap(2);
            }
            check(t.joinIfFinished(), "unknown did not close");
            while (q.pending())
                drain(q, batches, terminal);
            check(t.status().phase == T::Phase::Error && terminal && c.sends == 1 && c.closes == 1,
                  "unknown error/retry");
        }
        {
            Counters c;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            {
                SessionThread<Fake> t([&] { return std::make_unique<Fake>(c, false); }, v, q, 8, 5, false);
                for (int i = 0; i < 200 && (c.replies < 2 || !q.pending()); ++i)
                    nap(2);
                check(q.pending() == 1 && c.sends == 2 && c.replies == 2, "full before destructor");
                // No reader can unblock the destructor on this thread.
            }
            int batches = 0;
            bool terminal = false;
            while (q.pending())
                drain(q, batches, terminal);
            check(terminal && batches == 3 && c.closes == 1, "destructor dropped tail");
            check(q.begin(9), "restart after teardown");
            check(q.submit(9, 1, "1", "save", {{"save", "abc"}}) == ResponseEffects::Status::accepted &&
                      q.submit(9, 2, "2", "save", {{"save", "def"}}) == ResponseEffects::Status::full,
                  "shutdown capacity leaked");
        }
        std::cout << "PASS: owner thread, visual rates, slow effects, closing and unknown\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
