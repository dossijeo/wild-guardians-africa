#include "guide-query.h"
#include <stdexcept>
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x))                                                                                            \
            throw std::runtime_error(#x);                                                                    \
    } while (false)
#include <limits>
#include <iostream>
using J = nlohmann::json;
static J reply(const char *tool, int sequence, double x, double z) {
    return {{"toolKind", tool},
            {"sequence", sequence},
            {"target",
             {{"kind", std::string(tool) == "center" ? "point" : "tap"},
              {"target", std::string(tool) == "center" ? "center-site" : "plant-site"},
              {"position", J::array({x, 3.0, z})}}}};
}
int main() {
    auto site=reply("center",5,83,0).at("target");
    std::optional<GuideTarget> direct;
    site["instant"]=true;
    CHECK(readGuideTarget(site,"center",5,direct) && direct->instant);
    site["instant"]="true";
    CHECK(!readGuideTarget(site,"center",5,direct));
    GuideQuery q;
    CHECK(!q.begin() && !q.target());
    q.setTool("center");
    auto a = q.begin();
    CHECK(a && a->tool == "center");
    q.setTool("center");
    CHECK(!q.begin());
    q.setTool("plant");
    CHECK(!q.complete(*a, reply("center", 5, 83, 0)) && !q.target());
    auto b = q.begin();
    CHECK(b && b->tool == "plant");
    CHECK(q.complete(*b, reply("plant", 6, 82.5, 6)));
    CHECK(q.target() && q.target()->x == 82.5 && q.target()->y == 3.0 && q.target()->z == 6 &&
          q.target()->sequence == 6);
    CHECK(!q.begin());
    q.invalidate();
    CHECK(!q.target());
    auto c = q.begin();
    CHECK(c);
    q.setTool("");
    CHECK(!q.complete(*c, reply("plant", 7, 90, 9)) && !q.target() && !q.begin());
    q.setTool("center");
    auto d = q.begin();
    CHECK(d);
    q.invalidate();
    CHECK(!q.complete(*d, reply("center", 8, 83, 0)));
    auto e = q.begin();
    CHECK(e);
    CHECK(q.complete(*e, J{{"toolKind", "center"}, {"sequence", 9}, {"target", nullptr}}));
    CHECK(!q.target() && !q.begin());
    q.invalidate();
    auto f = q.begin();
    CHECK(f);
    auto bad = reply("center", 10, 83, 0);
    bad["target"]["position"][0] = std::numeric_limits<double>::quiet_NaN();
    CHECK(!q.complete(*f, bad) && !q.target() && !q.begin());
    q.setTool("plant");
    auto old = q.begin();
    CHECK(old);
    q.reset();
    q.setTool("plant");
    auto fresh = q.begin();
    CHECK(fresh);
    CHECK(!q.complete(*old, reply("plant", 11, 1, 2)));
    CHECK(q.complete(*fresh, reply("plant", 1, 4, 5)));
    CHECK(q.target()->x == 4);
    CHECK(!guideMaySend(false, false, false, false, false, false));
    CHECK(!guideMaySend(true, true, false, false, false, false));
    CHECK(!guideMaySend(true, false, true, false, false, false));
    CHECK(!guideMaySend(true, false, false, true, false, false));
    CHECK(!guideMaySend(true, false, false, false, true, true));
    CHECK(guideMaySend(true, false, false, false, true, false));
    CHECK(guideMaySend(true, false, false, false, false, true));
    std::cout << "PASS guía confirmada, obsoleta, cambio, cancelación, sesión, null y prioridad\n";
}
