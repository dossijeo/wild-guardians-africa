#include "session-thread.h"
#include <atomic>
#include <chrono>
#include <iostream>
#include <thread>
using J = ResponseEffects::Json;
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
void nap() { std::this_thread::sleep_for(std::chrono::milliseconds(2)); }
struct Shared {
    std::atomic<int> sends{0}, closed{0};
    std::atomic<bool> release{false}, fail{false};
};
struct Fake {
    Shared &s;
    J command;
    bool busy = false;
    explicit Fake(Shared &x) : s(x) {}
    void send(std::string text) {
        check(!busy, "overlap");
        command = J::parse(text);
        busy = true;
        ++s.sends;
    }
    bool poll(std::string &out) {
        if (!busy || !s.release)
            return false;
        if (s.fail)
            throw std::runtime_error("pipe failed");
        busy = false;
        J reply = {{"money", 5}};
        if (command["action"] == "advance")
            reply["advanceAck"] = {{"requestId", command["requestId"]},
                                   {"inputSecondsConsumed", command["seconds"]}};
        else if (command["action"] == "save")
            reply["save"] = "save-data";
        out = reply.dump();
        return true;
    }
    void close() {
        busy = false;
        ++s.closed;
    }
};
using T = SessionThread<Fake>;
struct Seen {
    int ack = 0, saved = 0, terminal = 0, unknown = 0, cancelled = 0;
};
void consume(ResponseEffects &q, Seen &seen) {
    if (auto b = q.take()) {
        for (const auto &e : b->events) {
            auto ty = e.value("type", std::string{});
            if (ty == "advanceAck")
                ++seen.ack;
            if (ty == "save" && e["value"] == "save-data")
                ++seen.saved;
            if (ty == "sessionClosed") {
                ++seen.terminal;
                if (e["value"] == "unknown")
                    ++seen.unknown;
            }
            if (ty == "error" && e["value"] == "session-closed-before-send")
                ++seen.cancelled;
        }
        check(q.ack(b->session, b->sequence), "ack");
    }
}
void waitSend(Shared &s) {
    for (int i = 0; i < 1000 && s.sends == 0; ++i)
        nap();
    check(s.sends == 1, "first send");
}
void finish(T &t, ResponseEffects &q, Seen &seen) {
    for (int i = 0; i < 1000; i++) {
        consume(q, seen);
        if (t.joinIfFinished()) {
            while (q.pending())
                consume(q, seen);
            return;
        }
        nap();
    }
    throw std::runtime_error("finish timeout");
}
int main() {
    try {
        {
            Shared s;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            T t([&] { return std::make_unique<Fake>(s); }, v, q, 1, 1, false);
            waitSend(s);
            auto before = std::chrono::steady_clock::now();
            t.requestDrainStop();
            check(std::chrono::steady_clock::now() - before < std::chrono::milliseconds(50), "stop blocked");
            check(!t.command(1, J{{"action", "save"}}) && !t.pause(false), "new work admitted");
            for (int i = 0; i < 20; i++)
                nap();
            check(!t.joinIfFinished() && s.sends == 1 && q.pending() == 0, "closed before reply");
            s.release = true;
            Seen seen;
            finish(t, q, seen);
            check(s.sends == 1 && s.closed == 1 && seen.ack == 1 && seen.terminal == 1 && seen.unknown == 0,
                  "advance drain");
        }
        {
            Shared s;
            VisualPublication v;
            ResponseEffects q;
            T t([&] { return std::make_unique<Fake>(s); }, v, q, 2, 1, false);
            waitSend(s);
            t.requestDrainStop();
            s.fail = true;
            s.release = true;
            Seen seen;
            finish(t, q, seen);
            check(s.sends == 1 && seen.terminal == 1 && seen.unknown == 1 &&
                      t.status().phase == T::Phase::Error,
                  "failure not unknown");
        }
        {
            Shared s;
            VisualPublication v;
            ResponseEffects q;
            T t([&] { return std::make_unique<Fake>(s); }, v, q, 3, 1, true);
            for (int i = 0; i < 1000 && t.status().phase != T::Phase::Running; i++)
                nap();
            check(t.command(1, J{{"action", "save"}}), "save admission");
            waitSend(s);
            t.requestDrainStop();
            s.release = true;
            Seen seen;
            finish(t, q, seen);
            check(s.sends == 1 && seen.saved == 1 && seen.terminal == 1 && seen.unknown == 0, "save lost");
        }
        {
            Shared s;
            VisualPublication v;
            ResponseEffects q;
            T t([&] { return std::make_unique<Fake>(s); }, v, q, 4, 1, false);
            waitSend(s);
            t.requestStop();
            Seen seen;
            finish(t, q, seen);
            check(s.sends == 1 && seen.terminal == 1 && seen.unknown == 1, "emergency semantics");
        }
        {
            Shared s;
            VisualPublication v;
            ResponseEffects q;
            T t([&] { return std::make_unique<Fake>(s); }, v, q, 5, 1, false);
            waitSend(s);
            check(t.command(1, J{{"action", "save"}}), "pending save admitted");
            t.requestDrainStop();
            s.release = true;
            Seen seen;
            finish(t, q, seen);
            check(s.sends == 1 && seen.ack == 1 && seen.cancelled == 1 && seen.terminal == 1,
                  "queued command not reported cancelled");
        }
        {
            Shared s;
            VisualPublication v;
            ResponseEffects q;
            T t([&] { return std::make_unique<Fake>(s); }, v, q, 6, 1, false);
            waitSend(s);
            check(t.pause(true), "pause queued");
            check(t.command(1, J{{"action", "save"}}), "save queued");
            s.release = true;
            for (int i = 0; i < 1000 && s.sends < 2; i++)
                nap();
            check(s.sends == 2, "save must be submitted before graceful stop");
            Seen seen;
            for (int i = 0; i < 1000 && seen.saved == 0; i++) {
                consume(q, seen);
                nap();
            }
            check(seen.saved == 1, "saved before stop");
            t.requestDrainStop();
            finish(t, q, seen);
            check(s.sends == 2 && seen.ack == 1 && seen.saved == 1 && seen.terminal == 1,
                  "protected queued save");
        }
        std::cout << "PASS graceful delayed advance failure save emergency\n";
        return 0;
    } catch (std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
