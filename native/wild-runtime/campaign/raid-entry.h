#pragma once
#include "raid-calendar.h"
#include "../simulation-time.h"
#include <optional>
#include "../../../src/world/wild-engine/spatial-animal-session.h"

namespace wild::campaign::workforce { class WorkRoutes; class Arrivals; }
namespace wild::campaign::raids {
// Only committed animal bodies live here. The spatial owner retains positions
// and reservations, just as for workers. Failed group admission rolls back.
class Wave {
    std::vector<std::uint64_t> bodies;
    std::vector<spatial::AnimalStart> starts;
    std::uint64_t event=0, focus=0;
    size_t first=0;
    bool moving=false;
  public:
    struct Flight {
        workforce::WorkRoutes &routes;
        workforce::Arrivals &arrivals;
    };
  private:
    void begin(Json &game,const Json &center,std::optional<Flight> flight);
  public:
    Json orders() const;
    void restore(Json &game,std::uint64_t &nextBody,Flight flight);
    bool attack(Json &game,const Json &input,const std::string &command,Flight flight);
    Wave()=default;
    Wave(const Wave&)=delete;
    Wave &operator=(const Wave&)=delete;
    ~Wave();
    bool enter(Json &game,bool daytime,std::uint64_t &nextBody);
    simtime::Tick advanceMicros(Json &game,simtime::Tick delta,std::uint64_t &nextBody,
                   std::optional<Flight> flight=std::nullopt);
    void project(const Json &game,Json &actors) const;
};
} // namespace wild::campaign::raids
