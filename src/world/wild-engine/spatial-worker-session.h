#pragma once
#include <array>
#include <cstdint>
#include <vector>
#include <unordered_map>

namespace wild::spatial {
// A generation is valid only for the current engine session. No path or
// timing data is copied into the campaign or the presentation.
struct WorkerRoute {
    double session,slot,generation;
};
// Geometry derived from the authored leaf. The campaign stores only the
// current travel in microseconds. Holds live in the regular route slots.
struct WorkerGate {
    std::uint64_t id;
    double x,z,trigger;
    std::vector<double> closed,swing;
    std::int64_t travel=0;
    WorkerGate(std::uint64_t key,int model,double x,double z,double yaw,double sx,double sz);
    bool sweeps(double px,double pz,double radius) const;
    void advance(std::int64_t micros);
};
inline constexpr std::int64_t gateTravelMicros=600'000;

enum class Reservation { ready, obstructed, unavailable, invalid };

// Try an unassigned walk ending within the existing farm approach zone.
// A failed proposal does not issue a route or claim a task.
bool directWalk(double x,double z,double toX,double toZ);
bool proposeFarmWalk(std::uint64_t actor,double x,double z,double doorX,double doorZ,double radius,double range=0);

// Bend only the unreserved first leg. The caller must still acquire the
// complete timetable, or retry with the ordinary path.
bool bendWorkerReturn(std::uint64_t actor,double lateral);
bool divertWorkerReturn(std::uint64_t actor,double lateral);

bool proposeDelivery(std::uint64_t actor,double x,double z);

enum class WorkerPace { walk, urgent, flight, commute };

// Bind a planned worker to its physical body using the selected biome's
// clearance policy. A declined plan is still owned by the caller.
Reservation reserveWorkerRoute(std::uint64_t actor,std::uint64_t body,double radius,
                               bool recovering,bool carrying,double remaining,WorkerRoute &result,std::uint64_t &blockingBody,
                               WorkerPace pace,const std::vector<WorkerGate>& gates,bool allowDetour=true);

// Apply changed worker, destination and job facts at one simulation boundary.
// The native planner keeps the same ordered batch and atomic claim as WASM.
struct StructureGoal;
struct SolidGoal;
class WorkerPlan {
    std::vector<std::array<double,10>> rows;
  public:
    struct Assignment { std::uint64_t task,worker; };
    void worker(std::uint64_t id,std::uint64_t center,double x,double z,double tieBreak,bool available=true);
    void removeWorker(std::uint64_t id);
    void removeTask(std::uint64_t id);
    void removeTarget(std::uint64_t id);
    bool apply();
    void crop(std::uint64_t id,double x,double z,bool active,bool large);
    void crate(std::uint64_t id,double x,double z,bool available);
    void solid(const SolidGoal &goal);
    void center(const StructureGoal &goal);
    void repair(std::uint64_t id,std::uint64_t center,std::uint64_t target,double order,double tieBreak);
    void collection(std::uint64_t id,std::uint64_t center,std::uint64_t target,double order,double tieBreak);
    void irrigation(std::uint64_t id,std::uint64_t center,std::uint64_t target,double order,double tieBreak);
    bool commit(std::vector<Assignment> &assigned,const std::unordered_map<std::uint64_t,std::uint64_t> &owners={},
                const std::vector<WorkerGate> &gates={},double radius=0);
};

struct WorkerPose {
    double x,z,distance,yaw,run,walk,carry,remaining;
    bool running,arrived,waiting;
};
bool workerRouteInterrupted(std::uint64_t actor,WorkerRoute route);
bool workerPose(WorkerRoute route,WorkerPose &result);
bool advanceWorkers(double at);
// Displace an unassigned body along the clearest accessible outward arc.
// The body registry and reservation fence own the final accepted position.
double displaceWorker(std::uint64_t body,double yaw,double metres,double &x,double &z);
// Tag a confirmed civilian body for concurrent wave execution, including
// the stationary intervals between two certified runs to the village.
void evacuateWorker(std::uint64_t actor,std::uint64_t body,double x,double z);
} // namespace wild::spatial
