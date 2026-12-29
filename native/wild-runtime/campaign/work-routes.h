#pragma once
#include "arrival.h"
#include "fertility.h"
#include "../simulation-time.h"
#include <unordered_set>
#include "../../../src/world/wild-engine/spatial-worker-session.h"

namespace wild::campaign::workforce {
// One owner per terrain session. The engine owns routes, timing, contacts
// and body coordinates. The campaign only associates contracts with tasks.
class WorkRoutes {
    friend class Encounters;
    struct Trip {
        spatial::WorkerRoute route;
        double run,walk,carry,distance=0;
    };
    std::unordered_map<std::string,Trip> trips;
    std::unordered_map<std::uint64_t,double> wakeAfter;
    std::unordered_set<std::string> restoredActions;
    Fertility fertility;
    void interrupt(Json &w);
    void releaseInterrupted(Json &game);
    std::vector<spatial::WorkerGate> gates;
    std::vector<size_t> gateRows;
    bool gatesDirty=true;
    void prepareGates(const Json &game);
    void moveGates(Json &game,simtime::Tick dt);
    bool dirty=true;
    void observe(Json &game,Arrivals &arrivals,double seconds);
    void step(Json &game,Arrivals &arrivals,std::uint64_t &nextBody,simtime::Tick delta);
    bool reserve(Json &worker,std::uint64_t body,bool urgent=false,std::uint64_t *deniedBy=nullptr);
    void carry(Json &game,Json &worker,std::uint64_t body);
    bool canWait(double x,double z) const;
    void approach(const Json &game,Json &worker,std::uint64_t body,bool urgent);
    void assign(Json &game,Arrivals &arrivals);
  public:
    WorkRoutes();
    ~WorkRoutes();
    WorkRoutes(const WorkRoutes &)=delete;
    WorkRoutes &operator=(const WorkRoutes &)=delete;
    void resume(Json &game);
    static void retireOrders(const Json &game);
    void releaseJobs(Json &game,const std::string &id,bool removeTarget=false);
    void releaseJobs(Json &game,const std::string &id,bool removeTarget,const std::string *onlyTask);
    void releaseCrop(Json &game,Json &crop,bool removed);
    bool bless(Json &game,const std::string &id,const std::string &command);
    void seekShelter(Json &game,Arrivals &arrivals);
    void restoreFlight(Json &game,Arrivals &arrivals);
    void flightStep(Json &game,Arrivals &arrivals,double seconds,bool firstDash=false);
    void leaveShelter(Json &game,Arrivals &arrivals,std::uint64_t &nextBody);
    void changed() { dirty=true; }
    void plotsChanged() { fertility=Fertility{}; gatesDirty=true; changed(); }
    void advanceMicros(Json &game,Arrivals &arrivals,std::uint64_t &nextBody,simtime::Tick delta);
};
} // namespace wild::campaign::workforce
