#include "audio-effects-consumer.h"
#include <cassert>
#include <cmath>
#include <iostream>
#include <stdexcept>
#include <vector>
using J = nlohmann::json;
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
struct Sink {
    std::vector<std::string> calls;
    bool fail = false;
    void cue(const std::string &c) {
        calls.push_back("cue:" + c);
        if (fail)
            throw std::runtime_error("sink");
    }
    void field(const std::string &k, const std::string &w, const std::string &t, const std::string &p,
               float gain) {
        check(w == "w" && t == "t" && p == "p", "identity");
        check(std::abs(gain - (k == "contact-stop" ? 1.f : .5f)) < .0001f, "gain");
        calls.push_back("field:" + k);
    }
    void close() { calls.push_back("close"); }
};
J edge(const char *k) {
    return {{"kind", k}, {"workerId", "w"}, {"taskId", "t"}, {"targetId", "p"},
            {"x", 24},   {"z", 0},          {"gain", .35}};
}
int main() {
    try {
        using S = AudioEffectsConsumer::Status;
        ResponseEffects q(8, 4 * 1024 * 1024);
        check(q.begin(7), "begin");
        J reply = {{"cues", J::array({"npc_hit"})},
                   {"waterAudio", J::array({edge("soil")})},
                   {"sowAudio", J::array({edge("farm_sow")})},
                   {"harvestAudio", J::array({edge("contact-stop")})},
                   {"save", std::string(2 * 1024 * 1024, 'x')}};
        check(q.submit(7, 1, "cmd:1", "save", reply) == ResponseEffects::Status::accepted, "submit");
        auto b = q.take();
        check(bool(b), "take");
        const auto &data = b->events.back().at("value").get_ref<const std::string &>();
        auto ptr = data.data();
        AudioEffectsConsumer c(7);
        Sink sink;
        auto r = c.apply(*b, 0, 0, sink);
        check(r.status == S::applied && r.failures == 0, "apply");
        check(sink.calls == std::vector<std::string>(
                                {"cue:npc_hit", "field:soil", "field:farm_sow", "field:contact-stop"}),
              "order");
        check(ptr == data.data() && data.size() == 2 * 1024 * 1024, "save modified");
        check(q.pending() == 1, "consumer acknowledged");
        check(c.apply(*b, 0, 0, sink).status == S::duplicate && sink.calls.size() == 4, "replayed");
        check(q.ack(7, 1), "owner ack");
        ResponseEffects::Batch wrong{8, "x", "advance", 2, J::array(), 0};
        check(c.apply(wrong, 0, 0, sink).status == S::wrongSession, "session");
        ResponseEffects::Batch invalid{7,
                                       "x",
                                       "advance",
                                       2,
                                       J::array({{{"type", "cue"}, {"value", "npc_hit"}},
                                                 {{"type", "waterAudio"}, {"value", J::object()}}}),
                                       0};
        check(c.apply(invalid, 0, 0, sink).status == S::invalid && sink.calls.size() == 4, "preflight");
        ResponseEffects::Batch fail{7, "x", "advance", 2, J::array({{{"type", "cue"}, {"value", "npc_hit"}}}),
                                    0};
        sink.fail = true;
        auto f = c.apply(fail, 0, 0, sink);
        check(f.status == S::applied && f.failures == 1, "sink failure");
        check(c.apply(fail, 0, 0, sink).status == S::duplicate && sink.calls.size() == 5, "exception replay");
        check(c.apply(*b, 0, 0, sink).status == S::outOfOrder, "old sequence");
        sink.fail = false;
        check(q.submit(7, 2, "2", "advance", J::object()) == ResponseEffects::Status::accepted,
              "empty sequence");
        check(q.finish(7, 3, "close", "done") == ResponseEffects::Status::accepted, "finish");
        auto end = q.take();
        check(end && c.apply(*end, 0, 0, sink).status == S::applied && c.closed() &&
                  sink.calls.back() == "close",
              "close");
        check(c.apply(*end, 0, 0, sink).status == S::duplicate, "close duplicate");
        check(q.ack(7, 3), "close ack");
        ResponseEffects::Batch later{7, "x", "advance", 4, J::array(), 0};
        check(c.apply(later, 0, 0, sink).status == S::closed, "after close");
        std::cout << "session/order/duplicate/close, 2 MiB save borrowed, failure at-most-once OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
