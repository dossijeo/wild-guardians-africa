#pragma once
#include <json.hpp>
#include <array>
#include <cstdint>
#include <mutex>
#include <vector>

namespace wild::terrain {
// The C ABI exposes one mutable world. Frame extraction is a short serialized
// operation. A live simulation owns the registry until its last body retires.
class World {
  public:
    enum class Use { Frame, Campaign };
    explicit World(Use use);
    ~World();
    World(const World &) = delete;
    World &operator=(const World &) = delete;

    void open(const nlohmann::json &state);
    void load(int x,int z) const;
    void select(int x,int z) const;
    static constexpr int radius = 2, side = 48;
    bool covers(double px,double pz) const;
    static int coordinate(double value);

    std::uint32_t seed = 0;
    int biome = -1, cx = 0, cz = 0;
    double x = 0, z = 0;

  private:
    std::unique_lock<std::mutex> frame;
};

// Borrowed only between submit and the next command on the simulation thread.
struct Expansion {
    const World &map;
    const nlohmann::json &villages;
};
struct NativeProp {
    float x, z, y, radius, scale, yaw;
    int32_t slot, group, gx, gz;
};
static_assert(sizeof(NativeProp) == 40, "Unexpected spatial prop ABI");
using Point = std::array<double,2>;
struct Site {
    double x,z,hx,hz,falloff;
};
std::vector<Site> reconstructSettlements(const nlohmann::json &state,std::size_t limit=std::size_t(-1));
const nlohmann::json &centerGeometry();
const nlohmann::json &villageDesigns();
std::vector<Point> centerFootprint(const nlohmann::json &center, const nlohmann::json &village,
                                   const nlohmann::json &state);
} // namespace wild::terrain
