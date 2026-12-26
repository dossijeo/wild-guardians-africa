#include "frame-session.h"
#include <cmath>
#include <atomic>
#include <thread>
#include <cstring>
#include <iostream>
#include <stdexcept>
#include <vector>
using namespace wild::campaign;
using Json = nlohmann::json;
static void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
static Json frame(unsigned seq, double time, bool physical = false, const char *species = "lion") {
    Json j = {{"elapsed", time},
              {"palettes", Json::array()},
              {"actors", Json::array({physical ? Json::array({"animal-1", species, "run", 0, 0, 0, 0})
                                               : Json{{"id", "animal-1"}, {"species", species}}})},
              {"impactOwners", {{"session", "S"}, {"seq", seq}, {"rows", Json::array()}}}};
    if (physical)
        j["impactOwners"]["rows"].push_back({{"id", "animal-1"},
                                             {"species", species},
                                             {"phase", "falling"},
                                             {"since", time},
                                             {"palette", false},
                                             {"joints", 1}});
    return j;
}
static void f64(std::vector<uint8_t> &b, std::size_t offset, double x) {
    std::uint64_t u;
    std::memcpy(&u, &x, 8);
    for (int i = 0; i < 8; i++)
        b[offset + i] = std::uint8_t(u >> (8 * i));
}
static std::vector<uint8_t> exitBytes() {
    std::vector<uint8_t> b(240);
    for (int n = 0; n < 3; n++)
        for (int k = 6; k < 10; k++)
            f64(b, n * 80 + k * 8, 1.);
    return b;
}
static void withExit(Json &j, double at) {
    j["impactOwners"]["exits"] =
        Json::array({{{"id", "animal-1"}, {"species", "lion"}, {"at", at}, {"bones", 1}}});
}
int main() {
    try {
        FrameSession session;
        auto j = frame(1, 1.);
        withExit(j, 1.);
        auto bytes = exitBytes();
        session.accept(j, bytes);
        auto a = session.publish();
        check(a && a->exits.size() == 1 && a->poses.empty(), "initial exit");
        auto identity = a->exits[0];
        check(session.publish() == a, "same snapshot identity");
        auto one = session.takeExits();
        check(one.size() == 1 && session.takeExits().empty(), "one-shot compatibility");
        std::atomic<bool> valid{true};
        std::thread consumer([a, &valid] {
            for (int i = 0; i < 10000; ++i)
                if (a->exits.size() != 1 || a->exits[0]->id != "animal-1" ||
                    a->exits[0]->transforms.size() != 3)
                    valid.store(false);
        });
        auto b = frame(2, 1.1);
        session.accept(b, {});
        auto second = session.publish();
        consumer.join();
        check(valid.load(), "immutable cross-thread lifetime");
        check(second && second->exits.size() == 1 && second->exits[0] == identity, "coalesced exit identity");
        auto duplicate = frame(3, 1.2);
        withExit(duplicate, 1.);
        session.accept(duplicate, bytes);
        check(session.publish()->exits[0] == identity, "repeat identity");
        auto corrupt = frame(4, 1.21);
        withExit(corrupt, 1.);
        auto altered = bytes;
        f64(altered, 0, 3.);
        bool threw = false;
        try {
            session.accept(corrupt, altered);
        } catch (...) {
            threw = true;
        }
        check(threw && session.publish()->exits[0] == identity, "corrupt rejection atomic");
        auto expired = frame(4, 1.31);
        session.accept(expired, {});
        check(!session.publish(), "expiry");
        check(identity->transforms.size() == 3 && a->exits[0] == identity, "retained lifetime");
        session.reset();
        j = frame(1, 2.);
        withExit(j, 2.);
        session.accept(j, bytes);
        auto old = session.publish();
        auto changed = frame(2, 2.1, false, "hyena");
        session.accept(changed, {});
        check(!session.publish(), "species eviction");
        session.reset();
        j = frame(1, 3.);
        withExit(j, 3.);
        session.accept(j, bytes);
        old = session.publish();
        auto attack = frame(2, 3.1, true);
        std::vector<uint8_t> pose(88);
        session.accept(attack, pose);
        auto active = session.publish();
        check(active && active->poses.size() == 1 && active->exits.empty() && active->find("animal-1"),
              "new impact eviction");
        check(old->exits.size() == 1, "snapshot independent");
        session.reset();
        j = frame(1, 4.);
        withExit(j, 4.);
        session.accept(j, bytes);
        session.publish();
        auto absent = frame(2, 4.1);
        absent["actors"] = Json::array();
        session.accept(absent, {});
        check(!session.publish(), "disappearance");
        std::cout << "frame-body OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
