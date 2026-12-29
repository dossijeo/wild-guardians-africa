#include "live-hit.h"
#include <cstdio>
#include <limits>
using nlohmann::json;
using namespace wild::motion;
int main() {
    int failures = 0;
    auto check = [&](bool ok, const char *name) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", name);
            ++failures;
        }
    };
    json row = {{"id", "animal-42"},
                {"radius", .7},
                {"magicImpact",
                 {{"at", 5.0},
                  {"impactAt", 5.24},
                  {"point", {{"x", 1.0}, {"y", 2.0}, {"z", 3.0}}},
                  {"direction", {{"x", 0.0}, {"y", -1.0}, {"z", 0.0}}},
                  {"ground", 1.0},
                  {"intensity", 1.0}}}};
    LiveHit hit{};
    check(readLiveHit(row, 42, hit) && hit.id == 42 && hit.key == 5 && hit.hit.at == 5.24 &&
              hit.radius == .7 && hit.hit.point[2] == 3 && hit.hit.direction[1] == -1,
          "valid impact");
    check(!hit.knockdown, "old hit without deadline");
    row["magicStunUntil"] = 5.75;
    check(readLiveHit(row, 42, hit) && !hit.knockdown, "old short stun");
    row["magicStunUntil"] = 11.79;
    check(readLiveHit(row, 42, hit) && hit.knockdown, "full fall and rise");
    row.erase("magicStunUntil");
    row["magicImpact"].erase("impactAt");
    check(readLiveHit(row, 42, hit) && hit.hit.at == 5 && hit.key == 5, "fallback time");
    auto bad = [&](const json &input, std::uint64_t id, const char *name) {
        LiveHit before{77, {11, {1, 2, 3}, {4, 5, 6}, 7, 8}, 9, 10}, out = before;
        const bool ok = readLiveHit(input, id, out);
        check(!ok && out.id == before.id && out.hit.at == before.hit.at &&
                  out.hit.point == before.hit.point && out.hit.direction == before.hit.direction &&
                  out.hit.ground == before.hit.ground && out.hit.intensity == before.hit.intensity &&
                  out.key == before.key && out.radius == before.radius,
              name);
    };
    auto copy = row;
    copy.erase("magicImpact");
    bad(copy, 42, "missing hit");
    copy = row;
    copy["magicDown"] = {{"phase", "falling"}};
    bad(copy, 42, "physical actor");
    copy = row;
    copy["radius"] = 0;
    bad(copy, 42, "invalid radius");
    copy = row;
    copy["magicImpact"]["point"]["x"] = nullptr;
    bad(copy, 42, "invalid point");
    copy = row;
    copy["magicImpact"]["at"] = -1;
    bad(copy, 42, "negative timestamp");
    copy = row;
    copy["magicImpact"]["intensity"] = std::numeric_limits<double>::infinity();
    bad(copy, 42, "nonfinite");
    bad(row, 41, "wrong identity");
    bad(row, 0, "zero identity");
    return failures ? 1 : 0;
}
