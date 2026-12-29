#pragma once
#include "spatial-site.h"
#include <cstdint>
#include <vector>

namespace wild::spatial {
// Input identities belong to a live, already admitted wave. Reservations,
// route generations, body positions and the causal clock remain engine-owned.
inline constexpr double attackSiteMargin=.1;
struct SolidGoal {
    std::uint64_t id=0;
    int barrier=0,material=0;
    double x=0,z=0,yaw=0,scale=0,hp=0,maxHp=0;
    int depthPercent=100;
    bool failing=false;
};
struct AnimalStart {
    std::uint64_t actor,body;
    int profile;
    double x,z,yaw,phase,exitX,exitZ;
    SolidGoal wall{};
    double centerX=0,centerZ=0;
    std::uint64_t crop=0;
};
struct AnimalPose {
    double x,z,yaw,phase,until;
    bool running,arrived,pending=false;
};
struct StructureGoal {
    std::uint64_t id;
    double x,z,yaw,radius,hp,maxHp;
    bool failing=false;
};
void beginAnimalRoutes(std::uint64_t event,const StructureGoal &goal,std::vector<AnimalStart> &animals,bool crops=false);
bool approachCrop(AnimalStart &animal,double yaw,std::uint64_t center,const std::vector<AnimalStart> &peers);
void restoreAnimalBodies(std::uint64_t event,const StructureGoal &goal,const std::vector<AnimalStart> &animals);
AnimalPose animalPose(std::uint64_t actor);
void advanceAnimals(double at,std::uint64_t ruinedCenter=0);
void interruptAnimal(const AnimalStart &animal,bool retreat);
void resumeAnimal(const AnimalStart &animal,double yaw,std::uint64_t center);
enum class DiscApproach { Clear, Contact, Blocked };
// A new disc only interrupts a live route when it intersects. A radius
// of zero removes the obstacle and restores the original objective.
DiscApproach approachAnimal(const AnimalStart &animal,double yaw,std::uint64_t center,
                              Point obstacle,double radius,bool live);
bool clearAnimalPassage(const AnimalStart &next,double x,double z,double radius);
void withdrawAnimal(const AnimalStart &animal);
double beginAnimalStrike(std::uint64_t actor,std::uint64_t attack,int clip,double duration);
void finishAnimalStrike(std::uint64_t actor,std::uint64_t attack);
void updateStructureHealth(std::uint64_t id,double hp,double maxHp,bool collapsing,int material=0);
void exposeSolid(const SolidGoal &wall);
void retireSolid(const SolidGoal &wall);
void continueAnimal(const AnimalStart &animal,std::uint64_t attack,bool retreat,std::uint64_t focus);
void retireAnimal(const AnimalStart &animal);
} // namespace wild::spatial
