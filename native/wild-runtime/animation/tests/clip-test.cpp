#include "../clip.h"
#include "../../motion/pose.h"
#include <cmath>
#include <cstdio>
#include <exception>
#include <limits>
#include <vector>

int main() {
    using namespace wild::animation;
    using wild::motion::Transform;
    int failures = 0;
    auto check = [&](bool ok, const char *message) {
        if (!ok) {
            std::fprintf(stderr, "FAIL: %s\n", message);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-5; };
    Transform rest[2], out[2], other[2];
    rest[0].v[1] = 4;
    rest[1].v[2] = 7;
    rest[1].v[7] = 2;
    Clip identity(2, {});
    check(identity.duration() == 0, "empty duration");
    check(identity.sample(0, rest, out, 2), "identity sample");
    check(out[0].v == rest[0].v && out[1].v == rest[1].v, "identity restores rest");
    std::vector<Track> tracks{
        {0, Channel::Translation, true, {0, 1, 2}, {0, 4, 0, 2, 6, 0, 4, 8, 0}},
        {0, Channel::Rotation, false, {0, 2}, {0, 0, 0, 1, 0, 1, 0, 0}},
        {1, Channel::Scale, false, {0, 2}, {2, 1, 1, 4, 3, 1}},
    };
    Clip clip(2, tracks);
    check(near(clip.duration(), 2), "duration");
    check(clip.sample(.5, rest, out, 2), "intermediate sample");
    check(near(out[0].v[0], 0) && near(out[0].v[1], 4), "STEP before key");
    check(near(out[1].v[7], 2.5) && near(out[1].v[8], 1.5), "linear scale vec3");
    check(near(out[0].v[4], std::sin(3.141592653589793 / 8)) &&
              near(out[0].v[6], std::cos(3.141592653589793 / 8)),
          "quaternion slerp");
    check(near(out[1].v[2], 7), "unanimated translation restored");
    check(clip.sample(1, rest, other, 2), "exact key sample");
    check(near(other[0].v[0], 2) && near(other[0].v[1], 6), "STEP exact key");
    check(near(out[0].v[0], 0), "actor outputs independent");
    check(clip.sample(20, rest, out, 2), "sample past end");
    check(near(out[0].v[0], 4) && near(out[1].v[7], 4), "clamps final key");
    check(clip.sample(0, rest, out, 2) && near(out[0].v[0], 0) && near(out[1].v[7], 2),
          "backward sample resets channels");
    check(!clip.sample(0, rest, out, 1), "reject incomplete bone output");
    check(!clip.sample(0, nullptr, out, 2), "reject missing rest");
    check(!clip.sample(0, rest, nullptr, 2), "reject missing output");
    check(!clip.sample(std::numeric_limits<double>::quiet_NaN(), rest, out, 2), "reject NaN time");
    auto rejects = [](std::vector<Track> t) {
        try {
            Clip invalid(2, std::move(t));
        } catch (const std::exception &) {
            return true;
        }
        return false;
    };
    check(rejects({{0, Channel::Translation, false, {0, 1}, {0, 0, 0, 1, 1}}}), "reject incomplete values");
    check(rejects({{0, Channel::Translation, false, {0, 1}, {0, 0, 0, 1, 1, 1}},
                   {0, Channel::Translation, true, {0, 1}, {0, 0, 0, 1, 1, 1}}}),
          "reject duplicate channel");
    check(rejects({{0, Channel::Translation, false, {0, 0}, {0, 0, 0, 1, 1, 1}}}), "reject duplicate times");
    check(rejects({{0, Channel::Translation, false, {1, .5f}, {0, 0, 0, 1, 1, 1}}}),
          "reject decreasing times");
    check(rejects({{2, Channel::Translation, false, {0}, {0, 0, 0}}}), "reject bone out of range");
    Clip opposite(2, {{0, Channel::Rotation, false, {0, 1}, {0, 0, 0, 1, 0, 0, 0, -1}}});
    check(opposite.sample(.5, rest, out, 2) && out[0].v[6] == 1, "antipodal keys");
    check(!clip.sample(1, rest, rest, 2), "rest must not alias output");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
