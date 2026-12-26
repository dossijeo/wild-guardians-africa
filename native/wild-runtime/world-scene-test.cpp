#include "world-scene.h"
#include <iostream>
#include <stdexcept>
#include <limits>
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
bool near(float a, float b) { return std::abs(a - b) < 1e-5f; }
int main() {
    try {
        wild::WorldScene s{};
        s.viewForward[3] = 9;
        s.eyeNight[0] = 7;
        check(wild::setWorldView(s, 0, 0, -2, 1600, 800), "horizontal");
        float k = std::tan(20.f * 3.14159265f / 180.f);
        check(near(s.viewForward[2], -1) && near(s.viewRight[0], 2 * k) && near(s.viewUp[1], k), "axis");
        check(s.viewForward[3] == 9 && s.eyeNight[0] == 7, "unrelated fields");
        check(wild::setWorldView(s, 1, 10000, 0, 800, 800), "high pitch");
        check(near(s.viewRight[2], k) && s.viewUp[0] < 0, "orientation");
        auto saved = s;
        check(!wild::setWorldView(s, 0, 1, 0, 800, 800), "vertical");
        check(s.viewForward[0] == saved.viewForward[0], "invalid mutation");
        check(!wild::setWorldView(s, 0, 0, 0, 1, 1) &&
                  !wild::setWorldView(s, std::numeric_limits<float>::quiet_NaN(), 0, 1, 1, 1) &&
                  !wild::setWorldView(s, 0, 0, 1, 0, 1),
              "invalid inputs");
        check(wild::worldNight(0, 1) == 0 && wild::worldNight(0, 2) == 1 && wild::worldNight(300, 2) == 0 &&
                  wild::worldNight(310, 1) == 1,
              "night endpoints");
        check(wild::worldNight(300.1, 1) > 0 && wild::worldNight(.1, 2) > 0, "night interpolation");
        std::cout << "PASS world scene axes and day/night\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
