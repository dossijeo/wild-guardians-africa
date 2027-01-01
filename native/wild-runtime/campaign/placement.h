#pragma once
#include "../world-terrain-state.h"
#include "wall-probe.h"

namespace wild::campaign {
terrain::Point centerEntrance(const nlohmann::json &game,const nlohmann::json &center);
// Resolve static service only after the current world and its defenses are installed.
const nlohmann::json *servingCenter(const nlohmann::json &game,double x,double z);
namespace dawn { struct Service; }
extern const dawn::Service farmService;
bool rebuildWall(const nlohmann::json &game,const nlohmann::json &target);
namespace workforce { class WorkRoutes; }
class Placement {
    terrain::World &map;
    bool ready = false, loaded = false, motionPrepared = false;
    int lastX = 0, lastZ = 0;
    struct CheckedEdge {
        WallProbe::Point from, to;
        int pieces;
        bool finalEdge;
    };
    std::vector<CheckedEdge> checked;
    std::uint32_t gesture = 0;
    void neighborhood(terrain::Point at);
    void install(const std::vector<terrain::Point> &polygon,std::uint64_t center);
    void prepare(const nlohmann::json &game);
  public:
    explicit Placement(terrain::World &world) : map(world) {}
    nlohmann::json village(nlohmann::json &game,const nlohmann::json &input,const std::string &command);
    void restoreDefenses(const nlohmann::json &game);
    void prepareMotion(const nlohmann::json &game);
    nlohmann::json guide(const nlohmann::json &game,const std::string &tool);
    bool removeWall(workforce::WorkRoutes &routes,nlohmann::json &game,const std::string &target,const std::string &command);
    int previewWall(const nlohmann::json &game,const WallProbe &probe);
    bool buildWall(workforce::WorkRoutes &routes,nlohmann::json &game,const nlohmann::json &input,const std::string &command,WallIssue &issue);
    bool place(nlohmann::json &game,const nlohmann::json &input,const std::string &command);
};
} // namespace wild::campaign
