#define WILD_HUD_TEST 1
#include "world-controls.h"
#include <cmath>
#include <iostream>
#include <limits>
float WorldFrame::heightAt(float x, float z) const { return .03f * x + .01f * z; }
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x)) {                                                                                          \
            std::cerr << "FAIL " << #x << " line " << __LINE__ << '\n';                                      \
            return 1;                                                                                        \
        }                                                                                                    \
    } while (false)
static void key(WorldControls &c, SDL_Keycode k) {
    SDL_Event e{};
    e.type = SDL_EVENT_KEY_DOWN;
    e.key.key = k;
    c.event(e);
}
int main() {
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}}) {
        WorldFrame frame;
        Campaign campaign;
        Preferences pref;
        WorldControls c;
        c.resize(size.first, size.second);
        c.open(frame, campaign, pref);
        c.live.available = true;
        c.live.active = true;
        c.live.canCenter = true;
        CHECK(c.guideTool().empty());
        CHECK(!c.guideProjection(0, 0, c.camera));
        key(c, SDLK_B);
        CHECK(c.guideTool() == "center");
        WorldCamera cam{};
        cam.x = cam.y = cam.z = 0;
        cam.yaw = 0;
        cam.pitch = .72f;
        cam.distance = 25;
        auto center = c.guideProjection(0, 0, cam);
        CHECK(center);
        CHECK(std::abs(center->x - size.first * .5f) < .01f);
        CHECK(std::abs(center->y - size.second * .5f) < .01f);
        auto right = c.guideProjection(1, 0, cam);
        CHECK(right && right->x > center->x);
        auto zoom = cam;
        zoom.distance = 38;
        zoom.pitch = 1.08f;
        auto intro = c.guideProjection(1, 0, zoom);
        CHECK(intro && intro->x > center->x && intro->x < right->x);
        auto turn = cam;
        turn.yaw = 1.57079632679f;
        auto turnRight = c.guideProjection(0, -1, turn);
        CHECK(turnRight && turnRight->x > center->x);
        CHECK(!c.guideProjection(0, 100, cam));
        CHECK(!c.guideProjection(10000, 0, cam));
        CHECK(!c.guideProjection(std::numeric_limits<float>::quiet_NaN(), 0, cam));
        wild::render::GuideTravel travel;
        CHECK(travel.update(7, false, .5f) && travel.age == .06f);
        CHECK(!travel.update(7, true, .05f) && travel.age == .06f);
        CHECK(!travel.update(7, false, .06f) && travel.age == .12f);
        CHECK(travel.update(8, false, 0) && travel.age == 0);
        struct Target { float x, y, z; };
        struct Origin { float x, y, w, h; };
        const auto launch = [&] {
            return travel.pose(Target{4, 0, 2}, cam, size.first, size.second, Origin{0, 0, 88, 88},
                               [](float, float) { return 0.f; });
        };
        travel = {};
        for (int i = 0; i < 642; ++i) travel.update(0, false, .01f);
        const float portrait = travel.seconds();
        CHECK(std::abs(portrait - 6.42f) < .001f);
        CHECK(travel.update(9, false, 0) && launch().time == portrait && launch().weight == 0);
        CHECK(!travel.update(9, true, .05f) && travel.age == 0 && travel.seconds() > portrait);
        CHECK(!travel.update(9, false, .05f) && launch().time == travel.seconds());
        CHECK(travel.update(10, false, 0) && launch().time > portrait && travel.age == 0);
        CHECK(!travel.update(0, true, .05f, true) && travel.seconds() == 0);
        CHECK(travel.update(11, false, .01f, true) && launch().time == 0 && launch().weight == 1);
        CHECK(!travel.update(0, false, 0) && travel.seconds() > portrait);
        auto focused = cam;
        wild::render::focusCamera(focused, 0, 0, 4, 2, wild::render::focusDuration / 2);
        CHECK(focused.x == 2 && focused.z == 1);
        wild::GuideFlight flight{};
        std::vector<WorldEffect> marks;
        travel.marker(marks, flight, cam, size.first, size.second, 0);
        CHECK(marks.size() == 1 && marks[0].kind == "tutorial" && marks[0].age == 0);
        std::vector<WorldEffect> scratch, confirmed{{"growth"}};
        auto compose = [&](const WorldControls *controls, const wild::GuideFlight *trip)
                -> const std::vector<WorldEffect> & {
            return wild::render::composeEffects(scratch, confirmed, controls, travel, trip, cam,
                size.first, size.second, [](float, float) { return 0.f; });
        };
        c.camera = cam;
        const auto &effects = compose(&c, &flight);
        CHECK(effects.size() == 3 && effects[0].kind == "aim" && effects[1].kind == "growth" &&
              effects[2].kind == "tutorial");
        CHECK(&compose(nullptr, nullptr) == &confirmed && scratch.empty());
        confirmed.resize(WorldEffect::limit, confirmed.front());
        CHECK(compose(&c, &flight).size() == WorldEffect::limit &&
              scratch.front().kind == "aim" && scratch.back().kind == "growth");
        flight.targetZ = 100;
        confirmed.clear();
        CHECK(compose(nullptr, &flight).empty());
        travel.marker(marks, flight, cam, size.first, size.second, 0);
        CHECK(marks.size() == 1);
        CHECK(!travel.update(0, true, 0) && travel.update(8, false, 0));
        key(c, SDLK_C);
        CHECK(c.bloqueaReloj());
        CHECK(!c.guideProjection(0, 0, cam));
        key(c, SDLK_TAB);
        key(c, SDLK_RETURN);
        CHECK(c.guideTool() == "plant");
        CHECK(c.guideProjection(0, 0, cam));
        key(c, SDLK_ESCAPE);
        CHECK(c.guideTool().empty());
        CHECK(!c.guideProjection(0, 0, cam));
        key(c, SDLK_B);
        CHECK(c.guideTool() == "center");
        key(c, SDLK_N);
        CHECK(c.guideTool().empty());
        CHECK(c.action == "recommended");
    }
    std::cout << "guide tool and projection checks passed\n";
    return 0;
}
