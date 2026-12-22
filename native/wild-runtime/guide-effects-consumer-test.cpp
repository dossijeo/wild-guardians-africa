#include "guide-effects-consumer.h"
#include <iostream>
#include <stdexcept>
using J = nlohmann::json;
using C = GuideEffectsConsumer;
using Q = ResponseEffects;
void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
struct FakeThread {
    bool full = false;
    int accepted = 0;
    std::uint64_t id = 0;
    J payload;
    bool command(std::uint64_t n, const J &p) {
        if (full)
            return false;
        id = n;
        payload = p;
        ++accepted;
        return true;
    }
};
J result(const char *tool, int seq) {
    return {{"toolKind", tool},
            {"sequence", seq},
            {"target",
             {{"target", std::string(tool) == "center" ? "center-site" : "plant-site"},
              {"kind", std::string(tool) == "center" ? "point" : "tap"},
              {"position", J::array({1, 2, 3})}}}};
}
int main() {
    try {
        C c(7);
        FakeThread thread;
        Q q(1, 8192);
        check(q.begin(7), "begin");
        c.setTool("center");
        thread.full = true;
        check(c.offer(thread, 1) == C::Offer::rejected && !c.pending(), "not admitted");
        thread.full = false;
        check(c.offer(thread, 1) == C::Offer::admitted, "retry");
        check(thread.payload == J{{"action", "tutorialGuide"}, {"toolKind", "center"}}, "center payload");
        check(q.submit(7, 1, "cmd:1", "tutorialGuide", J{{"guide", result("center", 1)}}) ==
                  Q::Status::accepted,
              "queue center");
        check(q.submit(7, 2, "cmd:2", "tutorialGuide", J{{"guide", result("plant", 2)}}) == Q::Status::full,
              "queue full");
        auto first = q.take();
        check(first && c.apply(*first) == C::Apply::applied && c.target() && c.target()->x == 1,
              "center result");
        check(c.apply(*first) == C::Apply::duplicate, "once");
        check(q.ack(7, 1), "ack");
        c.invalidate();
        check(c.offer(thread, 2) == C::Offer::admitted, "pending center");
        c.setTool("plant");
        check(c.offer(thread, 3) == C::Offer::busy, "pending busy");
        check(q.submit(7, 2, "cmd:2", "tutorialGuide", J{{"guide", result("center", 2)}}) ==
                  Q::Status::accepted,
              "stale reply");
        auto old = q.take();
        check(old && c.apply(*old) == C::Apply::stale && !c.target() && !c.pending(), "old discarded");
        check(q.ack(7, 2), "old ack");
        check(c.offer(thread, 3) == C::Offer::admitted && thread.payload["toolKind"] == "plant",
              "plant next");
        check(q.submit(7, 3, "cmd:3", "tutorialGuide", J{{"guide", result("plant", 3)}}) ==
                  Q::Status::accepted,
              "plant reply");
        auto b = q.take();
        check(b && c.apply(*b) == C::Apply::applied && c.target() && c.target()->sequence == 3,
              "plant result");
        check(q.ack(7, 3), "plant ack");
        c.invalidate();
        check(c.offer(thread, 4) == C::Offer::admitted, "cancel request");
        check(q.submit(7, 4, "cmd:4", "tutorialGuide", J{{"error", "session-closed-before-send"}}) ==
                  Q::Status::accepted,
              "cancel reply");
        b = q.take();
        check(b && c.apply(*b) == C::Apply::applied && !c.pending(), "cancel released");
        check(q.ack(7, 4), "cancel ack");
        check(c.offer(thread, 5) == C::Offer::admitted, "retry canceled");
        check(q.finish(7, 5, "close", "normal") == Q::Status::accepted, "close");
        b = q.take();
        check(b && c.apply(*b) == C::Apply::applied && c.closed() && !c.pending() && !c.target(),
              "close clears");
        check(q.ack(7, 5), "close ack");
        check(c.offer(thread, 6) == C::Offer::closed, "no after close");
        C other(8);
        Q::Batch wrong{7, "cmd:1", "tutorialGuide", 1, J::array(), 0};
        check(other.apply(wrong) == C::Apply::wrongSession, "session boundary");
        std::cout << "guide consumer admission, identity, stale, saturation and close PASS\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        return 1;
    }
}
