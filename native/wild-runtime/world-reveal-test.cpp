#include <array>
#include "world-reveal.h"
#include <cmath>
#include <iostream>
int main() {
    WorldReveal reveal;
    for (bool reduced : {false, true}) {
        reveal.start(reduced);
        reveal.tick(.1f);
        if (!reveal.moving() || reveal.progress() != 0)
            return 5;
        reveal.tick(reduced ? .06f : .7f);
        if (std::abs(reveal.progress() - .5f) > .0001f)
            return 6;
        reveal.tick(reduced ? .06f : .7f);
        if (reveal.moving() || reveal.progress() != 1)
            return 7;
        reveal.start(reduced);
        reveal.tick(.1f);
        if (reveal.gardenOpacity() != 1.f)
            return 9;
        reveal.tick(reduced ? .03f : .09f);
        if (std::abs(reveal.gardenOpacity() - .5f) > .0001f)
            return 10;
        reveal.tick(reduced ? .03f : .09f);
        if (reveal.gardenOpacity() != 0.f || !reveal.moving())
            return 11;
        reveal.start(reduced);
        reveal.finish();
        if (reveal.moving() || reveal.gardenOpacity() != 0.f)
            return 8;
    }
    WorldCamera f{3, 5, -4, .8f, .68f, 22};
    auto eye = [](const WorldCamera &c) {
        return std::array<float, 3>{c.x + std::sin(c.yaw) * std::cos(c.pitch) * c.distance,
                                    c.y + std::sin(c.pitch) * c.distance,
                                    c.z + std::cos(c.yaw) * std::cos(c.pitch) * c.distance};
    };
    auto e = eye(f);
    for (float t : {0.f, .5f, 1.f}) {
        auto c = worldRevealCamera(f, t);
        auto p = eye(c);
        for (int i = 0; i < 3; i++)
            if (std::abs(p[i] - e[i]) > .0001f)
                return 1;
        if (c.yaw != f.yaw)
            return 2;
        if (t == 0 && c.pitch >= 0)
            return 3;
        if (t == 1 &&
            (c.x != f.x || c.y != f.y || c.z != f.z || c.pitch != f.pitch || c.distance != f.distance))
            return 4;
    }
    std::cout << "camera eye, sky and final PASS\n";
}
