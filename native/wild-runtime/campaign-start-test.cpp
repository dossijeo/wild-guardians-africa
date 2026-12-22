#include "session-thread.h"
#include <atomic>
#include <iostream>
#include <thread>
using J = ResponseEffects::Json;
struct Shared {
    std::atomic<int> sends{0}, starts{0}, advances{0}, closes{0};
    std::atomic<bool> hold{false};
};
struct Fake {
    Shared &s;
    bool busy = false;
    J cmd;
    explicit Fake(Shared &x) : s(x) {}
    void send(std::string x) {
        cmd = J::parse(x);
        ++s.sends;
        if (cmd["action"] == "start")
            ++s.starts;
        else if (cmd["action"] == "advance")
            ++s.advances;
        busy = true;
    }
    bool poll(std::string &out) {
        if (!busy || s.hold)
            return false;
        busy = false;
        if (cmd.contains("reject")) {
            out = J{{"error", "rejected start"}}.dump();
            return true;
        }
        out = J{{"money", 42},
                {"hiring", true},
                {"pauses", J::array({"hiring"})},
                {"tutorial",
                 {{"presentation", {{"id", "basic.introduction"}, {"language", cmd["tutorial"]["language"]}}},
                  {"profileRecords", J::array({"basic.introduction"})}}}}
                  .dump();
        return true;
    }
    void close() {
        ++s.closes;
        busy = false;
    }
};
void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
void wait() { std::this_thread::sleep_for(std::chrono::milliseconds(2)); }
int main() {
    try {
        for (auto lang : {"es", "en"}) {
            Shared s;
            VisualPublication v;
            ResponseEffects q;
            using T = SessionThread<Fake>;
            J req = {{"action", "start"},
                     {"snapshot", "snapshot"},
                     {"tutorial", {{"enabled", true}, {"seen", J::array()}, {"language", lang}}}};
            T t([&] { return std::make_unique<Fake>(s); }, v, q, 1, 1, false, std::nullopt, req);
            for (int i = 0; i < 500 && t.status().phase == T::Phase::Starting; ++i)
                wait();
            check(t.status().phase == T::Phase::Running, "startup");
            check(s.starts == 1 && s.advances == 0 && t.status().clock.paused, "start once and paused");
            auto view = v.read(1);
            check(view && J::parse(view->latest->payload)["hiring"] == true, "initial visual");
            auto batch = q.take();
            check(batch && batch->action == "start", "initial effects");
            bool tut = false, hiring = false;
            for (auto &e : batch->events) {
                if (e.value("field", "") == "tutorial.presentation")
                    tut = e["value"]["language"] == lang;
                if (e.value("field", "") == "hiring")
                    hiring = e["value"] == true;
            }
            check(tut && hiring, "tutorial and hiring");
            check(q.ack(1, batch->sequence), "ack");
            t.requestStop();
            for (int i = 0; i < 500 && !t.joinIfFinished(); ++i) {
                if (auto b = q.take())
                    q.ack(1, b->sequence);
                wait();
            }
            check(t.joinIfFinished(), "close");
        }
        {
            Shared s;
            s.hold = true;
            VisualPublication v;
            ResponseEffects q;
            using T = SessionThread<Fake>;
            J req = {{"action", "start"}};
            T t([&] { return std::make_unique<Fake>(s); }, v, q, 2, 1, true, std::nullopt, req);
            for (int i = 0; i < 500 && s.starts == 0; i++)
                wait();
            check(!t.pause(false) && !t.save() && !t.command(1, J{{"action", "save"}}),
                  "controls during startup");
            t.requestStop();
            for (int i = 0; i < 500 && !t.joinIfFinished(); ++i)
                wait();
            check(t.joinIfFinished() && s.starts == 1 && s.advances == 0 && s.closes == 1,
                  "stop with no reader");
        }
        {
            VisualPublication v;
            ResponseEffects q;
            using T = SessionThread<Fake>;
            T t([]() -> std::unique_ptr<Fake> { throw std::runtime_error("open failed"); }, v, q, 3, 1, true,
                std::nullopt, J{{"action", "start"}});
            for (int i = 0; i < 500 && t.status().phase == T::Phase::Starting; i++)
                wait();
            check(t.status().phase == T::Phase::Error && t.status().error == "open failed", "opening error");
            for (int i = 0; i < 500 && !t.joinIfFinished(); ++i)
                wait();
            check(t.joinIfFinished(), "error join");
        }
        {
            Shared s;
            VisualPublication v;
            ResponseEffects q(1);
            using T = SessionThread<Fake>;
            T t([&] { return std::make_unique<Fake>(s); }, v, q, 4, 1, false, std::nullopt,
                J{{"action", "start"}, {"reject", true}});
            for (int i = 0; i < 500 && !t.joinIfFinished(); ++i)
                wait();
            check(t.joinIfFinished() && t.status().phase == T::Phase::Error &&
                      t.status().error == "rejected start" && !v.read(4),
                  "rejected startup");
            auto b = q.take();
            check(b && b->sequence == 1 && b->action == "start" && q.ack(4, 1), "rejected start delivery");
            auto end = q.take();
            check(end && end->sequence == 2 && end->action == "sessionClose" && s.starts == 1 &&
                      s.advances == 0,
                  "terminal after rejection");
        }
        std::cout << "PASS startup ES EN hiring pause close open-error\n";
        return 0;
    } catch (std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
