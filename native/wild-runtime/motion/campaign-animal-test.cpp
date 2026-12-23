#include "campaign-animal.h"
#include <json.hpp>
#include <cmath>
#include <cstdio>
#include <limits>
#include <string>

int main() {
    using namespace wild::motion;
    using nlohmann::json;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    json row = {{"id", "animal-42"}, {"species", "lion"}, {"status", "walking"},
                {"x", 3.0},          {"z", -4.0},         {"heading", .5}};
    CampaignAnimal out{};
    check(readCampaignAnimal(row, out) == AnimalRead::ready, "valid row");
    check(out.species == "lion" && out.state.id == 42 && out.state.status == "walking" && out.state.x == 3,
          "ready fields");
    check(out.species.data() == row["species"].get_ref<const std::string &>().data(), "species borrows JSON");
    check(out.state.status.data() == row["status"].get_ref<const std::string &>().data(),
          "status borrows JSON");
    row["status"] = "attacking";
    row["animation"] = "Slash";
    row["attackId"] = "hit-1";
    row["attackRemaining"] = .4;
    row["attackDuration"] = 2.;
    check(readCampaignAnimal(row, out) == AnimalRead::ready && out.state.animation == "Slash" &&
              out.state.attackId == "hit-1" && out.state.attackDuration && *out.state.attackDuration == 2.,
          "attack fields");
    row["status"] = "waiting";
    row["path"] = json::array();
    check(readCampaignAnimal(row, out) == AnimalRead::ready && out.state.hasPath && !out.state.hasWaypoint,
          "empty path preserved");
    row["path"] = json::array({{{"x", 7.}, {"z", 8.}}});
    check(readCampaignAnimal(row, out) == AnimalRead::ready && out.state.hasWaypoint &&
              out.state.nextX == 7 && out.state.nextZ == 8,
          "first waypoint");
    row.erase("path");
    check(readCampaignAnimal(row, out) == AnimalRead::ready && !out.state.hasPath, "absent path");
    // Sentinel points to stable independent storage across rejected parses.
    const std::string sentinel = "sentinel";
    out.species = sentinel;
    out.state.id = 999;
    auto unchanged = [&]() { return out.species == sentinel && out.state.id == 999; };
    auto gone = row;
    gone["status"] = "gone";
    check(readCampaignAnimal(gone, out) == AnimalRead::gone && unchanged(), "gone leaves output");
    auto down = row;
    down["magicDown"] = {{"phase", "falling"}};
    check(readCampaignAnimal(down, out) == AnimalRead::physical && unchanged(), "physical leaves output");
    auto noTime = row;
    noTime["status"] = "attacking";
    noTime.erase("attackRemaining");
    check(readCampaignAnimal(noTime, out) == AnimalRead::invalid && unchanged(),
          "missing attack timer rejected");
    auto invalid = row;
    invalid["id"] = "animal-0";
    check(readCampaignAnimal(invalid, out) == AnimalRead::invalid && unchanged(), "zero id rejected");
    invalid = row;
    invalid["id"] = "animal-18446744073709551616";
    check(readCampaignAnimal(invalid, out) == AnimalRead::invalid && unchanged(), "overflow id rejected");
    invalid = row;
    invalid["id"] = "animal-12x";
    check(readCampaignAnimal(invalid, out) == AnimalRead::invalid && unchanged(), "malformed id rejected");
    invalid = row;
    invalid["x"] = std::numeric_limits<double>::infinity();
    check(readCampaignAnimal(invalid, out) == AnimalRead::invalid && unchanged(), "nonfinite x rejected");
    invalid = row;
    invalid.erase("species");
    check(readCampaignAnimal(invalid, out) == AnimalRead::invalid && unchanged(), "missing species rejected");
    invalid = row;
    invalid["path"] = json::array({{{"x", 1}}});
    check(readCampaignAnimal(invalid, out) == AnimalRead::invalid && unchanged(),
          "incomplete waypoint rejected");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
