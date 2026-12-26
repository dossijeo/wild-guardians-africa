#include "campaign-exit-queue.h"
#include <cmath>
#include <iostream>
#include <limits>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>
using namespace wild::motion;
static void check(bool v, const char *why) {
    if (!v)
        throw std::runtime_error(why);
}
int main() {
    try {
        CampaignExitQueue q;
        wild::campaign::ExitView e;
        e.id = "animal-1";
        e.species = "lion";
        e.at = 1.;
        e.transforms.resize(3);
        check(q.offer(e) && q.offer(e) && q.size() == 1, "duplicate");
        auto bad = e;
        bad.transforms[0].v[0] = 1;
        check(!q.offer(bad) && q.size() == 1, "conflicting duplicate");
        bad = e;
        bad.species = "hyena";
        check(!q.offer(bad), "conflicting species");
        bad = e;
        bad.at = std::numeric_limits<double>::quiet_NaN();
        check(!q.offer(bad), "nan time");
        for (int i = 2; i <= 128; i++) {
            auto next = e;
            next.id = "animal-" + std::to_string(i);
            check(q.offer(std::move(next)), "fill");
        }
        auto overflow = e;
        overflow.id = "animal-129";
        check(!q.offer(overflow) && q.size() == 128, "capacity");
        auto newer = e;
        newer.at = 2.;
        check(q.offer(newer) && q.size() == 128, "replacement at capacity");
        q.clear();
        check(q.size() == 0, "clear");
        check(q.offer(e), "session offer");
        auto share = [](const std::string &) { return std::shared_ptr<const AnimalMotion>{}; };
        auto start = [](auto, auto, const PoseView &, double) { return true; };
        check(q.process({}, {}, 1.1, share, start) == 0 && q.size() == 0, "missing actor");
        check(q.offer(e), "offer invalid clock");
        check(q.process({}, {}, std::numeric_limits<double>::quiet_NaN(), share, start) == 1 && q.size() == 0,
              "invalid clock");
        std::cout << "queue limits OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
