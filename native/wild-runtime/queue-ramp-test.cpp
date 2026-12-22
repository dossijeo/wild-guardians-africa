#include "gameplay-mix-queue.h"
#include <chrono>
#include <iostream>
void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
int main(int argc, char **argv) {
    try {
        if (argc == 2) {
            auto dir = std::filesystem::u8path(argv[1]);
            GameplayMixQueue q(dir);
            auto index = loadGameplayMusicIndex(dir);
            uint64_t session = 0;
            for (const std::string pack : {"a", "b"}) {
                check(q.begin(++session), "real begin");
                auto levels = index.at("packs")
                                  .at(pack)
                                  .at("policy")
                                  .at("levels")
                                  .at("day")
                                  .get<gameplay_scene::Levels>();
                gameplay_scene::RampPlan plan({110, 1.437, 1, 2, {}}, levels, 0);
                auto fetch = [&](GameplayMixQueue::Key k) {
                    auto ticket = q.request(k);
                    check(ticket != 0, "real request");
                    auto limit = std::chrono::steady_clock::now() + std::chrono::seconds(15);
                    while (std::chrono::steady_clock::now() < limit) {
                        if (auto r = q.take()) {
                            if (!r->error.empty())
                                throw std::runtime_error(r->error);
                            check(r->ticket == ticket && r->window.has_value(), "real ticket");
                            return std::move(*r);
                        }
                        std::this_thread::sleep_for(std::chrono::milliseconds(2));
                    }
                    throw std::runtime_error("real mix timeout");
                };
                auto first = fetch({session, pack, "day", 0, false, 0, plan});
                auto direct = fetch({session, pack, "day", 0});
                check(first.ramp && first.window->pcm == direct.window->pcm, "real static equality");
                auto clock = first.window->endFrame;
                first.ramp->transition(index.at("packs")
                                           .at(pack)
                                           .at("policy")
                                           .at("levels")
                                           .at("attack")
                                           .get<gameplay_scene::Levels>(),
                                       double(clock) / 48000.);
                auto second = fetch({session, pack, "attack", 1, false, clock, first.ramp});
                auto day = fetch({session, pack, "day", 1});
                check(second.ramp && second.window->startFrame == clock &&
                          second.window->pcm != day.window->pcm,
                      "real transition");
                const auto last = index.at("packs").at(pack).at("tracks").at(0).at("windows").size() - 1;
                auto fixedWrap = fetch({session, pack, "day", last, true});
                auto rampWrap = fetch({session, pack, "day", last, true, clock, plan});
                check(rampWrap.ramp && rampWrap.window->pcm == fixedWrap.window->pcm &&
                          rampWrap.window->startFrame == fixedWrap.window->startFrame &&
                          rampWrap.window->endFrame == fixedWrap.window->endFrame &&
                          rampWrap.window->scratchPeakBytes <= fixedWrap.window->scratchPeakBytes,
                      "constant wrap parity/budget");
                const auto fade = fixedWrap.window->endFrame - fixedWrap.window->startFrame;
                check(fade < direct.window->endFrame, "expected a partial first window");
                auto partial = fetch({session, pack, "day", 0, false, fixedWrap.window->endFrame,
                                      rampWrap.ramp, fade, direct.window->endFrame - fade});
                check(partial.window->startFrame == fade &&
                          partial.window->endFrame == direct.window->endFrame &&
                          std::equal(partial.window->pcm.begin(), partial.window->pcm.end(),
                                     direct.window->pcm.begin() + 2 * fade, direct.window->pcm.end()),
                      "repeated or dropped samples after fade");
                check(!q.request({session, pack, "day", last, true, clock, plan, 1, 1}), "partial wrap");
                check(!q.request({session, pack, "day", 0, false, clock, {}, 1, 1}), "static slice");
                check(!q.request({session, pack, "day", 0, false, clock, plan, 0, 0}), "empty slice");
                auto attackWrap = fetch({session, pack, "attack", last, true, clock, first.ramp});
                check(attackWrap.ramp && attackWrap.window->pcm != fixedWrap.window->pcm, "seam transition");
                std::cout << "PASS real ramp queue " << pack << " at " << clock << std::endl;
            }
        }
        std::mutex mu;
        std::condition_variable cv;
        bool entered = false, release = false;
        auto normal = [](const auto &k) {
            GameplayMixWindow w;
            w.startFrame = k.window * 480;
            w.endFrame = w.startFrame + 480;
            w.mutedTracks = 10;
            w.pcm.assign(960, 0);
            return w;
        };
        auto ramp = [&](const GameplayMixQueue::Key &k) {
            if (k.clock == 999) {
                std::unique_lock<std::mutex> l(mu);
                entered = true;
                cv.notify_all();
                cv.wait_for(l, std::chrono::seconds(3), [&] { return release; });
            }
            auto w = normal(k);
            auto p = *k.ramp;
            p.advance(double(k.clock + 479) / 48000.);
            return GameplayRampWindow{std::move(w), std::move(p)};
        };
        GameplayMixQueue q(normal, {}, ramp);
        gameplay_scene::Levels l{};
        gameplay_scene::Policy pol{110, 1.437, 1, 2, {}};
        gameplay_scene::RampPlan plan(pol, l, 0);
        check(q.begin(1), "begin");
        auto wait = [&]() {
            auto end = std::chrono::steady_clock::now() + std::chrono::seconds(3);
            std::optional<GameplayMixQueue::Result> r;
            while (!(r = q.take())) {
                check(std::chrono::steady_clock::now() < end, "timeout");
                std::this_thread::sleep_for(std::chrono::milliseconds(2));
            }
            return *std::move(r);
        };
        GameplayMixQueue::Key k{1, "a", "day", 0, false, 0, plan};
        auto t = q.request(k);
        check(t, "ramp request");
        auto r = wait();
        check(r.ticket == t && r.window && r.ramp, "first result");
        k.window = 1;
        k.clock = 480;
        k.ramp = *r.ramp;
        auto t2 = q.request(k);
        r = wait();
        check(r.ticket == t2 && r.window && r.ramp && r.key.clock == 480, "second result");
        k.clock = 999;
        auto delayed = q.request(k);
        check(delayed, "delayed");
        {
            std::unique_lock<std::mutex> g(mu);
            check(cv.wait_for(g, std::chrono::seconds(2), [&] { return entered; }), "no worker");
        }
        check(q.request(k) != delayed, "ramp deduplicated");
        q.retire(1);
        check(q.begin(2), "begin second");
        auto n = q.request({2, "a", "day", 0, false});
        {
            std::lock_guard<std::mutex> g(mu);
            release = true;
        }
        cv.notify_all();
        r = wait();
        check(r.ticket == n && r.window && !r.ramp && r.key.session == 2, "stale leak");
        q.shutdown();
        std::cout << "two ramp windows, atomic plan, stale retirement and static path OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << "\n";
        return 1;
    }
}
