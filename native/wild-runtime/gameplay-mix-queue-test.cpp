#include "gameplay-mix-queue.h"
#include <chrono>
#include <condition_variable>
#include <iostream>
#include <mutex>
#include <stdexcept>
#include <vector>
void check(bool v, const char *why) {
    if (!v)
        throw std::runtime_error(why);
}
int main() {
    try {
        struct Shared {
            std::mutex mu;
            std::condition_variable cv;
            std::vector<size_t> calls;
            bool release1 = false, release5 = false;
            unsigned wakes = 0;
        } shared;
        auto mix = [&](const GameplayMixQueue::Key &k) {
            std::unique_lock<std::mutex> l(shared.mu);
            shared.calls.push_back(k.window);
            shared.cv.notify_all();
            if (k.window == 1)
                shared.cv.wait_for(l, std::chrono::seconds(5), [&] { return shared.release1; });
            if (k.window == 5)
                shared.cv.wait_for(l, std::chrono::seconds(5), [&] { return shared.release5; });
            if (k.window == 9)
                throw std::runtime_error("synthetic decode failure");
            GameplayMixWindow r;
            r.startFrame = k.window * 4;
            r.endFrame = r.startFrame + 4;
            r.decodedTracks = k.window == 12 ? 9 : k.window == 7 ? 8 : 10;
            r.mutedTracks = k.window == 7 ? 2 : 0;
            r.pcm.assign(k.window == 11 ? 7 : 8, int16_t(k.window));
            return r;
        };
        auto wake = [&] {
            std::lock_guard<std::mutex> l(shared.mu);
            ++shared.wakes;
            shared.cv.notify_all();
        };
        GameplayMixQueue q(mix, wake);
        auto awaitCall = [&](size_t n) {
            std::unique_lock<std::mutex> l(shared.mu);
            check(shared.cv.wait_for(l, std::chrono::seconds(5),
                                     [&] {
                                         return std::find(shared.calls.begin(), shared.calls.end(), n) !=
                                                shared.calls.end();
                                     }),
                  "worker did not enter");
        };
        auto awaitWake = [&](unsigned n) {
            std::unique_lock<std::mutex> l(shared.mu);
            check(shared.cv.wait_for(l, std::chrono::seconds(5), [&] { return shared.wakes >= n; }),
                  "result timeout");
        };
        check(q.begin(1), "begin");
        auto a = q.request({1, "a", "day", 1});
        check(a, "first request");
        awaitCall(1);
        auto b = q.request({1, "a", "night", 2});
        auto c = q.request({1, "a", "attack", 3});
        check(b && c > b && q.request({1, "a", "attack", 3}) == c, "replacement/dedup");
        check(!q.take(), "early result");
        {
            std::lock_guard<std::mutex> l(shared.mu);
            shared.release1 = true;
        }
        shared.cv.notify_all();
        awaitWake(1);
        auto result = q.take();
        check(result && result->ticket == c && result->key.window == 3 && result->window &&
                  result->window->pcm.size() == 8,
              "latest result");
        {
            std::lock_guard<std::mutex> l(shared.mu);
            check(shared.calls == std::vector<size_t>({1, 3}), "replaced work executed");
        }
        auto error = q.request({1, "a", "day", 9});
        awaitWake(2);
        auto failed = q.take();
        check(failed && failed->ticket == error && !failed->window &&
                  failed->error == "synthetic decode failure",
              "failure delivery");
        auto bad = q.request({1, "a", "day", 11});
        awaitWake(3);
        auto truncated = q.take();
        check(truncated && truncated->ticket == bad && !truncated->window &&
                  truncated->error == "incomplete mixed window",
              "incomplete accepted");
        auto incomplete = q.request({1, "a", "day", 12});
        awaitWake(4);
        auto missing = q.take();
        check(missing && missing->ticket == incomplete && !missing->window &&
                  missing->error == "incomplete mixed window",
              "incomplete stems accepted");
        check(q.request({1, "a", "day", 5}), "retire request");
        awaitCall(5);
        auto t = std::chrono::steady_clock::now();
        q.retire(1);
        auto ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t).count();
        check(ms < 100, "retire blocked");
        check(!q.request({1, "a", "day", 7}), "old session admitted");
        check(q.begin(2), "new session");
        auto fresh = q.request({2, "b", "night", 7});
        check(fresh, "new request");
        {
            std::lock_guard<std::mutex> l(shared.mu);
            shared.release5 = true;
        }
        shared.cv.notify_all();
        awaitWake(5);
        auto final = q.take();
        check(final && final->ticket == fresh && final->key.session == 2 && final->window &&
                  final->window->pcm[0] == 7,
              "stale published");
        check(!q.take(), "duplicate publish");
        q.retire(2);
        check(!q.begin(2), "session reused");
        q.shutdown();
        check(!q.request({2, "b", "day", 0}), "shutdown accepted");
        std::cout << "worker replacement/dedup/failure/truncation/retire/session OK; retire_ms=" << ms
                  << "\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
