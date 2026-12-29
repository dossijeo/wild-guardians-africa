#include "defense-view.h"
#include <stdexcept>
#include <iostream>
#include <fstream>
#include <limits>
using nlohmann::json;
static void check(bool ok) {
    if (!ok) throw std::runtime_error("defense view regression");
}
int main(int argc, char **argv) {
    std::vector<WorldEffect> out;
    out.reserve(32);
    const auto capacity = out.capacity();
    int calls = 0;
    auto height = [&](float x, float z) {
        ++calls;
        return x == 9 ? std::numeric_limits<float>::quiet_NaN() : x + z;
    };
    json rows = json::array({json::array({"shield", 1, 2, 100, 0, 2}), json::array({"growth", 2, 3, 1, 1, 2}),
                             json::array({"multiply", 3, 4, 1, 0, 1}), json::array({"attack", 4, 5, 1, 0, 1}),
                             json::array({"blessing", 5, 6, 1, 0, 1}), json::array({"attack", 9, 0, 1, 0, 1}),
                             json::array({"shield", 0, 0, 1, 1, 1})});
    check(readDefenseEffects(rows, height, out));
    check(out.size() == 5 && calls == 6);
    check(out[0].kind == "shield" && out[0].x == 1 && out[0].z == 2 && out[0].y == 3 && out[0].radius == 100);
    check(out[1].kind == "growth" && out[2].kind == "multiply" && out[3].kind == "attack" &&
          out[4].kind == "blessing");
    check(out.capacity() == capacity);
    for (json bad : {json::object(), json::array({json::array({"shield", 0, 0, 1, 0})}),
                     json::array({json::array({"other", 0, 0, 1, 0, 1})}),
                     json::array({json::array({"shield", 0, 0, 0, 0, 1})}),
                     json::array({json::array({"shield", 0, 0, 101, 0, 1})}),
                     json::array({json::array({"shield", 0, 0, 1, -1, 1})}),
                     json::array({json::array({"shield", 0, 0, 1, 0, 0})}),
                     json::array({json::array({"shield", 1e100, 0, 1, 0, 1})}),
                     json::array({json::array({"shield", 0, 0, 1, 0, 1}),
                                  json::array({"attack", 0, 0, "bad", 0, 1})})}) {
        int before = calls;
        check(!readDefenseEffects(bad, height, out));
        check(calls == before && out.size() == 5 && out[0].kind == "shield" && out[0].y == 3);
    }
    check(readDefenseEffects(json::array(), height, out));
    check(out.empty() && out.capacity() == capacity);
    // A paused dawn can stay on the last representable instant of a blessing cycle.
    const double almost = std::nextafter(3., 0.);
    check(readDefenseEffects(json::array({json::array({"blessing", 1, 2, .75, almost, 3}),
                                         json::array({"shield", 1, 2, 1, 3, 3}),
                                         json::array({"attack", 1, 2, 1, 4, 3})}), height, out));
    check(out.size() == 1 && out[0].kind == "blessing" && out[0].age == std::nextafter(3.f, 0.f));
    auto lamp=json::array({"blessing",1,2,.75,.3,10,"plant-42",1.6,.5});
    check(readDefenseEffects(json::array({lamp}),height,out) && out.size()==1 &&
          out[0].blessingSeed==42 && out[0].blessingHeight==1.6f && out[0].blessingWeight==.5f);
    for (auto col:{0,6,7,8}) {
        auto bad=lamp;
        if (col==0) bad[col]="shield";
        if (col==6) bad[col]="";
        if (col==7) bad[col]=-1;
        if (col==8) bad[col]=1.01;
        check(!readDefenseEffects(json::array({bad}),height,out) && out.size()==1 &&
              out[0].blessingSeed==42);
    }
    if (argc > 1) {
        std::ifstream input(argv[1]);
        check(bool(input));
        json real;
        input >> real;
        check(readDefenseEffects(real, height, out));
        bool shield = false, attack = false;
        for (const auto &e : out) {
            shield |= e.kind == "shield";
            attack |= e.kind == "attack";
        }
        check(shield && attack);
    }
    json many = json::array();
    for (int i = 0; i < 130; ++i)
        many.push_back(rows[0]);
    check(readDefenseEffects(many, height, out) && out.size() == 128);
    std::cout << "defense-view tests passed\n";
}
