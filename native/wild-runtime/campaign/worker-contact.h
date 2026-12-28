#pragma once
#include "work-routes.h"

namespace wild::campaign::workforce {
// Only the currently touching pairs survive a checkpoint. Previous positions
// are transient inputs to the swept test for this movement interval.
class Encounters {
    struct Origin { Json *worker; double x,z; };
    std::vector<Origin> people;
public:
    explicit Encounters(Json &game);
    bool meet(Json &game,WorkRoutes &routes,Arrivals &arrivals,Json &animal,double x,double z,double yaw);
    static void finish(Json &game);
    static void validate(const Json &game);
};
bool grounded(const Json &worker);
bool recover(Json &worker,simtime::Tick elapsed);
} // namespace wild::campaign::workforce
