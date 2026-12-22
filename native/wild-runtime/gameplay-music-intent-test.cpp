#include "gameplay-music-intent.h"

#include <iostream>
#include <stdexcept>
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
int main() {
    try {
        int rows = 0;
        using Scene = GameplayMusicIntent::Scene;
        struct Case {
            int time;
            Scene normal;
        };
        constexpr Case cases[] = {
            {0, Scene::day}, {299, Scene::day}, {300, Scene::night}, {450, Scene::night}};
        for (int day : {1, 2, 3})
            for (auto [time, normal] : cases)
                for (bool raid : {false, true}) {
                    ++rows;
                    GameplayMusicProjection p;
                    auto v = p.update(true, true, false, day, time, raid, .5f);
                    check(v && v->playing, "initial");
                    check(v->intent.scene == (raid ? Scene::attack : normal) &&
                              v->intent.pack == "aba"[day - 1],
                          "web mismatch");
                    check(!p.update(true, true, false, day, time, raid, .5f), "duplicate");
                    auto paused = p.update(true, true, true, day, time, raid, .5f);
                    check(paused && paused->intent.paused, "suspend");
                    check(!p.update(true, true, true, day, time, raid, .5f), "suspend duplicate");
                    auto resume = p.update(true, true, false, day, time, raid, .5f);
                    check(resume && !resume->intent.paused, "resume");
                    auto stop = p.update(true, false, false, 0, 0, false, 0);
                    check(stop && !stop->playing, "stop");
                    check(!p.update(false, false, false, 0, 0, false, 0), "stop duplicate");
                }
        GameplayMusicProjection p;
        check(bool(p.update(true, true, false, 1, 100, false, .6f)), "day");
        auto night = p.update(true, true, false, 1, 300, false, .6f);
        check(night && night->intent.scene == GameplayMusicIntent::Scene::night, "night transition");
        auto attack = p.update(true, true, false, 1, 300, true, .6f);
        check(attack && attack->intent.scene == GameplayMusicIntent::Scene::attack, "raid transition");
        auto next = p.update(true, true, false, 2, 0, false, .6f);
        check(next && next->intent.pack == 'b' && next->intent.scene == GameplayMusicIntent::Scene::day,
              "next day");
        check(!p.update(true, true, false, 2, 10, false, .6f), "time alone replayed");
        std::cout << "scene selection, repeat, suspend, resume and stop: " << rows << " cases OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
