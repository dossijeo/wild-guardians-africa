#pragma once
#include "raid-calendar.h"
#include "../../../src/world/wild-engine/spatial-animal-session.h"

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
    Wave()=default;
    Wave(const Wave&)=delete;
    Wave &operator=(const Wave&)=delete;
    ~Wave();
    bool enter(Json &game,bool daytime,std::uint64_t &nextBody);
    double advance(Json &game,double seconds,std::uint64_t &nextBody);
    void project(const Json &game,Json &actors) const;
};
} // namespace wild::campaign::raids
