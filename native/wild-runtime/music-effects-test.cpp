#include "response-effects.h"
#include <stdexcept>
#include <iostream>
using J = nlohmann::json;
void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
int main() {
    try {
        ResponseEffects q(1, 65536, true);
        check(q.begin(1), "begin");
        J one = {{"music", {{"sequence", 1}, {"facts", J::array({J::array({"Dawn", "x", 1})})}}}};
        check(q.submit(1, 1, "1", "start", one) == ResponseEffects::Status::accepted, "first");
        J two = {{"music", {{"sequence", 2}, {"facts", J::array()}}}};
        check(q.submit(1, 2, "2", "advance", two, true) == ResponseEffects::Status::full, "backpressure");
        auto a = q.take(1);
        check(a && a->events.at(0).at("value") == one.at("music"), "first event");
        check(q.ack(1, a->sequence), "ack");
        check(q.submit(1, 2, "2", "advance", two, true) == ResponseEffects::Status::accepted, "retry");
        auto b = q.take(1);
        check(b && b->events.size() == 1 && b->events.at(0).at("value") == two.at("music"), "second event");
        check(q.ack(1, b->sequence), "ack second");
        check(q.submit(1, 3, "3", "advance", J{{"music", 42}}) == ResponseEffects::Status::invalid,
              "invalid music");
        check(q.submit(1, 3, "3", "advance", J::object()) == ResponseEffects::Status::accepted,
              "retry after invalid");
        std::cout << "music ordered and backpressure passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
