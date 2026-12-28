#pragma once
#include "../world-terrain-state.h"

namespace wild::campaign {
class Placement {
    terrain::World &map;
    int centers = 0;
    bool ready = false, loaded = false;
    int lastX = 0, lastZ = 0;
    void neighborhood(terrain::Point at);
    void install(const std::vector<terrain::Point> &polygon,bool center);
    void prepare(const nlohmann::json &game);
  public:
    explicit Placement(terrain::World &world) : map(world) {}
    nlohmann::json guide(const nlohmann::json &game,const std::string &tool);
    bool place(nlohmann::json &game,const nlohmann::json &input,const std::string &command);
};
} // namespace wild::campaign
