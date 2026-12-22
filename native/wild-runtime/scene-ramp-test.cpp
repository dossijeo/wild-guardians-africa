#include "gameplay-scene-ramp.h"
#include <iostream>
using namespace gameplay_scene;
void check(bool v, const char *m) {
    if (!v)
        throw std::runtime_error(m);
}
bool near(double a, double b) { return std::abs(a - b) < 1e-8; }
int main() {
    try {
        Policy p{110, 1.437, 1, 2, {}};
        p.anchor[2] = true;
        Levels old{}, target{};
        old[2] = .8;
        target[0] = 1;
        target[1] = .5;
        target[2] = .4;
        RampPlan s(p, old, 0);
        s.transition(target, 0);
        check(s.pending().size() == 3, "diff");
        check(s.pending()[0].track == 0 && s.pending()[1].track == 1 && s.pending()[2].track == 2,
              "priority");
        check(near(s.pending()[0].when, 1.437), "grid");
        check(near(s.pending()[1].when, 1.437 + 240. / 110), "stagger");
        s.advance(1.3);
        check(near(s.value(0, 1.437), 0) && near(s.value(0, 2.437), .5) && near(s.value(0, 3.437), 1),
              "ramp");
        std::array<std::array<int16_t, 2>, tracks> pcm{};
        pcm[0] = {1000, -1000};
        pcm[2] = {2000, 2000};
        auto x = mix(pcm, s, 2.437, 1);
        check(x[0] == 2100 && x[1] == 1100, "pcm mix");
        Levels next = old;
        next[0] = 0;
        s.transition(next, 2.437);
        check(s.pending().size() == 1 && s.pending()[0].track == 0, "cancel pending");
        auto time = s.pending()[0].when;
        s.advance(time - .1);
        const auto before = s.value(0, time);
        check(near(before, 1), "old ramp continuity");
        check(near(s.value(0, time + 1), .5), "reverse fade");
        bool bad = false;
        try {
            s.transition(target, std::numeric_limits<double>::quiet_NaN());
        } catch (const std::invalid_argument &) {
            bad = true;
        }
        check(bad, "nan");
        std::cout << "grid, priority, PCM, stagger and interrupted active ramp OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << "\n";
        return 1;
    }
}
