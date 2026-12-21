#include "response-effects.h"
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <iostream>
#include <mutex>
#include <thread>
#include <vector>
using Q = ResponseEffects;
using Json = Q::Json;
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x)) {                                                                                          \
            std::cerr << "FAIL " << #x << " line=" << __LINE__ << '\n';                                      \
            return 1;                                                                                        \
        }                                                                                                    \
    } while (false)
static bool has(const Json &events, const std::string &kind) {
    for (const auto &e : events)
        if (e.at("type") == kind)
            return true;
    return false;
}
int main() {
    Q q(1, 8192);
    CHECK(q.begin(1));
    Json a = {{"raid", false},
              {"hiring", true},
              {"pauses", Json::array({"hiring"})},
              {"money", 100},
              {"actors", Json::array({"NO_ACTORS"})},
              {"palettes", Json::array({"NO_PALETTES"})},
              {"cues", Json::array({"alert"})},
              {"tutorial",
               {{"presentation", {{"id", "basic.hiring"}}},
                {"hiringNarration", nullptr},
                {"profileRecords", Json::array({"intro"})},
                {"value", nullptr}}}};
    Json b = {{"raid", true},
              {"hiring", false},
              {"pauses", Json::array()},
              {"money", 60},
              {"note", ""},
              {"save", "snapshot-token"},
              {"cues", Json::array({"impact"})},
              {"tutorial",
               {{"presentation", {{"id", "basic.work"}}},
                {"hiringNarration", nullptr},
                {"profileRecords", Json::array({"hiring"})},
                {"value", true}}}};
    CHECK(q.submit(1, 1, "r1", "plant", a) == Q::Status::accepted);
    CHECK(q.submit(1, 1, "r1", "plant", a) == Q::Status::stale);
    CHECK(q.submit(2, 2, "r2", "save", b) == Q::Status::wrongSession);
    CHECK(q.submit(1, 3, "r3", "save", b) == Q::Status::gap);
    CHECK(q.submit(1, 2, "r2", "save", b) == Q::Status::full);
    auto first = q.take();
    CHECK(first && first->sequence == 1);
    CHECK(has(first->events, "cue") && has(first->events, "profile") && has(first->events, "transition"));
    CHECK(first->events.dump().find("NO_ACTORS") == std::string::npos &&
          first->events.dump().find("NO_PALETTES") == std::string::npos);
    CHECK(!q.take());
    CHECK(q.submit(1, 2, "r2", "save", b) == Q::Status::full);
    CHECK(!q.ack(1, 2));
    CHECK(q.ack(1, 1));
    CHECK(q.submit(1, 2, "r2", "save", b) == Q::Status::accepted);
    auto second = q.take();
    CHECK(second && second->sequence == 2 && has(second->events, "save") && has(second->events, "cue") &&
          has(second->events, "tutorialResult"));
    CHECK(second->events.dump().find("snapshot-token") != std::string::npos);
    q.close();
    CHECK(!q.begin(2));
    CHECK(q.ack(1, 2));
    CHECK(q.begin(2));
    CHECK(q.submit(1, 1, "old", "advance", Json::object()) == Q::Status::wrongSession);
    Json large = {{"save", std::string(9000, 's')}};
    CHECK(q.submit(2, 1, "large", "save", large) == Q::Status::oversize);
    CHECK(q.submit(2, 1, "1", "advance",
                   {{"advanceAck", {{"requestId", 2}, {"inputSecondsConsumed", .1}}}}) == Q::Status::invalid);
    CHECK(q.submit(2, 1, "1", "advance", Json::object()) == Q::Status::accepted);
    CHECK(q.finish(2, 2, "stop", "closed") == Q::Status::accepted);
    CHECK(!q.begin(3));
    auto close = q.take();
    CHECK(close && has(close->events, "sessionClosed"));
    CHECK(q.ack(2, 2));
    CHECK(q.begin(3));
    q.close();
    Q terminal(4, 8192);
    CHECK(terminal.begin(4));
    CHECK(terminal.submit(4, 1, "", "advance", Json::object()) == Q::Status::invalid);
    CHECK(terminal.submit(4, 1, "r1", "advance", Json::object()) == Q::Status::accepted);
    CHECK(terminal.pending() == 0);
    CHECK(terminal.submit(4, 2, "r2", "hire", {{"error", "transport failure"}}) == Q::Status::accepted);
    auto err = terminal.take();
    CHECK(err && has(err->events, "error") && has(err->events, "commandResult"));
    CHECK(err->events.dump().find("transport failure") != std::string::npos);
    CHECK(terminal.ack(4, 2));
    terminal.close();
    Q future(4, 8192);
    CHECK(future.begin(5));
    CHECK(future.submit(5, 1, "1", "advance",
                        {{"advanceAck", {{"requestId", 1}, {"inputSecondsConsumed", .15}}}}) ==
          Q::Status::accepted);
    auto ack = future.take();
    CHECK(ack && has(ack->events, "advanceAck"));
    CHECK(future.ack(5, 1));
    CHECK(future.submit(5, 2, "2", "advance",
                        {{"advanceAck", Json::object()}, {"advanceUnconfirmed", Json::object()}}) ==
          Q::Status::invalid);
    CHECK(future.submit(5, 2, "2", "advance", {{"advanceUnconfirmed", {{"requestId", 2}}}}) ==
          Q::Status::accepted);
    auto unknown = future.take();
    CHECK(unknown && has(unknown->events, "advanceUnconfirmed"));
    CHECK(future.ack(5, 2));
    future.close();
    Q concurrent(2, 8192);
    CHECK(concurrent.begin(6));
    std::mutex mutex;
    std::condition_variable cv;
    bool fullSeen = false;
    std::atomic<bool> producerDone{false}, ok{true};
    std::vector<std::uint64_t> received;
    std::thread producer([&] {
        for (std::uint64_t seq = 1; seq <= 80; ++seq) {
            Json j = {{"cues", Json::array({"s" + std::to_string(seq)})}};
            for (;;) {
                auto status = concurrent.submit(6, seq, std::to_string(seq), "advance", j);
                if (status == Q::Status::accepted)
                    break;
                if (status != Q::Status::full) {
                    ok = false;
                    producerDone = true;
                    cv.notify_one();
                    return;
                }
                {
                    std::lock_guard<std::mutex> l(mutex);
                    fullSeen = true;
                }
                cv.notify_one();
                std::this_thread::sleep_for(std::chrono::milliseconds(1));
            }
        }
        producerDone = true;
    });
    std::thread consumer([&] {
        {
            std::unique_lock<std::mutex> l(mutex);
            cv.wait_for(l, std::chrono::seconds(2), [&] { return fullSeen; });
            if (!fullSeen)
                ok = false;
        }
        while (!producerDone || concurrent.pending()) {
            auto item = concurrent.take();
            if (item) {
                received.push_back(item->sequence);
                if (!concurrent.ack(item->session, item->sequence))
                    ok = false;
                std::this_thread::sleep_for(std::chrono::milliseconds(2));
            } else
                std::this_thread::sleep_for(std::chrono::milliseconds(1));
        }
    });
    producer.join();
    consumer.join();
    CHECK(ok && fullSeen && received.size() == 80);
    for (std::size_t i = 0; i < received.size(); ++i)
        CHECK(received[i] == i + 1);
    concurrent.close();
    std::cout << "ordered effect backpressure, identity and slow consumer passed\n";
    return 0;
}
