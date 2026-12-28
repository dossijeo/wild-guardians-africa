#pragma once
#include "raid-calendar.h"

namespace wild::campaign::raids {
// Only committed animal bodies live here. The spatial owner retains positions
// and reservations, just as for workers. Failed group admission rolls back.
class Wave {
    std::vector<std::uint64_t> bodies;
  public:
    Wave()=default;
    Wave(const Wave&)=delete;
    Wave &operator=(const Wave&)=delete;
    ~Wave();
    bool enter(Json &game,bool daytime,std::uint64_t &nextBody);
    void project(const Json &game,Json &actors) const;
};
} // namespace wild::campaign::raids
