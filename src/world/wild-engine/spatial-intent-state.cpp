#include "spatial-animal-session.h"
#include <functional>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <limits>
#include <map>
#include <memory>
#include <optional>
#include <queue>
#include <set>
#include <tuple>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>
#include "spatial-dynamic-bodies.h"
#include "spatial-worker-session.h"
#include "spatial-idle-rhythm.h"
#include "spatial-static-mutations.h"
#include "spatial-residency-mutations.h"
#include "spatial-prop-mutations.h"
#include "spatial-terrain-mutations.h"
#include "spatial-gate-intents.h"
#include "spatial-site.h"
#include "spatial-gate-mechanisms-native.h"
#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#else
#define EMSCRIPTEN_KEEPALIVE
#endif

// Experimental incremental read model for direct-service task intentions.
// JS owns the game entities. Only confirmed, ordered deltas enter this index.
// Planning is speculative; commit validates both entity and graph revisions.
extern "C" {
int spatial_body_remove(double);
int spatial_body_count();
int nav_animal_strike_snapshot(double);
int nav_animal_guardian_interrupt_current(double,double,double,double);
int nav_animal_crop_state(double);
int nav_farm_birth_contact_current(double,double,double);
int spatial_world_route_cached(float,float,float,float);
int spatial_world_animal_retreat_route(float,float,float,float,double);
const float* spatial_world_route_ptr();
int spatialWorldGateSuccessorRoute(float,float,float,float,double,const std::function<bool(double,double,double,double,double)>&);
int spatial_world_route_reason();
float* spatial_region_batch_input_ptr(int);
int spatial_region_batch(int);
int32_t* spatial_region_batch_output_ptr();
int spatial_world_segment_clear(float,float,float,float);
int spatial_execution_segment_clear(double,double,double,double,double);
int spatial_execution_profile_kind();
bool spatialAnimalProfileMatches(double);
int spatialWorkerFlightSegmentClear(double,double,double,double,double);
int spatial_worker_wading_segment_clear(double,double,double,double,double);
int spatial_animal_attack_segment_clear(double,double,double,double,double);
uint64_t spatial_execution_revision(int);
uint32_t lazy_route_revision();
int lazy_selected_context();
int lazy_sector_size();
int spatial_select_nav_profile_index(int);
int lazy_weak_region(int,int);
int lazy_enclosure(int,int);
int lazy_connected(int,int,int,int);
int lazy_connected_reason();
int lazy_connected_frontier_valid();
int lazy_connected_frontier_x();
int lazy_connected_frontier_z();
int spatial_local_clear(float,float,float,float);
int spatial_crop_placement_valid(float,float);
float spatial_surface_anywhere(float,float);
float spatial_fluid_surface_level();
int spatial_world_biome();
int spatial_next_polygon_id();
}

namespace {
bool usesInlandWorkerProof(){
  const int biome=spatial_world_biome();
  return biome==0||biome==2||biome==3;
}
bool usesWadingWorkerProof(){
  const int biome=spatial_world_biome();
  return biome==4||biome==5||biome==7||biome==8;
}
bool separatedCenterFlightBiome(int biome){return biome==2||biome==3||biome==5||biome==8;}
constexpr int changeWidth=10,resultWidth=8,maxChangeBatch=4096;
constexpr int intentProtocolVersion=2,intentChangeWidth=15;
enum class IntentEvent:int {RouteAssigned=1,RouteInvalidated=2,RouteReplaced=3,
  IntentChanged=4,RouteCompleted=5};
constexpr double maxId=9007199254740991.0;
constexpr double pi=3.14159265358979323846;
struct RefugePose {double yaw,run,walk,carry,remaining;};
struct Worker {uint64_t id,center;double x,z;bool eligible,actionActive;double rank;bool bodyBound=false;uint64_t body=0,inactiveSequence=0;std::optional<RefugePose> refuge;};
#include "spatial-gate-state.h"
// Target kind: 0 direct, 1 ordinary crop, 2 banana, 3 wall, 4 center.
struct Target {
  uint64_t id;double x,z;bool active;int kind;double yaw,shape;
  double hp=0,maxHp=0;int status=0,material=0;bool damageKnown=false;
  int cropSpecies=0;double cropValue=0;
  double serviceX=0,serviceZ=0;bool serviceKnown=false;
  double wallDepthScale=1;
  uint64_t crateSourcePlant=0;bool crateKnown=false;
};
struct PlantCandidate {int x,z;double distance2;};
struct PlantOrder {
  bool operator()(const PlantCandidate& a,const PlantCandidate& b)const{
    if(a.distance2!=b.distance2)return a.distance2>b.distance2;
    if(a.z!=b.z)return a.z>b.z;
    return a.x>b.x;
  }
};
struct PlantSearch {
  std::priority_queue<PlantCandidate,std::vector<PlantCandidate>,PlantOrder> pending;
  std::unordered_set<int64_t> visited;
  double minX=0,minZ=0,maxX=0,maxZ=0;
  uint32_t topology=0;
  uint64_t centerRevision=0;
  int validTerrain=0,blockedPaths=0;
};
struct PlantLease {uint64_t center;double x,z;uint32_t topology;};
struct AttackSite {uint64_t crop;int region,x,z;float px,pz;};
struct AttackSiteCache {
  uint32_t topology=0;float radius=0;
  std::map<int,std::vector<AttackSite>> byRegion;
};
struct WallPortalCache {
  uint32_t topology=0;uint64_t walls=0;double radius=0;bool built=false;
  std::vector<double> rows;
};
struct CropProtectionStatus {
  uint32_t topology=0;float radius=0;int result=-1;bool valid=false;
};
struct CropGroup {
  uint64_t id;double value=0,x=0,z=0,minX=0,minZ=0,maxX=0,maxZ=0;
  std::vector<uint64_t> crops;
  std::unordered_map<int,CropProtectionStatus> protection;
  std::unordered_map<int,AttackSiteCache> attackSites;
};
struct DamageKey {double ratio;uint64_t id;};
struct DamageOrder {
  bool operator()(const DamageKey& a,const DamageKey& b)const{
    if(a.ratio!=b.ratio)return a.ratio>b.ratio;
    return a.id<b.id;
  }
};
// Task kind: 0 direct, 1 water/initial, 2 repair.
struct Task {uint64_t id,center,target,assigned;double created,rank;int kind;};
// A committed route belongs to the native session. It remains pinned while an
// actor uses it; speculative task batches never acquire a route handle.
enum class PlanningState:int {NeedsPlan=0,RouteActive=1,ActionActive=2,
  WaitingUnknown=3,WaitingBlocked=4,Cancelled=5,AwaitingResources=6,StationaryActive=7};
struct TaskActionResourceRequest {int kind=0;double duration=0,heading=0,requestedAt=0;};
struct RestoredTaskActionSource {
  uint64_t requestSequence=0;double initialElapsed=0;
  double runPhase=0,walkPhase=0,carryPhase=0,runRemaining=0;
};
struct NativeTaskActionBinding {
  std::array<double,24> prepared{},actual{};
  uint64_t preparedTicket=0,actualTicket=0,actionSequence=0;
  int bodyFlags=0;
  std::optional<RestoredTaskActionSource> restoredSource;
};
struct RestoredDeliveryRequest;
struct NativeTaskConsequenceOrigin {
  std::array<double,24> header{};
  // Source kind, task (zero on restore), harvested plant, crate, center,
  // destination X/Z and the sequence of the action or restored request.
  std::array<double,8> effect{};
  std::shared_ptr<const NativeTaskActionBinding> source;
  uint64_t ticket=0;
  std::shared_ptr<const RestoredDeliveryRequest> restored;
};
struct NativeTaskConsequenceBinding {
  NativeTaskConsequenceOrigin prepared,actual;uint64_t assignmentSequence=0;
};
// Stationary ownership after an actual Carry arrival. This is immutable
// association metadata in the same intent, not another body/route registry.
struct NativeTaskSettlementOrigin {std::array<double,24> header{};uint64_t ticket=0;};
struct NativeTaskSettlementBinding {
  NativeTaskSettlementOrigin prepared,actual;uint64_t settlementSequence=0;
  std::shared_ptr<const NativeTaskConsequenceBinding> source;
  std::vector<uint64_t> sourceGates;
};
// Shared pose metadata in the existing intent owner, never a body registry.
struct NativeWorkerPoseResourceRequest {
 uint64_t actor=0,session=0,sequence=0,body=0;
 double at=0,x=0,z=0,yaw=0,runPhase=0,walkPhase=0,carryPhase=0,runRemaining=0,radius=0;
 int profile=1,bodyFlags=0;
};
struct RestoredDeliveryRequest : NativeWorkerPoseResourceRequest {
  uint64_t plant=0,crate=0,center=0;
  int workerProfile=0;
  double destinationX=0,destinationZ=0;
};
// Binding the first physical body completes the request; it grants no route.
struct NativeHomeResourceRequest:NativeWorkerPoseResourceRequest {
 uint64_t raidSpawnSequence=0;
 uint64_t recoveryHit=0,flightRecoveryHit=0;
 bool incapacitated=false;
 double recoveryExit=.24;
 std::vector<float> restoredHomePath;
 uint64_t village=0,initialIdleSourceSequence=0,idleCycleSourceSequence=0,idleStrollSourceSequence=0;
 uint64_t strollRequestSourceSequence=0,farmRequestSourceSequence=0,farmArrivalSourceSequence=0;uint32_t idleStrollSourceGeneration=0,farmArrivalSourceGeneration=0;double homeX=0,homeZ=0;
 uint64_t completedTaskSourceSequence=0;
 uint32_t completedTaskSourceGeneration=0;
 uint64_t stoppedTaskSourceSequence=0;
 uint32_t stoppedTaskSourceGeneration=0;
 uint64_t stoppedDeliveryCrate=0;
 bool restoredRaidFlight=false;
 uint64_t actionSourceSequence=0,civilSourceSequence=0;
 // A return with no paired encounter uses the reservation table for clearance.
 bool independentFlight=false;
 uint64_t homeFlightSourceSequence=0;
 uint32_t homeFlightSourceGeneration=0;
 bool completedFarmArrival=false,completedIdleStroll=false;
};
static bool movingHomeFlightSource(const NativeHomeResourceRequest& request){
 return request.raidSpawnSequence&&(request.homeFlightSourceSequence||!request.restoredHomePath.empty());
}
static int homeMotionFlags(const NativeHomeResourceRequest* request){
 if(!request)return 0;
 if(request->recoveryHit||(request->independentFlight&&request->incapacitated))return 2|4|32; // Flight budget, reduced speed, incapacitated.
 return request->raidSpawnSequence?2:0;
}
// Semantic arrival goal on the existing owner; no route or Idle history.
struct NativeFarmArrivalResourceRequest:NativeWorkerPoseResourceRequest {
 uint64_t refugeSequence=0;
 uint64_t center=0;int workerProfile=0;double targetX=0,targetZ=0,centerX=0,centerZ=0;
};
struct NativeInitialIdleResourceRequest:NativeWorkerPoseResourceRequest {
 uint64_t center=0,anchor=0;int workerProfile=0,mode=0,anchorKind=0;
 double elapsed=0,remaining=0,approachRetry=0;uint32_t rng=0;
};
// One restored WALK intention. Its saved target/pose are semantic values;
// the new authority must bind a body and prepare a fresh22 before execution.
struct NativeIdleStrollResourceRequest:NativeWorkerPoseResourceRequest {
 uint64_t center=0,anchor=0;int workerProfile=0,anchorKind=0;uint32_t rng=0;bool approach=false;
 double anchorX=0,anchorZ=0,anchorRadius=0,idleSeconds=0,approachRetry=0,destinationX=0,destinationZ=0;std::optional<double> walkRemaining;
};
// Prepared residency of an actual initial stationary body. No task, route,
// duration or autonomous Idle policy is manufactured by this association.
struct NativeInitialIdleBodyOrigin {std::array<double,8> header{};uint64_t ticket=0;};
struct NativeTaskCancellationSource {std::array<double,20> values{};};
struct NativeInitialIdleBodyBinding {
 NativeInitialIdleBodyOrigin prepared,actual;uint64_t bodySequence=0;
 std::shared_ptr<const NativeTaskCancellationSource> cancellationSource;
 std::shared_ptr<const NativeInitialIdleResourceRequest> source;
 std::shared_ptr<const NativeTaskActionBinding> actionSource;
 int repairTargetKind=0;
};
// One finite original rest/watch cycle on the existing stationary body. Future
// phase data is immutable; the stochastic next request is resolved once at its
// native deadline and never grants a walking route by itself.
// Bounded stationary source metadata. A completed stroll supplies its actual
// endpoint; it never masquerades as an initial body or retains route ancestry.
struct NativeIdleCycleBodySource:NativeWorkerPoseResourceRequest {
 uint64_t center=0,anchor=0;int kind=0,workerProfile=0,anchorKind=0;
 std::array<double,6> initial{};
};
struct NativeIdleStrollBinding;
struct NativeIdleCycleOrigin {std::array<double,24> header{};uint64_t ticket=0;};
struct NativeIdleCycleBinding {
 NativeIdleCycleOrigin prepared,actual;uint64_t cycleSequence=0;
  std::shared_ptr<const NativeIdleStrollResourceRequest> failedRequestSource;
 std::shared_ptr<const NativeInitialIdleBodyBinding> body;
 NativeIdleCycleBodySource source;
};
struct NativeIdleCycleDecision {
 int status=0;bool approach=false;std::array<double,6> state{};double x=0,z=0;
 uint64_t topology=0,sequence=0;double requestedAt=0;
 std::vector<float> points;
};
struct NativeIdleCycle {
 std::shared_ptr<const NativeIdleCycleBinding> binding;
 NativeIdleCycleDecision next;
};
struct NativeHomeRouteSourceView {
 uint64_t actor=0,body=0,sequence=0,village=0;
 double at=0,x=0,z=0,yaw=0,radius=0,runPhase=0,walkPhase=0,carryPhase=0,runRemaining=0,homeX=0,homeZ=0;
 int profile=1,bodyFlags=0;
};
NativeHomeRouteSourceView homeRouteSourceView(const NativeTaskSettlementBinding* settled,const NativeHomeResourceRequest* request){
 NativeHomeRouteSourceView v;if(bool(settled)==bool(request))return v;
 if(request){v.actor=request->actor;v.body=request->body;v.sequence=request->sequence;v.village=request->village;v.at=request->at;
  v.x=request->x;v.z=request->z;v.yaw=request->yaw;v.radius=request->radius;v.runPhase=request->runPhase;v.walkPhase=request->walkPhase;v.carryPhase=request->carryPhase;v.runRemaining=request->runRemaining;
  v.homeX=request->homeX;v.homeZ=request->homeZ;v.profile=request->profile;v.bodyFlags=request->bodyFlags;
 }else{const auto& h=settled->actual.header;v.actor=uint64_t(h[1]);v.body=uint64_t(h[2]);v.sequence=settled->settlementSequence;v.village=uint64_t(h[21]);v.at=h[17];
  v.x=h[9];v.z=h[10];v.yaw=h[11];v.radius=h[12];v.runPhase=h[13];v.walkPhase=h[14];v.carryPhase=h[15];v.runRemaining=h[16];v.profile=int(h[18]);v.bodyFlags=int(h[19]);v.homeX=h[22];v.homeZ=h[23];
 }return v;
}
struct NativeHomeRouteOrigin {std::array<double,24> header{};uint64_t ticket=0;};
struct NativeAnimalRouteRequest;
struct CenterFlightClearance {
  std::shared_ptr<const NativeAnimalRouteRequest> animal;
  double readyAt=0;
};
struct NativeHomeRouteBinding {
  NativeHomeRouteOrigin prepared,actual;uint64_t assignmentSequence=0;
  bool absoluteGateClock=false;
  std::shared_ptr<const NativeTaskSettlementBinding> source;
  std::shared_ptr<const NativeHomeResourceRequest> requestSource;
  CenterFlightClearance centerFlight;
};
// Bounded causal source: the preceding cycle/decision are named by sequence,
// not retained as an ever-growing chain of movement/Idle histories.
struct NativeIdleStrollOrigin {std::array<double,24> header{};uint64_t ticket=0;};
struct FarmHarvestYield {
 uint64_t carrier=0,actionSequence=0;
 double deliveryX=0,deliveryZ=0,x=0,z=0;
};
struct NativeIdleStrollBinding {
 NativeIdleStrollOrigin prepared,actual;uint64_t assignmentSequence=0;
 std::array<double,21> semantic{};
 std::shared_ptr<const NativeIdleStrollResourceRequest> requestSource;
 std::optional<NativeIdleCycleBodySource> farmSource,settlementSource;
};
struct NativeFarmArrivalRouteOrigin {std::array<double,24> header{};uint64_t ticket=0;};
// One bounded physical source, not a linked history of former trajectories.
struct NativeFarmArrivalHeldSource {uint64_t sequence=0;uint32_t generation=0;double at=0;std::array<double,8> pose{};};
struct NativeFarmArrivalRouteBinding {
 NativeFarmArrivalRouteOrigin prepared,actual;uint64_t assignmentSequence=0;
 bool coldGateCut=false,civilReturn=false;
 std::optional<NativeFarmArrivalHeldSource> heldSource;
 std::shared_ptr<const NativeFarmArrivalResourceRequest> requestSource;
};
struct NativeAnimalRouteRequest {
 uint64_t actor=0,target=0,body=0,center=0,sequence=0;
 double at=0,x=0,z=0,heading=0,radius=0,phase=0,centerX=0,centerZ=0;bool entering=false;double targetX=0,targetZ=0;
 bool attackCenter=false;
 std::shared_ptr<const NativeHomeResourceRequest> restoredFlightHome,carryFlightHome;
 int shieldPolygon=0;
 double shieldX=0,shieldZ=0,shieldRadius=0;
 uint64_t attackGate=0,attackGateMechanism=0;
 std::shared_ptr<const NativeHomeResourceRequest> gateFlightHome;
 uint64_t restoredGateWorker=0,restoredGateCenter=0;
  std::shared_ptr<const NativeAnimalRouteRequest> collapsingGateSource;
 bool restoredCollapsingGate=false;
 int wallBarrier=0;
 uint64_t sourceCollapseWall=0;
 int sourceCollapseBarrier=0;
};
struct NativeAnimalRouteOrigin {std::array<double,24> header{};uint64_t ticket=0;};
struct NativeAnimalRouteBinding {
 NativeAnimalRouteOrigin prepared,actual;uint64_t assignmentSequence=0;
 uint64_t collapseWall=0;
 int collapseBarrier=0;
 std::shared_ptr<const NativeAnimalRouteRequest> source;
 std::shared_ptr<const NativeHomeRouteBinding> flightHome;
};
struct RestoredAnimalStrike {
 std::shared_ptr<const NativeAnimalRouteRequest> source;
 uint64_t attackId=0;
 int clip=0;
 double duration=0,remaining=0;
 std::shared_ptr<const NativeHomeResourceRequest> flightHome;
 bool shieldExpired=false;
};
struct NativeAnimalStrike {
 std::shared_ptr<const NativeAnimalRouteBinding> route;
 std::shared_ptr<const RestoredAnimalStrike> restored;
 std::shared_ptr<const NativeHomeRouteBinding> flightHome;
 std::array<double,19> header{};
 std::optional<std::array<double,19>> prepared;
 uint64_t attackId=0;
 const auto& source()const{return restored?restored->source:route->source;}
};
struct StoppedShieldCrop {
  SpatialShieldCropStop stop;int polygon;
  std::shared_ptr<const NativeAnimalRouteRequest> routeSource;
  std::optional<std::array<uint64_t,4>> lastAttempt;
  int lastResult=0;
};
struct DeliveryEndpointWait {
  uint64_t blocker=0;
  std::array<double,8> effect{};
};
struct ActiveIntent {
  uint64_t actor=0,task=0,target=0;
  PlanningState state=PlanningState::NeedsPlan;
  uint32_t slot=0,generation=0,topology=0;
  bool animal=false,tacticalPending=false,lease=true,retreat=false,home=false;
  int profile=1;
  float routeStartX=0,routeStartZ=0;
  uint32_t routeCursor=0;
  float approachX=0,approachZ=0,approachRadius=0;
  bool approachKnown=false;
  std::vector<uint64_t> blockedCropGroups;
  // A release must name the old handle even after the slot is reclaimed. This
  // is transition metadata, never another copy of the navigation state.
  uint32_t revokedSlot=0,revokedGeneration=0;
  int dependencyProfile=-1;
  std::set<std::pair<int,int>> routeSectors;
  bool requiresResources=false;uint64_t resourceRequestSequence=0;double resourceRequestedAt=0;
  std::optional<std::array<double,5>> restoredWaitingTaskMotion;
  std::optional<std::array<double,16>> pendingTaskCancellation;
  uint64_t assignmentSequence=0;
  double assignedAt=0;
  int timingMode=0;
  double timingRadius=0;
  int motionFlags=0;double runBudget=0;
  std::shared_ptr<NativeAnimalRouteRequest> animalRouteRequest;
  std::shared_ptr<const RestoredAnimalStrike> restoredAnimalStrike;
  std::shared_ptr<const NativeAnimalStrike> animalStrike;
  std::optional<StoppedShieldCrop> stoppedShieldCrop;
  std::optional<TaskActionResourceRequest> actionRequest;
  std::optional<RestoredTaskActionSource> restoredActionSource;
  std::shared_ptr<NativeHomeResourceRequest> homeRequest;
  std::shared_ptr<NativeInitialIdleResourceRequest> initialIdleRequest;
  std::shared_ptr<NativeFarmArrivalResourceRequest> farmArrivalRequest;
  std::shared_ptr<NativeIdleStrollResourceRequest> strollRequest;
  std::shared_ptr<const NativeInitialIdleBodyBinding> initialIdleBodyBinding;
  std::shared_ptr<NativeIdleCycle> idleCycle;
  // Final executed values from a prepared22 suspension, not its old corridor.
  std::shared_ptr<const NativeWorkerPoseResourceRequest> heldIdleTaskSource;
  std::shared_ptr<const NativeTaskActionBinding> actionBinding;
  std::optional<DeliveryEndpointWait> deliveryEndpointWait;
  bool delivery=false;uint64_t carriedTarget=0;
  std::shared_ptr<const RestoredDeliveryRequest> restoredDelivery;
  std::shared_ptr<const NativeTaskSettlementBinding> settlementBinding;
};
struct RouteHold {
  double distance=0,from=0,until=0,delay=0;
  uint64_t gate=0;
};
struct TaskGateWait {
  uint64_t body=0,gate=0,mechanism=0;
  double x=0,z=0,opening=0;
};
// Immutable association metadata owned by the current native route version.
// No geometry, trajectory or second body registry is retained here.
struct NativeTaskStartOrigin {
  std::array<double,24> header{};
  std::array<double,2> taskIdentity{};
  uint64_t ticket=0;
};
struct NativeTaskStartBinding {
  NativeTaskStartOrigin prepared,actual;
  uint64_t assignmentSequence=0;
};
struct CenterEncounterPermit {
  uint64_t worker=0,workerBody=0,homeAssignment=0,animal=0,animalBody=0,request=0,spawn=0;
  uint32_t homeSlot=0,homeGeneration=0;
  double reachAt=0;
  std::optional<double> collisionAt;
};
struct CenterEncounterStep {
  uint64_t animalAssignment=0,workerBody=0,animalBody=0;
  uint64_t intents=0,clock=0;
  std::array<uint64_t,3> worldStamp{};
  double from=0,to=0;
  bool impact=false;
};
// A refuge removes an arriving disc. Following routes can depend on that
// removal only until the first contact with its hypothetical parked disc.
struct HomeClearance {uint64_t body,assignment;double contact;};
struct RouteSlot {
  bool retireOnArrival=false;
  std::vector<HomeClearance> homeClearances;
  std::optional<CenterEncounterPermit> centerEncounter;
  std::shared_ptr<const NativeAnimalRouteBinding> animalRouteBinding;
  std::shared_ptr<const NativeFarmArrivalRouteBinding> farmArrivalBinding;
  std::shared_ptr<const NativeIdleStrollBinding> idleStrollBinding;
  std::shared_ptr<const NativeHomeRouteBinding> homeBinding;
  std::shared_ptr<const NativeTaskStartBinding> startBinding;
  std::shared_ptr<const NativeTaskConsequenceBinding> consequenceBinding;
  std::vector<float> points;
  // Execution timing belongs to this same versioned route, not another plan.
  // Modes 1 (animal walk) / 2 (worker rules) are static candidates, not autonomy.
  std::vector<double> distances;
  std::vector<RouteHold> holds;
  double originX=0,originZ=0,originYaw=0,startTime=0,speed=0,radius=0;
  bool preserveOriginYaw=false,coordinatedWorker=false;
  double departureTime=0;uint64_t waitGate=0;bool gateCandidate=false,workerDrySweep=false,workerWadingSweep=false,animalAttackSweep=false;
  uint64_t attackGate=0,attackGateMechanism=0;
  bool gateAdmitted=false;
  bool resumable=false,suspended=false;
  double suspendedAt=0;
  bool stoppedTaskForHome=false,stoppedTaskReplanWaiting=false;
  uint64_t stoppedDeliveryCrate=0,stoppedDeliveryRaid=0;
  // Cumulative distance, motion time, run/walk/carry phases and distances.
  // The suffix has local timing/distances; these offsets never advance at rest.
  std::array<double,7> motionOffset{};
  std::vector<uint64_t> gateReservations;
  uint64_t actor=0;
  int timingMode=0,profile=0;
  int motionFlags=0;double runDistance=0,runSpeed=0,runBudget=0;
  uint32_t generation=0;bool active=false,pendingResources=false;
  uint64_t taskEndpointBlocker=0;
  std::optional<TaskGateWait> taskGateWait;
  // Admission fence in the existing slot, not a duplicate trajectory store.
  bool reserved=false;uint64_t reservationBody=0;
  bool hasExecution=false;
  std::array<double,18> executionPose{};
  std::array<uint64_t,3> staticProofStamp{};
};
struct Change {
  int op,kind;
  uint64_t id,center,target,assigned;
  double x,z,created,rank;
  bool flag;
  struct CropLoss {
    uint64_t actor,body,event,sequence;
    double exitX,exitZ,at;
  };
  std::optional<CropLoss> cropLoss;
};
struct GateCrossingBoundary {uint64_t gate;double distance,last;};
// A single pending replacement in the existing mutation reservation. It owns
// only an unpublished motion candidate, never another IntentState/world.
struct PendingNativeMotionDraft {
  std::shared_ptr<const NativeAnimalRouteRequest> animalRouteSource;
  std::optional<NativeAnimalRouteOrigin> previousAnimal;
  RouteSlot route;
  std::map<uint64_t,NativeGate> gates;
  std::vector<GateCrossingBoundary> boundaries;
  std::vector<double> rows;
  std::array<double,24> header{};
  std::array<double,2> taskIdentity{};
  std::array<double,3> taskPhaseSeed{};
  std::optional<NativeTaskStartOrigin> previousStart;
  std::optional<NativeHomeRouteOrigin> previousHome;
  std::optional<NativeFarmArrivalRouteOrigin> previousFarmArrival;
  std::optional<NativeIdleStrollOrigin> previousStroll;
  std::shared_ptr<NativeIdleCycle> idleCycleSource;
  std::array<double,21> idleStrollSemantic{};
  std::shared_ptr<const NativeTaskSettlementBinding> stationarySource;
  std::shared_ptr<const NativeInitialIdleBodyBinding> initialIdleBodySource;
  std::shared_ptr<const NativeWorkerPoseResourceRequest> heldIdleTaskSource;
  std::shared_ptr<const NativeIdleStrollResourceRequest> strollRequestSource;
  std::shared_ptr<const NativeFarmArrivalRouteBinding> strollFarmSource;
  std::optional<NativeIdleCycleBodySource> strollFarmPose,strollSettlementPose;
  std::optional<FarmHarvestYield> farmHarvestYield;
  std::shared_ptr<const NativeTaskSettlementBinding> strollSettlementSource;
  std::shared_ptr<const NativeHomeResourceRequest> homeRequestSource;
  std::vector<double> homeOpeningCut;
  CenterFlightClearance centerFlight;
  std::shared_ptr<const NativeHomeRouteBinding> animalFlightHome;
  std::shared_ptr<const NativeFarmArrivalResourceRequest> farmArrivalRequestSource;
  std::shared_ptr<const NativeFarmArrivalRouteBinding> farmArrivalHeldBinding;
  std::optional<NativeFarmArrivalHeldSource> farmArrivalHeldSource;
  std::vector<double> farmArrivalColdGateCut;
  bool farmArrivalCivilReturn=false;
  // Evidence about the previous native-owned draft, never an execution grant.
  // Kept only in the one current proposal; cancelling it drops the evidence.
  std::array<double,11> timeTranslation{};
  uint32_t slot=0,generation=0,topology=0;
  uint64_t body=0;
};
struct PendingTaskActionDraft {
  std::array<double,24> header{};
  std::optional<RestoredTaskActionSource> restoredSource;
  std::array<double,8> timeTranslation{};
  std::optional<std::array<double,24>> previousHeader;
  uint64_t previousTicket=0;
};
struct PendingTaskConsequenceDraft {
  PendingNativeMotionDraft motion;
  std::array<double,8> effect{};
  std::shared_ptr<const NativeTaskActionBinding> source;
  std::shared_ptr<const RestoredDeliveryRequest> restored;
  std::optional<NativeTaskConsequenceOrigin> previous;
};
struct PendingTaskSettlementDraft {
  std::array<double,24> header{};
  std::shared_ptr<const NativeTaskConsequenceBinding> source;
  std::vector<uint64_t> sourceGates;
  std::optional<NativeTaskSettlementOrigin> previous;
  std::array<double,8> timeTranslation{};
};
struct PendingHomeArrivalDraft {
  std::array<double,24> header{};
  std::shared_ptr<const NativeHomeRouteBinding> source;
  std::optional<std::array<double,24>> previous;
  uint64_t previousTicket=0;
  std::array<double,8> timeTranslation{};
};
struct PendingBarrierProposal {
  struct CenterCollapse {
    struct WaveMember {
      uint64_t actor,body,slot,generation;
      std::shared_ptr<const NativeAnimalRouteBinding> binding;
      std::shared_ptr<const NativeAnimalRouteRequest> pending;
      std::shared_ptr<const NativeAnimalStrike> strike;
      std::optional<std::array<double,13>> finishedStrike;
      std::optional<std::array<double,11>> waiting;
      uint64_t guardianRevocation=0;
    };
    uint64_t actor,body,slot,generation,assignment,routeTicket;
    double end;
    std::shared_ptr<const NativeAnimalRouteBinding> binding;
    std::shared_ptr<const NativeAnimalStrike> strike;
    std::shared_ptr<const NativeHomeRouteBinding> home;
    std::vector<WaveMember> wave;
    uint64_t waveCenter=0;
  };
  std::optional<CenterCollapse> centerCollapse;
  struct GateRuin {
    uint64_t gate,mechanism;
    CenterCollapse retreat;
    std::optional<std::array<double,13>> stationaryStrike;
  };
  std::optional<GateRuin> gateRuin;
  struct SolidWallCollapse {
    std::vector<uint64_t> entities;
    double end,rate;
    std::optional<SpatialWallShieldExpiry> shield;
    size_t next=0;
    std::optional<CenterCollapse> retainedAnimal;
  };
  std::optional<SolidWallCollapse> solidWallCollapse;
  struct WorkdayShield {
    SpatialWallShieldExpiry shield;
    std::shared_ptr<const NativeIdleCycleBinding> idle;
    double end,rate;
    uint64_t village;
    double homeX,homeZ;
    uint64_t cropTaskBatches=0;
    std::shared_ptr<const NativeAnimalStrike> strike;
    uint64_t terminalPinChanges=0;
    uint64_t guardianRevocation=0;
  };
  std::optional<WorkdayShield> workdayShield;
  std::optional<NativeAnimalStrike> animalStrike;
  std::optional<PendingNativeMotionDraft> resume,start,home,farmArrivalRoute,animalRoute;
  std::optional<PendingTaskActionDraft> action;
  std::optional<PendingTaskConsequenceDraft> consequence;
  std::optional<PendingTaskSettlementDraft> settlement;
  std::optional<PendingHomeArrivalDraft> homeArrival;
  struct InitialIdleBodyDraft {
   std::shared_ptr<const NativeTaskCancellationSource> cancellationSource;
   std::array<double,8> header{};std::shared_ptr<const NativeInitialIdleResourceRequest> source;
   std::shared_ptr<const NativeTaskActionBinding> actionSource;
   int repairTargetKind=0;
   std::optional<NativeInitialIdleBodyOrigin> previous;std::array<double,8> timeTranslation{};
  };
  std::optional<InitialIdleBodyDraft> initialIdleBody;
  struct IdleCycleDraft {
   std::array<double,24> header{};std::shared_ptr<const NativeInitialIdleBodyBinding> body;
   std::shared_ptr<NativeIdleCycle> previousCycle;
   std::shared_ptr<const NativeIdleStrollBinding> strollSource;
   std::shared_ptr<const NativeIdleStrollResourceRequest> failedRequest;
   std::shared_ptr<const NativeFarmArrivalRouteBinding> farmSource;
   std::shared_ptr<const NativeTaskSettlementBinding> settlementSource;NativeIdleCycleBodySource source;
   std::optional<NativeIdleCycleOrigin> previous;std::array<double,8> timeTranslation{};
  };
  std::optional<IdleCycleDraft> idleCycle;
  std::optional<PendingNativeMotionDraft> idleStroll;
  struct WorkerRouteStopDraft {
    uint64_t preparedTicket=0;double preparedAt=0;
    std::vector<double> preparedRoutes,preparedGates;
    std::array<double,8> translation{};
  };
  std::optional<WorkerRouteStopDraft> workerRouteStop;
  struct GateRemovalRoutes {
    // Actor, assignment sequence, route slot, route generation, reserved body.
    using Owner=std::array<uint64_t,5>;
    std::vector<Owner> deliveries,strolls,homes;
    bool operator!=(const GateRemovalRoutes& rhs) const{return deliveries!=rhs.deliveries||strolls!=rhs.strolls||homes!=rhs.homes;}
  };
  struct BarrierAdditionDraft {
    uint64_t preparedTicket=0;double preparedAt=0;std::array<double,8> translation{};
    uint64_t gateId=0;std::map<uint64_t,NativeGate> gate;bool removal=false;
    GateRemovalRoutes retainedRoutes;
  };
  std::optional<BarrierAdditionDraft> barrierAddition;
  bool retainsRoutes=false;
  std::vector<double> routeEffects,gateEffects;
  bool pending=false;uint32_t session=0;uint64_t ticket=0;
  double at=0;uint64_t bodies=0,entities=0,facts=0,intents=0,reservations=0,clock=0,gates=0;
  std::array<uint64_t,3> world{};
  SpatialBarrierProposalInput input{};
  SpatialWorldProposalInput worldInput;
  int kind=0;
};
struct FinishedAnimalStrike {
  uint64_t session,actor,body,target,center,attack,ticket;
  double x,z,radius,phase,yaw,at;
  std::shared_ptr<const NativeAnimalRouteRequest> covered;
  std::shared_ptr<const NativeHomeRouteBinding> flightHome;
  std::shared_ptr<const NativeAnimalRouteRequest> gateSource;
 uint64_t retiredGateTicket=0;
 int wallBarrier=0;
};
struct GuardianApproachInterrupt {
  uint64_t actor,body,revocation;
  double phase,radius;
  bool entering;
  std::optional<std::array<double,2>> exit;
};

// Disposable first-impact experiment. No qualification or generated artefact in the product.
struct HomeEncounterImpact {
  uint64_t worker,animal,workerBody,animalBody,workerAssignment,animalAssignment,spawn;
  uint32_t workerSlot,workerGeneration,animalSlot,animalGeneration;
  double from,at;
  std::array<double,18> pose;
  double resultX,resultZ;
  bool consumed=false,recovered=false;
  uint64_t hit=0;
  std::shared_ptr<const NativeHomeResourceRequest> priorHome;
};
struct FarmBirthSavedHomeProgram {
 double at,x,z,yaw,runPhase,walkPhase,carryPhase,runRemaining,end;
 std::vector<float> points;
};

struct FarmBirthSavedRetreatProgram {
 double start,end,x,z,yaw,phase;
};
struct FarmBirthContact {
  std::shared_ptr<const NativeHomeResourceRequest> home;
  uint64_t animal,animalBody,intentSequence,clockSequence;
  double from,at,animalX,animalZ,animalRadius,resultX,resultZ;
  std::array<uint64_t,3> world;
  uint64_t hit=0;
  std::shared_ptr<const NativeAnimalRouteRequest> approach;
  // A repeated attack holds its service point. Its authorization belongs
  // to the current source, not a particular turn in the attack sequence.
  std::shared_ptr<const NativeAnimalRouteRequest> stationary;
  std::array<float,2> approachGoal{};
  double fallEnd=0,getUpEnd=0;
  uint64_t acquiredAttack=0,acquiredTicket=0;
  struct RootExit {
    uint64_t attack,ticket,assignment,clock,intents;
    double at,x,z,yaw;
    bool consumed=false;
  };
  std::optional<RootExit> rootExit;
  std::shared_ptr<const NativeHomeResourceRequest> flightHome;
  std::shared_ptr<const NativeAnimalRouteRequest> retreat;
  std::shared_ptr<const NativeHomeRouteBinding> retreatHome;
  struct CivilReturn {
    uint64_t assignment,ticket,clock;
    double from,at,x,z;
    uint64_t sequence=0;
    std::shared_ptr<const NativeFarmArrivalResourceRequest> request;
    std::vector<float> path;
  };
  std::optional<CivilReturn> civilReturn;
  std::optional<FarmBirthSavedHomeProgram> restoredHome;
  std::optional<FarmBirthSavedRetreatProgram> restoredRetreat;
  std::pair<uint64_t,uint64_t> restoredHomeStrike{};
};
static std::pair<uint64_t,uint64_t> farmBirthHomeStrikeIdentity(const FarmBirthContact& birth){
  if(birth.rootExit&&birth.rootExit->consumed)return {birth.rootExit->attack,birth.rootExit->ticket};
  return birth.restoredHomeStrike;
}
struct EncounterRetreatCut {
  uint64_t worker=0,workerBody=0,animal=0,animalBody=0,assignment=0,spawn=0,hit=0,retreatRequest=0;
  uint32_t slot=0,generation=0;
  double from=0,at=0,exitX=0,exitZ=0;
  std::array<double,18> origin{};
  bool departed=false;
  std::array<double,18> first{};
  std::array<uint64_t,3> world{};
  uint64_t bodies=0;
  int profile=0;
  std::vector<float> remaining;
  std::optional<PendingNativeMotionDraft> graphicalDraft;
  std::array<double,6> graphicalBoundary{};
};
struct RestoredFlightHome {
 uint64_t id,village;
 double homeX,homeZ;
};
struct RestoredEncounterWorker {
 uint64_t actor,body,hit;
 double x,z,yaw;
 double runPhase,walkPhase,carryPhase,runRemaining;
 bool recovered=false;
 uint64_t spawn=0;
 std::shared_ptr<const NativeAnimalRouteRequest> approach;
 std::optional<RestoredFlightHome> flightHome;
};
struct IntentState {
 std::optional<EncounterRetreatCut> encounterRetreat;
  std::optional<HomeEncounterImpact> homeEncounterImpact;
  std::optional<FarmBirthContact> farmBirthContact;
  std::optional<RestoredEncounterWorker> restoredEncounterWorker;
  std::optional<CenterEncounterStep> centerEncounterStep;
  std::array<double,14> centerEncounterWitness{};
  std::unordered_map<uint64_t,Worker> workers;
  std::unordered_map<uint64_t,Target> targets;
  std::unordered_map<uint64_t,Task> tasks;
  std::set<DamageKey,DamageOrder> damagedWalls,damagedCenters;
  std::vector<double> damagedResults;
  std::vector<CropGroup> cropGroups;
  std::vector<double> cropGroupRows,cropGroupMembers;
  // A crop's physical enclosure verdict is independent of other crops.
  // Group membership may change without invalidating unchanged crop probes.
  std::unordered_map<uint64_t,std::array<CropProtectionStatus,6>> cropProtection;
  uint64_t cropRevision=0;bool cropGroupsDirty=true;
  std::unordered_map<int64_t,std::vector<uint64_t>> cropCells;
  std::unordered_map<uint64_t,PlantSearch> plantSearches;
  std::unordered_map<uint64_t,PlantLease> plantLeases;
  std::array<double,8> plantResult{};
  uint64_t nextPlantLease=1,centerRevision=0;
  std::vector<double> changes,results;
  std::array<double,13> pendingTaskRouteResult{};
  std::vector<double> pendingTaskControlSnapshot,startBindingResult;
  std::vector<float> routes;
  std::vector<std::pair<uint64_t,uint64_t>> proposals;
  std::unordered_map<uint64_t,ActiveIntent> activeIntents;
  // Inverse references to existing intents/route slots, not another nav model.
  std::map<std::tuple<int,int,int>,std::set<uint64_t>> routeSubscribers;
  std::array<std::set<uint64_t>,6> profileParticipants,waitingSubscribers;
  std::set<uint64_t> changedRouteActors;
  uint64_t routeValidations=0,routeValidationSegments=0,reconcileCandidates=0;
#ifdef WILD_DECLARATIVE_ATTACK
  // Experimental high-level intent survives loss of its current route/target.
  // Never used by the production binary.
  struct AttackDeclaration {double radius;int profile;bool dirty;
    bool waiting=false;double since=0,next=0;int attempts=0;
    bool blockedApproach=false;};
  std::unordered_map<uint64_t,AttackDeclaration> attackDeclarations;
  std::set<std::pair<double,uint64_t>> attackDeadlines;
#ifdef WILD_DECLARATIVE_STATS
  uint64_t attackWakeEvents=0,attackWakeVisits=0,attackWakeIdle=0,attackWakeTransitions=0;
#endif
#endif
  std::unordered_map<uint64_t,std::unordered_set<uint64_t>> byTarget,byTask;
  std::unordered_map<uint64_t,std::unordered_set<uint64_t>> byBlockedCropGroup;
  std::vector<double> wallOpportunityActors;
  std::vector<RouteSlot> routeSlots;
  std::vector<float> attackRouteInput;
  std::vector<double> flightSourceInput;
  std::vector<float> routeProgressInput;
  // Transient mobile-body snapshot supplied once at an attack planning event.
  // It never becomes a topological cache or invalidates a committed route.
  std::vector<double> attackBlockers;
  // JS retains a crop lease between committed strikes even after the native
  // attack action has finished. Project those live leases for this request.
  std::vector<double> attackReservedTargets;
  std::array<double,13> attackResult{};
  std::array<double,10> wallAttackResult{};
  // Experimental wall-side graph for comparing native enclosure choices with
  // the current raid selector. Each directed row is wall, from, to, x, z.
  std::unordered_map<int,WallPortalCache> wallPortalCaches;
  uint64_t wallRevision=0,wallPortalBuilds=0;
  std::vector<double> perimeterRows;
  std::vector<double> intentChanges;
  std::vector<double> controlSnapshot;
  std::array<double,10> intentResult{};
  std::array<double,20> timingResult{};
  std::array<double,3> holdResult{};
  std::vector<double> routeHoldResult,routeKnotResult;
  std::array<double,18> sampleResult{};
  uint64_t routeTimeSamples=0;
  int timingRejection=0;
  std::map<uint64_t,uint32_t> reservedBodies;
  std::map<uint64_t,uint32_t> suspendedBodies;
  uint64_t routeSuspensions=0,routeResumptions=0;
  std::array<double,27> suspendedRouteResult{};
  std::array<double,6> reservationResult{};
  uint64_t reservationChecks=0,reservationPairs=0,reservationBodyChecks=0,
    reservationMutationCandidates=0;
  bool executionEnabled=false,bodyDomainActive=false,drainingStops=false,resettingBodies=false;
  std::array<uint64_t,3> executionWorldStamp{};
  std::array<double,18> executionResult{};
  std::array<double,31> taskExecutionResult{};
  std::array<double,14> taskActionRequestResult{};
  std::array<double,8> taskActionRestoreSourceResult{};
  std::vector<double> taskActionRestoreSourcesResult;
  std::vector<double> taskActionBindingResult;
  std::vector<double> taskConsequenceBindingResult;
  std::array<double,22> restoredDeliveryResult{};
  std::array<double,30> deliveryExecutionResult{};
  std::vector<double> taskSettlementBindingResult,homeBindingResult,farmArrivalRouteBindingResult;
  std::array<double,30> farmArrivalExecutionResult{};
  std::vector<double> initialIdleBodyBindingResult;
  std::array<double,20> taskCancellationResult{};
  std::array<double,16> pendingTaskCancellationResult{};
  std::vector<double> idleCycleBindingResult;
  std::array<double,14> idleCycleExecutionResult{};
  std::array<double,14> idleCycleNextResult{};
  std::array<double,26> idleCycleSourceResult{};
  std::vector<double> idleStrollBindingResult;
  std::array<double,42> idleStrollExecutionResult{};
  std::array<double,30> homeExecutionResult{};
  std::array<double,52> homeArrivalResult{};
  std::shared_ptr<const NativeHomeResourceRequest> retiredCarryFlightHome;
  std::shared_ptr<const NativeHomeRouteBinding> retiredGateFlightHome;
  std::array<double,20> homeRequestResult{};
  std::vector<double> homeRequestsResult;
  std::array<double,24> farmArrivalRequestResult{};std::vector<double> farmArrivalRequestsResult;
  std::array<double,25> initialIdleRequestResult{};
  std::array<double,30> strollRequestResult{};std::vector<double> strollRequestsResult;
  std::array<double,9> strollFailedRestResult{};
  std::vector<double> initialIdleRequestsResult;
  std::set<uint64_t> stoppedReservationBodies,removingBodies;
  std::set<uint64_t> stoppedGateRouteActors;
  uint64_t executionAdvances=0,executionEvaluations=0,executionBodyUpdates=0,executionStopInvalidations=0;
  uint64_t staticMutationCandidates=0,staticMutationSegments=0,staticMutationBodyChecks=0,
    staticMutationRevocations=0,staticMutationRejected=0,staticMutationCommits=0;
  uint64_t residencyCandidates=0,residencySegments=0,residencyBodyChecks=0,
    residencyRevocations=0,residencyRejected=0,residencyCommits=0,residencyPinRevision=0;
  uint64_t propMutationCandidates=0,propMutationSegments=0,propMutationBodyChecks=0,
    propMutationRevocations=0,propMutationRejected=0,propMutationCommits=0,propMutationRecipeChunks=0;
  uint64_t terrainCandidates=0,terrainSegments=0,terrainBodyChecks=0,terrainRevocations=0,
    terrainRejected=0,terrainCommits=0,terrainRecipeChunks=0;
  std::map<uint64_t,NativeGate> gates;
  std::unordered_map<uint64_t,uint64_t> gateBodyActors;
  std::vector<double> gateInput,gateResult;
  uint64_t gateBoundaries=0,gateWorkerChecks=0,gatePrefixSegments=0;
  uint64_t gateWaitSegments=0;
  uint64_t gateSweepPairs=0,gateSweepEvaluations=0,gateSweepRejected=0;
  std::array<double,6> gateSweepResult{};
  NativeGateMotionProposal gateMotionProposal;
  uint64_t nextGateMotionTicket=0;
  uint64_t gateRevision=0,nextBarrierProposal=0;
  PendingBarrierProposal barrierProposal;
  std::array<double,25> animalStrikeResult{};
  std::array<double,25> animalRouteResult{};
  // Only the completed native attack attests this stationary body's handoff.
  // Keep the small terminal receipt after revoking the old route and bindings.
  std::unordered_map<uint64_t,FinishedAnimalStrike> finishedAnimalStrikes;
  std::map<uint64_t,GuardianApproachInterrupt> guardianInterrupts;
  const GuardianApproachInterrupt* guardianSource(uint64_t actor) const {
    const auto it=guardianInterrupts.find(uint64_t(actor));
    return it==guardianInterrupts.end()?nullptr:&it->second;
  }
  std::array<double,29> animalCropState{};
  std::array<double,12> stoppedShieldCropResult{};
  std::vector<StoppedShieldCrop> pendingShieldCropStops;
  bool worldMutationPreview=false,worldPreviewRetainsRoutes=true;
  std::set<uint64_t> worldPreviewStoppedRoutes;
  std::array<double,6> barrierProposalResult{};
  std::array<double,5> gateMotionResult{};
  uint64_t gateStaticPairs=0,gateStaticEvaluations=0,gateStaticRejected=0;
  std::array<double,8> gateStaticResult{};
  uint64_t nextGateMechanism=0;
  std::array<double,42> gateMechanismPose{};
  std::array<double,8> gateMechanismCollision{};
  std::vector<double> gateMechanismWorld;
  int gateStaticProofs=0;
  std::array<uint64_t,3> gateStaticWorldStamp{};
  uint32_t session=0;
  uint64_t invalidations=0;
  std::unordered_map<uint64_t,uint64_t> planningCallsByActor;
  uint64_t sequence=0,entityRevision=0,damageRevision=0,plannedEntityRevision=0;
  uint64_t intentSequence=0;
  double effectiveTime=0;
  // Finite presentation watermark of THIS native execution authority. It is
  // committed after execution/commands, never a prepared route's future clock.
  bool causalClock=false,clockPaused=false,clockReanchor=true;
  double clockThrough=0,clockRate=1;
  uint64_t clockSequence=0,clockIntentSequence=0,clockProofSequence=UINT64_MAX;
  std::array<double,8> clockResult{};
  std::array<double,128> coldAnimalBodyInput{};
  std::map<uint64_t,uint64_t> coldAnimalBodies;
  // A temporary fence on the original requests, never another route store.
  std::map<uint64_t,std::shared_ptr<const NativeAnimalRouteRequest>> restoringRoutes;
  std::map<uint64_t,uint64_t> animalBirthBodies;
  std::map<uint64_t,uint64_t> liveAnimalWaveBodies;
  std::map<uint64_t,uint64_t> coordinatedFlights;
  uint64_t animalBirthEvent=0,liveAnimalWaveEvent=0;
  struct WaveRetreatStop {
    uint64_t blocker,blockerBody,assignment;
    uint32_t slot,generation;
    double contact;
  };
  struct AnimalWaveWait {
    uint64_t body,event;
    double at,x,z,radius,yaw,phase,exitX,exitZ;
    double collapseAt=-1;
    std::optional<WaveRetreatStop> retreatStop;
  };
  std::map<uint64_t,AnimalWaveWait> animalWaveWaits;
  std::array<double,11> animalWaveWaitResult{};
  std::array<double,6> waveRetreatStopResult{};
  struct WaveApproachCut {
    uint64_t actor,body,assignment,hitter,attack,center,spawn;
    uint32_t slot,generation;
    double from,to,exitX,exitZ;
    bool advancesBeforeCollapse;
    std::shared_ptr<const NativeAnimalRouteBinding> route;
    std::shared_ptr<const NativeAnimalRouteRequest> request;
    std::array<double,18> origin;
  };
  std::map<uint64_t,WaveApproachCut> waveApproachCuts;
  uint32_t plannedGraphRevision=0;
  int plannedProfile=-1;
  uint64_t routeQueries=0,candidates=0;
  bool proposalOpen=false;
};
IntentState& state(){static IntentState* value=new IntentState();return *value;}
const FinishedAnimalStrike* finishedAnimalStrikeFor(const IntentState& s,uint64_t actor){
  const auto found=s.finishedAnimalStrikes.find(actor);
  return found==s.finishedAnimalStrikes.end()?nullptr:&found->second;
}
#ifdef WILD_DECLARATIVE_ATTACK
void clearAttackDeadline(IntentState& s,uint64_t actor){
  const auto found=s.attackDeclarations.find(actor);
  if(found==s.attackDeclarations.end()||!found->second.waiting)return;
  s.attackDeadlines.erase({found->second.next,actor});found->second.waiting=false;
}
#endif
bool integer(double value,bool allowZero=false){
  return std::isfinite(value)&&value>=double(allowZero?0:1)&&
    value<=maxId&&std::floor(value)==value;
}
bool coordinate(double value){return std::isfinite(value)&&std::abs(value)<2147483000.0;}
static bool coldAnimalBodyMatches(const IntentState& s,uint64_t actor,uint64_t body){
 const auto found=s.coldAnimalBodies.find(actor);
 return found!=s.coldAnimalBodies.end()&&found->second==body;
}
static bool animalWaveWaitBodyCurrent(const IntentState& s,const IntentState::AnimalWaveWait& wait){
  SpatialBodyView body;
  return spatialReadBody(wait.body,body)&&body.kind==1&&body.flags==1&&body.x==wait.x&&body.z==wait.z&&body.r==wait.radius&&
    !s.reservedBodies.count(wait.body)&&!s.suspendedBodies.count(wait.body);
}
static std::optional<std::array<double,11>> animalWaveWaitSnapshot(const IntentState& s,uint64_t actor){
  const auto found=s.animalWaveWaits.find(actor);
  if(found==s.animalWaveWaits.end()||s.activeIntents.count(actor)||!animalWaveWaitBodyCurrent(s,found->second))return std::nullopt;
  const auto& w=found->second;
  return std::array<double,11>{double(actor),double(w.body),double(w.event),w.at,w.x,w.z,w.radius,w.yaw,w.phase,w.exitX,w.exitZ};
}
static bool homeReturnCensus(const IntentState&,uint64_t,uint64_t,const std::map<uint64_t,uint64_t>*);
static bool coldAnimalCohortReady(const IntentState& s){
 if(s.coldAnimalBodies.empty())return true;
 if(!homeReturnCensus(s,s.liveAnimalWaveEvent,0,&s.coldAnimalBodies))return false;
 for(const auto& [actor,id]:s.coldAnimalBodies){
  const auto found=s.activeIntents.find(actor);
  if(const auto* grounded=s.guardianSource(actor)){
   if(found!=s.activeIntents.end()||grounded->body!=id)return false;
   continue;
  }
  const auto wait=s.animalWaveWaits.find(actor);
  if(wait!=s.animalWaveWaits.end()){
   if(found!=s.activeIntents.end()||wait->second.body!=id||!animalWaveWaitBodyCurrent(s,wait->second))return false;
   continue;
  }
  if(found==s.activeIntents.end()||found->second.state!=PlanningState::AwaitingResources)return false;
  const auto& intent=found->second;
  const auto q=intent.restoredAnimalStrike?intent.restoredAnimalStrike->source:intent.animalRouteRequest;
  SpatialBodyView body;
  if(!q||q->actor!=actor||q->body!=id||q->at!=s.effectiveTime||!spatialReadBody(id,body)||body.kind!=1||body.flags!=1||
     body.x!=q->x||body.z!=q->z||body.r!=q->radius)return false;
 }
 return true;
}
bool nativeTaskActionBodyCurrent(const IntentState& s,const ActiveIntent& intent){
  if(!intent.actionBinding||intent.state!=PlanningState::ActionActive||intent.animal||intent.home||intent.retreat||!intent.requiresResources)return false;
  const auto& binding=*intent.actionBinding;const auto& h=binding.actual;
  const auto worker=s.workers.find(intent.actor);const auto task=s.tasks.find(intent.task);SpatialBodyView body;
  return binding.actionSequence&&double(intent.actor)==h[1]&&double(intent.task)==h[2]&&double(intent.target)==h[3]&&
    worker!=s.workers.end()&&worker->second.bodyBound&&double(worker->second.body)==h[4]&&
    task!=s.tasks.end()&&task->second.assigned==intent.actor&&task->second.target==intent.target&&
    spatialReadBody(worker->second.body,body)&&body.kind==0&&body.flags==binding.bodyFlags&&body.x==h[12]&&body.z==h[13]&&body.r==h[14]&&
    worker->second.x==body.x&&worker->second.z==body.z&&!s.reservedBodies.count(worker->second.body)&&!s.suspendedBodies.count(worker->second.body);
}
bool nativeSettlementBodyCurrent(const IntentState& s,const ActiveIntent& intent){
 const bool pendingHome=intent.home&&intent.homeRequest&&!intent.task&&!intent.target&&!intent.generation&&intent.state==PlanningState::AwaitingResources;
 if(!intent.settlementBinding||!intent.requiresResources||intent.animal||intent.retreat||intent.delivery||intent.actionBinding||intent.restoredActionSource||
    (intent.state!=PlanningState::StationaryActive&&intent.state!=PlanningState::AwaitingResources)||
    (intent.state==PlanningState::StationaryActive&&intent.task)||(intent.state==PlanningState::AwaitingResources&&!pendingHome&&(!intent.task||intent.slot>=s.routeSlots.size()||!s.routeSlots[intent.slot].pendingResources||s.routeSlots[intent.slot].generation!=intent.generation)))return false;
 const auto& b=*intent.settlementBinding;const auto& h=b.actual.header;const auto worker=s.workers.find(intent.actor);const auto center=s.targets.find(uint64_t(h[4]));SpatialBodyView body;
 return worker!=s.workers.end()&&(h[21]?intent.home&&!intent.task&&intent.state==PlanningState::StationaryActive&&intent.approachKnown&&intent.approachX==float(h[22])&&intent.approachZ==float(h[23])&&!worker->second.eligible:!intent.home||pendingHome&&!worker->second.eligible)&&b.settlementSequence&&double(intent.actor)==h[1]&&worker!=s.workers.end()&&worker->second.bodyBound&&double(worker->second.body)==h[2]&&double(worker->second.center)==h[4]&&
  spatialReadBody(worker->second.body,body)&&body.kind==0&&body.flags==int(h[19])&&body.x==h[9]&&body.z==h[10]&&body.r==h[12]&&worker->second.x==body.x&&worker->second.z==body.z&&
  !s.reservedBodies.count(worker->second.body)&&!s.suspendedBodies.count(worker->second.body)&&center!=s.targets.end()&&center->second.active&&center->second.kind==4&&center->second.status==0;
}
bool nativeDeliveryBodyCurrent(const IntentState&,const ActiveIntent&);
bool restoredDeliveryBodyCurrent(const IntentState&,const ActiveIntent&);
static bool nativeIdleCycleBodyCurrent(const IntentState&,const ActiveIntent&);
static bool nativeIdleCycleCurrent(const IntentState&,const ActiveIntent&);
bool nativeHomeBodyCurrent(const IntentState&,const ActiveIntent&);
bool nativeFarmArrivalBodyCurrent(const IntentState&,const ActiveIntent&);
bool nativeInitialIdleBodyCurrent(const IntentState& s,const ActiveIntent& intent){
 if(!intent.initialIdleBodyBinding||!intent.requiresResources||intent.animal||intent.retreat||intent.delivery||intent.actionBinding||intent.restoredActionSource||intent.settlementBinding||intent.initialIdleRequest)return false;
 const auto& b=*intent.initialIdleBodyBinding;if(!b.source||!b.bodySequence)return false;const auto& r=*b.source;const auto& h=b.actual.header;
 const bool idle=intent.state==PlanningState::StationaryActive&&!intent.task&&!intent.target&&!intent.home&&!intent.generation&&!intent.lease;
 const bool task=intent.state==PlanningState::AwaitingResources&&intent.task&&!intent.home&&!intent.homeRequest&&intent.slot<s.routeSlots.size()&&s.routeSlots[intent.slot].pendingResources&&s.routeSlots[intent.slot].generation==intent.generation;
 const bool home=intent.state==PlanningState::AwaitingResources&&intent.home&&intent.homeRequest&&!intent.task&&!intent.target&&!intent.generation&&!intent.lease&&intent.homeRequest->initialIdleSourceSequence==b.bodySequence;
 if(!idle&&!task&&!home)return false;
 const auto worker=s.workers.find(intent.actor);const auto center=s.targets.find(r.center);SpatialBodyView body;
 return h[0]==1&&h[1]==double(intent.actor)&&h[2]==double(r.body)&&h[3]==double(r.sequence)&&h[4]==r.at&&h[7]==double(r.profile)&&r.actor==intent.actor&&r.session==s.session&&r.body&&r.mode>=1&&r.mode<=2&&
  intent.profile==r.profile&&worker!=s.workers.end()&&worker->second.center==r.center&&!worker->second.actionActive&&!worker->second.inactiveSequence&&worker->second.bodyBound&&worker->second.body==r.body&&worker->second.x==r.x&&worker->second.z==r.z&&
  spatialReadBody(r.body,body)&&body.kind==0&&body.flags==r.bodyFlags&&body.x==r.x&&body.z==r.z&&body.r==r.radius&&!s.reservedBodies.count(r.body)&&!s.suspendedBodies.count(r.body)&&
  center!=s.targets.end()&&center->second.active&&center->second.kind==4&&center->second.status==0;
}
// A suspended stroll retains the ONE original slot and its executed pose. Home
// may consume that held owner; it must not manufacture an arrived21/initial20.
static bool nativeHeldIdleStrollBodyCurrent(const IntentState& s,const ActiveIntent& intent,uint64_t sequence,uint32_t generation){
 const bool held=intent.state==PlanningState::WaitingBlocked&&!intent.home&&!intent.homeRequest;
 const bool home=intent.state==PlanningState::AwaitingResources&&intent.home&&intent.homeRequest&&intent.homeRequest->idleStrollSourceSequence==sequence&&intent.homeRequest->idleStrollSourceGeneration==generation;
 if((!held&&!home)||!intent.requiresResources||intent.task||intent.target||intent.lease||intent.animal||intent.retreat||intent.delivery||intent.actionBinding||intent.restoredActionSource||intent.settlementBinding||intent.initialIdleRequest||intent.initialIdleBodyBinding||intent.idleCycle||!generation||intent.generation!=generation||intent.slot>=s.routeSlots.size())return false;
 const auto& route=s.routeSlots[intent.slot];const auto& b=route.idleStrollBinding;const auto& p=route.executionPose;const auto worker=s.workers.find(intent.actor);SpatialBodyView body;
 if(!b||!route.active||!route.suspended||!route.resumable||route.reserved||route.pendingResources||!route.hasExecution||route.actor!=intent.actor||route.generation!=generation||p[6]||b->assignmentSequence!=sequence||intent.assignmentSequence!=sequence||route.reservationBody!=uint64_t(b->actual.header[2])||route.startTime!=b->actual.header[10]||route.suspendedAt<route.startTime||route.suspendedAt>=b->actual.header[11]||route.profile!=intent.profile||worker==s.workers.end()||(home&&worker->second.eligible)||worker->second.actionActive||worker->second.inactiveSequence||!worker->second.bodyBound||worker->second.body!=route.reservationBody||double(worker->second.center)!=b->semantic[3])return false;
 const auto suspended=s.suspendedBodies.find(route.reservationBody);
 if(suspended==s.suspendedBodies.end()||suspended->second!=intent.slot||s.reservedBodies.count(route.reservationBody)||!spatialReadBody(route.reservationBody,body)||body.kind!=0||double(body.flags)!=b->semantic[4]||body.r!=route.radius||body.x!=p[0]||body.z!=p[1]||worker->second.x!=body.x||worker->second.z!=body.z)return false;
 if(home){const auto& r=*intent.homeRequest;if(r.initialIdleSourceSequence||r.idleCycleSourceSequence||r.farmArrivalSourceSequence||r.farmArrivalSourceGeneration||r.body!=route.reservationBody||r.profile!=intent.profile||r.bodyFlags!=body.flags||r.radius!=body.r||r.at<route.suspendedAt||r.sequence<=sequence||r.x!=p[0]||r.z!=p[1]||r.yaw!=p[4]||r.runPhase!=p[9]||r.walkPhase!=p[10]||r.carryPhase!=p[11]||r.runRemaining!=p[14])return false;}
 return true;
}
// A task claim retains executed/restored pose values. Its ONE route
// slot owns the new unpublished request; the former corridor is discarded.
static bool nativeHeldIdleTaskBodyCurrent(const IntentState& s,const ActiveIntent& intent){
 if(!intent.heldIdleTaskSource||!intent.requiresResources||!intent.lease||intent.state!=PlanningState::AwaitingResources||!intent.task||!intent.target||intent.animal||intent.home||intent.retreat||intent.delivery||intent.actionBinding||intent.restoredActionSource||intent.settlementBinding||intent.initialIdleRequest||intent.initialIdleBodyBinding||intent.idleCycle||intent.homeRequest||intent.slot>=s.routeSlots.size())return false;
 const auto& r=*intent.heldIdleTaskSource;const auto& route=s.routeSlots[intent.slot];const auto worker=s.workers.find(intent.actor);const auto task=s.tasks.find(intent.task);const auto target=s.targets.find(intent.target);SpatialBodyView body;
 if(!(r.actor==intent.actor&&r.session==s.session&&r.sequence&&r.sequence<intent.resourceRequestSequence&&r.at<=intent.resourceRequestedAt&&r.profile==intent.profile&&route.active&&route.pendingResources&&!route.suspended&&route.actor==intent.actor&&route.generation==intent.generation&&route.originX==r.x&&route.originZ==r.z&&
  worker!=s.workers.end()&&!worker->second.eligible&&!worker->second.actionActive&&!worker->second.inactiveSequence&&worker->second.x==r.x&&worker->second.z==r.z&&task!=s.tasks.end()&&task->second.assigned==intent.actor&&task->second.target==intent.target&&task->second.center==worker->second.center&&target!=s.targets.end()&&target->second.active))return false;
 if(!r.body)return !worker->second.bodyBound&&!worker->second.body;
 return worker->second.bodyBound&&worker->second.body==r.body&&spatialReadBody(r.body,body)&&body.kind==0&&body.flags==r.bodyFlags&&body.r==r.radius&&body.x==r.x&&body.z==r.z&&!s.reservedBodies.count(r.body)&&!s.suspendedBodies.count(r.body);
}
static const NativeIdleStrollBinding* currentIdleStroll(double actor);
static bool nativeCompletedIdleStrollBodyCurrent(const IntentState& s,const ActiveIntent& intent){
 const auto* binding=currentIdleStroll(double(intent.actor));if(!binding)return false;
 const auto& route=s.routeSlots[intent.slot];
 return route.executionPose[6]==1&&route.executionPose[15]==0&&route.executionPose[16]==0&&s.effectiveTime>=binding->actual.header[11];
}
static bool nativeCompletedFarmArrivalBodyCurrent(const IntentState& s,const ActiveIntent& intent){
 if(!nativeFarmArrivalBodyCurrent(s,intent))return false;
 const auto& route=s.routeSlots[intent.slot];
 return route.hasExecution&&route.executionPose[6]==1&&route.executionPose[15]==0&&route.executionPose[16]==0&&s.effectiveTime>=route.farmArrivalBinding->actual.header[11];
}
static std::shared_ptr<const NativeWorkerPoseResourceRequest> captureHeldWorkerTaskSource(const IntentState& s,const ActiveIntent& intent){
 const auto& route=s.routeSlots[intent.slot];const auto& p=route.executionPose;auto r=std::make_shared<NativeWorkerPoseResourceRequest>();
 r->actor=intent.actor;r->session=s.session;r->sequence=intent.assignmentSequence;r->body=route.reservationBody;r->at=route.suspended?route.suspendedAt:route.farmArrivalBinding->actual.header[11];r->profile=intent.profile;r->bodyFlags=route.farmArrivalBinding?route.farmArrivalBinding->requestSource->bodyFlags:int(route.idleStrollBinding->semantic[4]);r->radius=route.radius;
 r->x=p[0];r->z=p[1];r->yaw=p[4];r->runPhase=p[9];r->walkPhase=p[10];r->carryPhase=p[11];r->runRemaining=p[14];return r;
}
bool nativeHeldFarmArrivalBodyCurrent(const IntentState& s,const ActiveIntent& intent);
static const RouteSlot* stoppedTaskHomeSource(const IntentState& s,const ActiveIntent& intent,
    uint64_t assignment,uint32_t generation,SpatialBodyView& body,bool delivery=false){
  if(!assignment||!generation||intent.assignmentSequence!=assignment||intent.generation!=generation||
     intent.slot>=s.routeSlots.size()||!intent.requiresResources||intent.animal||intent.delivery!=delivery||intent.retreat||
     intent.actionBinding||intent.restoredActionSource)return nullptr;
  const auto& route=s.routeSlots[intent.slot];
  if(!route.stoppedTaskForHome||!route.active||!route.suspended||!route.resumable||route.reserved||
     route.pendingResources||!route.hasExecution||route.actor!=intent.actor||route.generation!=generation||
     route.profile!=intent.profile||route.executionPose[6]||route.suspendedAt>s.effectiveTime)return nullptr;

  const auto worker=s.workers.find(intent.actor);
  const auto held=s.suspendedBodies.find(route.reservationBody);
  const auto& pose=route.executionPose;
  if(worker==s.workers.end()||!worker->second.bodyBound||worker->second.body!=route.reservationBody||
     worker->second.actionActive||worker->second.inactiveSequence||
     held==s.suspendedBodies.end()||held->second!=intent.slot||s.reservedBodies.count(route.reservationBody)||
     !spatialReadBody(route.reservationBody,body)||body.kind!=0||body.r!=route.radius||
     body.x!=pose[0]||body.z!=pose[1]||worker->second.x!=body.x||worker->second.z!=body.z)return nullptr;
  return &route;
}
static const RouteSlot* stoppedDeliveryHomeSource(const IntentState& s,const ActiveIntent& intent,
    uint64_t assignment,uint32_t generation,uint64_t crate,uint64_t event,SpatialBodyView& body){
  if(intent.home||intent.task||intent.lease||!intent.target||!crate||!event||
     intent.state!=PlanningState::WaitingBlocked||intent.carriedTarget!=crate)return nullptr;
  const auto* route=stoppedTaskHomeSource(s,intent,assignment,generation,body,true);
  if(!route||route->stoppedDeliveryCrate!=crate||route->stoppedDeliveryRaid!=event||
     route->suspendedAt!=s.effectiveTime)return nullptr;
  const auto& carry=route->consequenceBinding;
  const auto cargo=s.targets.find(crate),center=s.targets.find(intent.target);
  if(!carry||carry->assignmentSequence!=assignment||carry->actual.effect[3]!=double(crate)||
     carry->actual.effect[4]!=double(intent.target)||s.workers.at(intent.actor).center!=intent.target||
     cargo==s.targets.end()||cargo->second.kind!=0||cargo->second.active||
     cargo->second.x!=body.x||cargo->second.z!=body.z||center==s.targets.end()||
     center->second.kind!=4||!center->second.active||center->second.status!=0)return nullptr;
  return route;
}
static bool stoppedDeliveryClockCurrent(const IntentState& s,const ActiveIntent& intent){
  if(intent.slot>=s.routeSlots.size())return false;
  const auto& route=s.routeSlots[intent.slot];SpatialBodyView body;
  return stoppedDeliveryHomeSource(s,intent,intent.assignmentSequence,intent.generation,
    route.stoppedDeliveryCrate,route.stoppedDeliveryRaid,body)!=nullptr;
}
static bool stoppedTaskHomeRequestCurrent(const IntentState& s,const ActiveIntent& intent,
    const NativeHomeResourceRequest& request){
  SpatialBodyView body;
  const auto* route=stoppedTaskHomeSource(s,intent,request.stoppedTaskSourceSequence,request.stoppedTaskSourceGeneration,body);
  if(!route||request.initialIdleSourceSequence||request.idleCycleSourceSequence||
     request.idleStrollSourceSequence||request.farmArrivalSourceSequence||
     request.strollRequestSourceSequence||request.farmRequestSourceSequence||
     request.at<route->suspendedAt||request.sequence<=intent.assignmentSequence)return false;
  if(route->stoppedDeliveryCrate){
    const auto& carry=route->consequenceBinding;
    if(!carry||carry->assignmentSequence!=request.stoppedTaskSourceSequence||
       carry->actual.effect[3]!=double(route->stoppedDeliveryCrate)||
       !request.raidSpawnSequence||request.raidSpawnSequence!=route->stoppedDeliveryRaid||
       request.at!=route->suspendedAt)return false;
  }
  const auto& pose=route->executionPose;
  return request.body==route->reservationBody&&request.profile==route->profile&&
    request.x==pose[0]&&request.z==pose[1]&&request.yaw==pose[4]&&request.runPhase==pose[9]&&
    request.walkPhase==pose[10]&&request.carryPhase==pose[11]&&request.runRemaining==pose[14];
}
bool nativeHomeRequestBodyCurrent(const IntentState& s,const ActiveIntent& intent){
 if(!intent.homeRequest||!intent.home||!intent.requiresResources||intent.task||intent.target||intent.lease||intent.animal||intent.retreat||intent.delivery||intent.state!=PlanningState::AwaitingResources)return false;
 const auto& r=*intent.homeRequest;const bool stroll=r.idleStrollSourceSequence&&(r.completedIdleStroll?!intent.generation&&!s.suspendedBodies.count(r.body)&&r.idleStrollSourceGeneration&&r.idleStrollSourceSequence==intent.assignmentSequence&&r.idleStrollSourceSequence<r.sequence&&!r.initialIdleSourceSequence&&!r.idleCycleSourceSequence&&!r.farmArrivalSourceSequence&&!r.farmArrivalSourceGeneration:nativeHeldIdleStrollBodyCurrent(s,intent,r.idleStrollSourceSequence,r.idleStrollSourceGeneration)),farm=r.farmArrivalSourceSequence&&(r.completedFarmArrival?!intent.generation&&!s.suspendedBodies.count(r.body)&&r.farmArrivalSourceGeneration&&r.farmArrivalSourceSequence==intent.assignmentSequence&&r.farmArrivalSourceSequence<r.sequence&&!r.initialIdleSourceSequence&&!r.idleCycleSourceSequence&&!r.idleStrollSourceSequence&&!r.idleStrollSourceGeneration:nativeHeldFarmArrivalBodyCurrent(s,intent));
 if(r.completedFarmArrival&&!farm||r.completedIdleStroll&&!stroll||r.completedFarmArrival&&r.completedIdleStroll)return false;
 if(r.homeFlightSourceSequence&&(!r.raidSpawnSequence||!r.homeFlightSourceGeneration||intent.generation||
    r.homeFlightSourceSequence!=intent.assignmentSequence||r.homeFlightSourceSequence>=r.sequence))return false;
 if(r.completedTaskSourceSequence&&(!r.completedTaskSourceGeneration||intent.generation||s.suspendedBodies.count(r.body)||
    r.completedTaskSourceSequence!=intent.assignmentSequence||r.completedTaskSourceSequence>=r.sequence||
    r.initialIdleSourceSequence||r.idleCycleSourceSequence||r.idleStrollSourceSequence||r.farmArrivalSourceSequence||
    r.strollRequestSourceSequence||r.farmRequestSourceSequence||r.stoppedTaskSourceSequence||r.completedFarmArrival||r.completedIdleStroll))return false;
 if(r.actionSourceSequence&&(!r.raidSpawnSequence||r.actionSourceSequence>=r.sequence||intent.actionBinding||
    r.completedTaskSourceSequence||r.stoppedTaskSourceSequence||r.initialIdleSourceSequence||r.idleCycleSourceSequence||
    r.idleStrollSourceSequence||r.farmArrivalSourceSequence||r.strollRequestSourceSequence||r.farmRequestSourceSequence))return false;
 const bool taskStop=r.stoppedTaskSourceSequence&&stoppedTaskHomeRequestCurrent(s,intent,r);
 if((r.stoppedTaskSourceSequence&&!taskStop)||(r.idleStrollSourceSequence&&r.farmArrivalSourceSequence)||
    (r.idleStrollSourceSequence?!stroll:r.farmArrivalSourceSequence?!farm:!taskStop&&intent.generation!=0))return false;
 if(intent.settlementBinding&&(!nativeSettlementBodyCurrent(s,intent)||intent.settlementBinding->actual.header[21]))return false;
 if(intent.initialIdleBodyBinding&&!nativeInitialIdleBodyCurrent(s,intent))return false;
 if(intent.homeRequest->idleCycleSourceSequence&&(!intent.idleCycle||intent.idleCycle->binding->cycleSequence!=intent.homeRequest->idleCycleSourceSequence||!nativeIdleCycleBodyCurrent(s,intent)))return false;
 const auto worker=s.workers.find(intent.actor);SpatialBodyView body;
 return r.actor==intent.actor&&r.session==s.session&&r.sequence==intent.resourceRequestSequence&&r.body&&worker!=s.workers.end()&&!worker->second.eligible&&!worker->second.actionActive&&worker->second.bodyBound&&worker->second.body==r.body&&
  worker->second.x==r.x&&worker->second.z==r.z&&spatialReadBody(r.body,body)&&body.x==r.x&&body.z==r.z&&body.r==r.radius&&body.kind==0&&body.flags==r.bodyFlags&&
  !s.reservedBodies.count(r.body)&&(stroll||farm||taskStop||!s.suspendedBodies.count(r.body));
}
bool nativeFarmArrivalRequestCurrent(const IntentState& s,const ActiveIntent& intent){
 if(!intent.farmArrivalRequest||intent.home||intent.task||intent.target||intent.lease||!intent.requiresResources||intent.animal||intent.retreat||intent.delivery||intent.actionBinding||intent.restoredActionSource||intent.settlementBinding||intent.initialIdleRequest||intent.initialIdleBodyBinding||intent.idleCycle||intent.strollRequest||intent.homeRequest||intent.heldIdleTaskSource||intent.state!=PlanningState::AwaitingResources||intent.generation)return false;
 const auto& r=*intent.farmArrivalRequest;const auto worker=s.workers.find(intent.actor);const auto center=s.targets.find(r.center);SpatialBodyView body;
 if(r.actor!=intent.actor||r.session!=s.session||r.sequence!=intent.resourceRequestSequence||r.profile!=intent.profile||worker==s.workers.end()||worker->second.center!=r.center||worker->second.eligible==bool(r.refugeSequence)||worker->second.actionActive||worker->second.inactiveSequence||worker->second.x!=r.x||worker->second.z!=r.z||center==s.targets.end()||!center->second.active||center->second.kind!=4||center->second.status!=0||!center->second.serviceKnown||center->second.serviceX!=r.targetX||center->second.serviceZ!=r.targetZ||center->second.x!=r.centerX||center->second.z!=r.centerZ)return false;
 if(!r.body)return !worker->second.bodyBound&&!worker->second.body;
 return worker->second.bodyBound&&worker->second.body==r.body&&spatialReadBody(r.body,body)&&body.x==r.x&&body.z==r.z&&body.r==r.radius&&body.kind==0&&body.flags==r.bodyFlags&&!s.reservedBodies.count(r.body)&&!s.suspendedBodies.count(r.body);
}
bool nativeFarmArrivalRequestBodyCurrent(const IntentState& s,const ActiveIntent& intent){return intent.farmArrivalRequest&&intent.farmArrivalRequest->body&&nativeFarmArrivalRequestCurrent(s,intent);}
// A Farm contract can expire while its first physical admission is blocked.
// This is only that retained semantic source, never a body or route proof.
bool nativeUnboundFarmHomeCurrent(const IntentState& s,const ActiveIntent& intent){
 if(!intent.homeRequest||!intent.home||intent.state!=PlanningState::AwaitingResources||!intent.requiresResources||intent.lease||intent.task||intent.target||intent.generation||intent.animal||intent.retreat||intent.delivery||intent.actionBinding||intent.restoredActionSource||intent.settlementBinding||intent.initialIdleBodyBinding||intent.idleCycle||intent.farmArrivalRequest||intent.initialIdleRequest||intent.strollRequest||intent.heldIdleTaskSource)return false;
 const auto& r=*intent.homeRequest;const auto worker=s.workers.find(intent.actor);
 return !r.body&&r.farmRequestSourceSequence&&r.farmRequestSourceSequence<r.sequence&&!r.farmArrivalSourceSequence&&!r.idleStrollSourceSequence&&!r.initialIdleSourceSequence&&!r.idleCycleSourceSequence&&r.actor==intent.actor&&r.session==s.session&&r.sequence==intent.resourceRequestSequence&&worker!=s.workers.end()&&!worker->second.bodyBound&&!worker->second.body&&!worker->second.eligible&&!worker->second.actionActive&&!worker->second.inactiveSequence&&worker->second.x==r.x&&worker->second.z==r.z;
}
bool nativeInitialIdleRequestCurrent(const IntentState& s,const ActiveIntent& intent){
 if(!intent.initialIdleRequest||intent.home||intent.task||intent.target||intent.lease||!intent.requiresResources||intent.animal||intent.retreat||intent.delivery||intent.actionBinding||intent.restoredActionSource||intent.settlementBinding||intent.initialIdleBodyBinding||intent.homeRequest||intent.state!=PlanningState::AwaitingResources||intent.generation)return false;
 const auto& r=*intent.initialIdleRequest;const auto worker=s.workers.find(intent.actor);const auto center=s.targets.find(r.center);SpatialBodyView body;
 if(r.actor!=intent.actor||r.session!=s.session||r.sequence!=intent.resourceRequestSequence||worker==s.workers.end()||worker->second.center!=r.center||worker->second.actionActive||worker->second.inactiveSequence||worker->second.x!=r.x||worker->second.z!=r.z||center==s.targets.end()||!center->second.active||center->second.kind!=4||center->second.status!=0)return false;
 if(!r.body)return !worker->second.bodyBound&&!worker->second.body;
 return worker->second.bodyBound&&worker->second.body==r.body&&spatialReadBody(r.body,body)&&body.x==r.x&&body.z==r.z&&body.r==r.radius&&body.kind==0&&body.flags==r.bodyFlags&&!s.reservedBodies.count(r.body)&&!s.suspendedBodies.count(r.body);
}
bool nativeInitialIdleRequestBodyCurrent(const IntentState& s,const ActiveIntent& intent){
 return intent.initialIdleRequest&&intent.initialIdleRequest->body&&nativeInitialIdleRequestCurrent(s,intent);
}
static bool nativeIdleStrollRequestAnchorCurrent(const IntentState& s,const NativeIdleStrollResourceRequest& r){
 const auto found=s.targets.find(r.anchor);if(found==s.targets.end())return false;const auto& a=found->second;
 return r.anchorKind==1?(a.kind==1||a.kind==2)&&a.active&&a.x==r.anchorX&&a.z==r.anchorZ:r.anchorKind==2&&a.kind==4&&a.active&&a.status==0;
}
static bool nativeIdleStrollRequestCurrent(const IntentState& s,const ActiveIntent& intent){
 if(!intent.strollRequest||intent.home||intent.task||intent.target||intent.lease||!intent.requiresResources||intent.animal||intent.retreat||intent.delivery||intent.actionBinding||intent.restoredActionSource||intent.settlementBinding||intent.initialIdleRequest||intent.initialIdleBodyBinding||intent.idleCycle||intent.homeRequest||intent.heldIdleTaskSource||intent.state!=PlanningState::AwaitingResources||intent.generation)return false;
 const auto& r=*intent.strollRequest;const auto worker=s.workers.find(intent.actor);const auto center=s.targets.find(r.center);SpatialBodyView body;
 if(r.actor!=intent.actor||r.session!=s.session||r.sequence!=intent.resourceRequestSequence||r.profile!=intent.profile||worker==s.workers.end()||worker->second.center!=r.center||!worker->second.eligible||worker->second.actionActive||worker->second.inactiveSequence||worker->second.x!=r.x||worker->second.z!=r.z||center==s.targets.end()||!center->second.active||center->second.kind!=4||center->second.status!=0||!nativeIdleStrollRequestAnchorCurrent(s,r))return false;
 if(!r.body)return !worker->second.bodyBound&&!worker->second.body;
 return worker->second.bodyBound&&worker->second.body==r.body&&spatialReadBody(r.body,body)&&body.x==r.x&&body.z==r.z&&body.r==r.radius&&body.kind==0&&body.flags==r.bodyFlags&&!s.reservedBodies.count(r.body)&&!s.suspendedBodies.count(r.body);
}
static bool nativeIdleStrollRequestBodyCurrent(const IntentState& s,const ActiveIntent& intent){return intent.strollRequest&&intent.strollRequest->body&&nativeIdleStrollRequestCurrent(s,intent);}
bool nativeTaskActionsCoherent(const IntentState& s,bool publishStoppedDelivery=false){
  for(const auto& [actor,intent]:s.activeIntents)if(intent.restoredDelivery&&!restoredDeliveryBodyCurrent(s,intent))return false;
  for(const auto& [actor,intent]:s.activeIntents)if(intent.strollRequest&&!nativeIdleStrollRequestBodyCurrent(s,intent))return false;
  for(const auto& [actor,intent]:s.activeIntents)if(intent.heldIdleTaskSource&&!nativeHeldIdleTaskBodyCurrent(s,intent))return false;
  for(const auto& [actor,intent]:s.activeIntents)if(intent.initialIdleBodyBinding&&!nativeInitialIdleBodyCurrent(s,intent)||intent.idleCycle&&!nativeIdleCycleBodyCurrent(s,intent))return false;
  for(const auto& [actor,intent]:s.activeIntents)if(intent.farmArrivalRequest&&!nativeFarmArrivalRequestCurrent(s,intent))return false;
  for(const auto& [actor,intent]:s.activeIntents)if(intent.initialIdleRequest&&!nativeInitialIdleRequestBodyCurrent(s,intent))return false;
   for(const auto& [actor,intent]:s.activeIntents)if(intent.homeRequest&&!nativeHomeRequestBodyCurrent(s,intent)&&!nativeUnboundFarmHomeCurrent(s,intent))return false;
  for(const auto& [actor,intent]:s.activeIntents){
    if(intent.delivery&&!intent.restoredDelivery&&!nativeDeliveryBodyCurrent(s,intent)&&
       !(publishStoppedDelivery&&stoppedDeliveryClockCurrent(s,intent)))return false;
    if(intent.actionBinding&&!nativeTaskActionBodyCurrent(s,intent)||intent.settlementBinding&&!nativeSettlementBodyCurrent(s,intent)||intent.home&&intent.state==PlanningState::RouteActive&&intent.slot<s.routeSlots.size()&&s.routeSlots[intent.slot].homeBinding&&!nativeHomeBodyCurrent(s,intent)||intent.state==PlanningState::RouteActive&&intent.slot<s.routeSlots.size()&&s.routeSlots[intent.slot].farmArrivalBinding&&!nativeFarmArrivalBodyCurrent(s,intent))return false;
  }
  return true;
}
const ActiveIntent* nativeTaskActionForBody(const IntentState& s,uint64_t id){
  const auto owner=s.gateBodyActors.find(id);if(owner==s.gateBodyActors.end())return nullptr;
  const auto intent=s.activeIntents.find(owner->second);
  return intent!=s.activeIntents.end()&&(intent->second.actionBinding||intent->second.restoredActionSource||intent->second.settlementBinding||intent->second.homeRequest||intent->second.farmArrivalRequest||intent->second.initialIdleRequest||intent->second.initialIdleBodyBinding||intent->second.idleCycle||intent->second.heldIdleTaskSource||intent->second.strollRequest||intent->second.restoredDelivery)?&intent->second:nullptr;
}
bool nativeTaskActionBodyCanChange(const IntentState& s,uint64_t id,const SpatialBodyView& proposed){
  const auto* intent=nativeTaskActionForBody(s,id);if(!intent)return true;
  if(intent->settlementBinding){const auto& h=intent->settlementBinding->actual.header;return proposed.kind==0&&proposed.flags==int(h[19])&&proposed.x==h[9]&&proposed.z==h[10]&&proposed.r==h[12];}
  if(!intent->actionBinding){SpatialBodyView current;return spatialReadBody(id,current)&&proposed.kind==current.kind&&proposed.flags==current.flags&&proposed.x==current.x&&proposed.z==current.z&&proposed.r==current.r;}
  const auto& binding=*intent->actionBinding;const auto& h=binding.actual;
  return proposed.kind==0&&proposed.flags==binding.bodyFlags&&proposed.x==h[12]&&proposed.z==h[13]&&proposed.r==h[14];
}
std::array<uint64_t,3> executionWorldStamp(){
  return {spatial_execution_revision(0),spatial_execution_revision(1),spatial_execution_revision(2)};
}
static int attackGateSegmentClear(uint64_t,uint64_t,double,double,double,double,double);
#include "spatial-route-motion.h"
static bool residencyPinChanged(const SpatialBodyView* before,const SpatialBodyView* after){
  const bool activeBefore=before&&(before->flags&1),activeAfter=after&&(after->flags&1);
  if(activeBefore!=activeAfter)return true;
  if(!activeBefore||before->x==after->x&&before->z==after->z&&before->r==after->r)return false;
  std::array<int64_t,4> oldRange{},newRange{};
  return !spatialExecutionResidencyPinRange(before->x,before->z,before->r,oldRange)||
    !spatialExecutionResidencyPinRange(after->x,after->z,after->r,newRange)||oldRange!=newRange;
}
void updateResidencyPinRevision(IntentState& s,const SpatialBodyView* before,const SpatialBodyView* after){
  if(s.bodyDomainActive&&residencyPinChanged(before,after))s.residencyPinRevision++;
}
void recordTimingResult(IntentState& s,int result){
  s.timingRejection=result==1?0:result==0?1:result==-1?2:result==-2?3:4;
}
bool executionBindingCoherent(const IntentState&,uint64_t,uint32_t);
// Each physical peer must be an executed Home at this cut, or its
// replacement request for the same raid. Refuges have no body.
static bool homeReturnCensus(const IntentState& s,uint64_t event,uint64_t animal=0,
    const std::map<uint64_t,uint64_t>* wave=nullptr){
 size_t count=0;
 // C++ work routes use the same timed reservations as attacks. A worker
 // waiting for a clear lane keeps its physical disc and no productive intent.
 for(const auto& [id,body]:s.coordinatedFlights){
  SpatialBodyView origin;
  if(id==animal||(wave&&wave->count(id))||!spatialReadBody(body,origin)||origin.kind!=0||
     origin.flags!=1||s.suspendedBodies.count(body))return false;
  const auto current=s.activeIntents.find(id);
  if(current==s.activeIntents.end()){
   if(s.reservedBodies.count(body))return false;
  }else{
   const auto& home=current->second;
   if(!home.home||home.animal||!s.workers.count(id)||home.slot>=s.routeSlots.size()||
      !executionBindingCoherent(s,body,home.slot))return false;
   const auto& route=s.routeSlots[home.slot];
   if(!route.coordinatedWorker||!route.retireOnArrival||!route.hasExecution||
      origin.x!=route.executionPose[0]||origin.z!=route.executionPose[1])return false;
  }
  ++count;
 }
 for(const auto& [id,intent]:s.activeIntents){
  if(s.coordinatedFlights.count(id))continue;
  if(animal==id||(wave&&wave->count(id)))continue;
  if(!intent.home||!s.workers.count(id))return false;
  const NativeHomeResourceRequest* source=nullptr;
  if(intent.homeRequest){
   if(!nativeHomeRequestBodyCurrent(s,intent))return false;
   source=intent.homeRequest.get();
  }else{
   if(!nativeHomeBodyCurrent(s,intent))return false;
   const auto& route=s.routeSlots[intent.slot];
   source=route.homeBinding->requestSource.get();
  }
  if(source&&source->raidSpawnSequence){
   if(!source->independentFlight||(!source->homeFlightSourceSequence&&!source->actionSourceSequence&&!source->civilSourceSequence&&!source->restoredRaidFlight)||(event&&event!=source->raidSpawnSequence))return false;
   event=source->raidSpawnSequence;
  }else if(animal||wave||intent.homeRequest)return false;
  count++;
 }
 return count+(wave?wave->size():size_t(animal!=0))==size_t(spatial_body_count());
}
bool liveAnimalWaveBody(const IntentState& s,uint64_t actor,uint64_t body){
  const auto owner=s.liveAnimalWaveBodies.find(actor);
  return owner!=s.liveAnimalWaveBodies.end()&&owner->second==body&&
    (s.liveAnimalWaveBodies.size()==size_t(spatial_body_count())||
     homeReturnCensus(s,s.liveAnimalWaveEvent,0,&s.liveAnimalWaveBodies));
}
#ifdef WILD_DECLARATIVE_ATTACK
bool validAttackTransients(const IntentState& s,int blockers,int reserved){
  if(blockers<0||blockers>100000||reserved<0||reserved>100000||
     s.attackBlockers.size()!=size_t(blockers)*3||
     s.attackReservedTargets.size()!=size_t(reserved))return false;
  for(int i=0;i<blockers;i++){
    const size_t at=size_t(i)*3;
    if(!coordinate(s.attackBlockers[at])||!coordinate(s.attackBlockers[at+1])||
       !std::isfinite(s.attackBlockers[at+2])||s.attackBlockers[at+2]<=0||
       s.attackBlockers[at+2]>2)return false;
  }
  for(double id:s.attackReservedTargets)if(!integer(id))return false;
  return true;
}
#endif
bool parse(const double* row,Change& change){
  if(!integer(row[0],true)||row[0]>1||!integer(row[1])||row[1]>6||
    !integer(row[2]))return false;
  change.op=int(row[0]);change.kind=int(row[1]);change.id=uint64_t(row[2]);
  if(!change.op){
    if(change.kind!=2||row[3]==0)return true;
    if(!integer(row[3])||!coordinate(row[4])||!coordinate(row[5])||
       !integer(row[6])||!integer(row[7])||!std::isfinite(row[8])||!integer(row[9]))return false;
    change.cropLoss=Change::CropLoss{uint64_t(row[3]),uint64_t(row[6]),uint64_t(row[7]),
      uint64_t(row[9]),row[4],row[5],row[8]};
    return true;
  }
  if(!integer(row[3],true)||!coordinate(row[4])||!coordinate(row[5])||
    !integer(row[6],true)||!integer(row[7],true)||
    !std::isfinite(row[8])||!std::isfinite(row[9]))return false;
  change.center=uint64_t(row[3]);change.x=row[4];change.z=row[5];
  change.assigned=uint64_t(row[6]);change.flag=row[6]!=0;
  change.target=uint64_t(row[7]);change.created=row[8];change.rank=row[9];
  if(change.kind==1)return (change.center>0||row[6]==0)&&
    row[6]<=1&&row[7]<=1;
  if(change.kind==2)return change.center<=4&&row[6]<=1&&change.rank>=0;
  if(change.kind==4)return (change.center==3||change.center==4)&&
    row[4]>=0&&row[5]>0&&row[4]<=row[5]&&row[6]<=2&&row[7]<=5;
  if(change.kind==5)return change.center>=1&&change.center<=8&&
    change.x>=0&&row[6]==0&&row[7]==0;
  if(change.kind==6)return change.center==4&&row[6]==0&&row[7]==0;
  return change.center>0&&change.target>0&&integer(row[4],true)&&row[4]<=2;
}
void clearProposal(IntentState& s){s.proposals.clear();s.proposalOpen=false;}
void clearRouteDependencies(IntentState& s,ActiveIntent& intent){
  const int profile=intent.dependencyProfile;
  if(profile<0)return;
  for(const auto& [x,z]:intent.routeSectors){
    const auto key=std::make_tuple(profile,x,z);
    auto found=s.routeSubscribers.find(key);
    if(found!=s.routeSubscribers.end()){
      found->second.erase(intent.actor);
      if(found->second.empty())s.routeSubscribers.erase(found);
    }
  }
  s.profileParticipants[profile].erase(intent.actor);
  s.waitingSubscribers[profile].erase(intent.actor);
  intent.routeSectors.clear();intent.dependencyProfile=-1;
}
void subscribeRouteSegment(IntentState& s,ActiveIntent& intent,
    double x,double z,double endX,double endZ){
  const int size=lazy_sector_size();
  if(size<=0)return;
  // Cover the entire swept connector, including fractional endpoints and the
  // largest supported body. Subdivision bounds the cells per diagonal segment.
  // Include footprint, +/-0.8 m slope samples and their enclosing mesh corners.
  constexpr double margin=5;
  const int steps=std::max(1,int(std::ceil(std::hypot(endX-x,endZ-z)/(size*.5))));
  const double startX=x,startZ=z;
  for(int i=1;i<=steps;i++){
    const double nextX=startX+(endX-startX)*i/steps,
      nextZ=startZ+(endZ-startZ)*i/steps;
    const int minX=int(std::floor((std::min(x,nextX)-margin)/size)),
      maxX=int(std::floor((std::max(x,nextX)+margin)/size)),
      minZ=int(std::floor((std::min(z,nextZ)-margin)/size)),
      maxZ=int(std::floor((std::max(z,nextZ)+margin)/size));
    for(int sx=minX;sx<=maxX;sx++)for(int sz=minZ;sz<=maxZ;sz++)
      if(intent.routeSectors.emplace(sx,sz).second)
        s.routeSubscribers[{intent.profile,sx,sz}].insert(intent.actor);
    x=nextX;z=nextZ;
  }
}
void indexRouteDependencies(IntentState& s,ActiveIntent& intent){
  clearRouteDependencies(s,intent);
  if(intent.profile<0||intent.profile>=6)return;
  if(intent.state!=PlanningState::RouteActive&&intent.state!=PlanningState::AwaitingResources&&
     intent.state!=PlanningState::WaitingUnknown&&
     intent.state!=PlanningState::WaitingBlocked)return;
  intent.dependencyProfile=intent.profile;
  s.profileParticipants[intent.profile].insert(intent.actor);
  if(intent.state!=PlanningState::RouteActive&&intent.state!=PlanningState::AwaitingResources){
    s.waitingSubscribers[intent.profile].insert(intent.actor);return;
  }
  if(intent.slot>=s.routeSlots.size())return;
  const auto& route=s.routeSlots[intent.slot];
  if(!route.active||route.generation!=intent.generation)return;
  const int original=lazy_selected_context();
  if(original!=intent.profile)spatial_select_nav_profile_index(intent.profile);
  const auto worker=s.workers.find(intent.actor);
  double x=intent.animal?intent.routeStartX:
    worker!=s.workers.end()?worker->second.x:intent.routeStartX;
  double z=intent.animal?intent.routeStartZ:
    worker!=s.workers.end()?worker->second.z:intent.routeStartZ;
  for(size_t i=size_t(intent.routeCursor)*2;i+1<route.points.size();i+=2){
    subscribeRouteSegment(s,intent,x,z,route.points[i],route.points[i+1]);
    x=route.points[i];z=route.points[i+1];
  }
  if(original!=intent.profile)spatial_select_nav_profile_index(original);
}
void drainStoppedReservations(IntentState& s,const std::set<uint64_t>* stoppedTasks=nullptr);
extern "C" bool replaceConflictedFlightHome(IntentState& s,ActiveIntent& intent);
bool intentHasSuspendedRoute(const IntentState& s,const ActiveIntent& intent){
  if(intent.slot>=s.routeSlots.size())return false;
  const auto& route=s.routeSlots[intent.slot];
  return route.active&&route.suspended&&route.actor==intent.actor&&route.generation==intent.generation;
}
uint64_t emitIntentChange(IntentState& s,ActiveIntent& intent,const std::set<uint64_t>* stoppedTasks=nullptr){
  intent.pendingTaskCancellation.reset();
  indexRouteDependencies(s,intent);
  const IntentEvent event=intent.state==PlanningState::RouteActive?
    (intent.revokedGeneration?IntentEvent::RouteReplaced:IntentEvent::RouteAssigned):
    intent.revokedGeneration?
      ((intent.state==PlanningState::ActionActive||intent.state==PlanningState::StationaryActive)?IntentEvent::RouteCompleted:
        IntentEvent::RouteInvalidated):IntentEvent::IntentChanged;
  const uint64_t transitionSequence=++s.intentSequence;
  if(intent.state==PlanningState::AwaitingResources){intent.resourceRequestSequence=transitionSequence;intent.resourceRequestedAt=s.effectiveTime;if(intent.restoredActionSource){intent.restoredActionSource->requestSequence=transitionSequence;if(intent.actionRequest)intent.actionRequest->requestedAt=s.effectiveTime;}}
  if(event==IntentEvent::RouteAssigned||event==IntentEvent::RouteReplaced){
    intent.actionRequest.reset();
    intent.assignmentSequence=transitionSequence;intent.assignedAt=s.effectiveTime;
  }
  s.intentChanges.insert(s.intentChanges.end(),{double(intent.actor),
    double(int(intent.state)),double(intent.task),double(intent.target),
    double(s.session),intent.state==PlanningState::RouteActive?double(intent.slot):0,
    intent.state==PlanningState::RouteActive?double(intent.generation):0,
    double(intent.topology),double(transitionSequence),s.effectiveTime,
    intent.revokedGeneration?double(s.session):0,double(intent.revokedSlot),
    double(intent.revokedGeneration),double(int(event)),double(intentProtocolVersion)});
  intent.revokedSlot=0;intent.revokedGeneration=0;
  drainStoppedReservations(s,stoppedTasks);
  return transitionSequence;
}
void releaseGateCrossings(IntentState&,const RouteSlot&,bool keepGateMotor=false,
    const std::vector<uint64_t>* retainedMotors=nullptr);
void releaseRoute(IntentState& s,ActiveIntent& intent,bool keepGateMotor=false,
    const std::vector<uint64_t>* retainedMotors=nullptr){
  intent.animalStrike.reset();intent.restoredAnimalStrike.reset();intent.animalRouteRequest.reset();intent.stoppedShieldCrop.reset();
  intent.pendingTaskCancellation.reset();
  intent.actionRequest.reset();
  intent.restoredActionSource.reset();
  intent.actionBinding.reset();
  intent.deliveryEndpointWait.reset();
  intent.settlementBinding.reset();
  intent.initialIdleBodyBinding.reset();
  intent.idleCycle.reset();
  intent.heldIdleTaskSource.reset();
  intent.strollRequest.reset();
  intent.farmArrivalRequest.reset();
  clearRouteDependencies(s,intent);
  if(intent.slot<s.routeSlots.size()){
    RouteSlot& route=s.routeSlots[intent.slot];
    if(route.active&&route.generation==intent.generation){
      if(!route.suspended&&!route.pendingResources){intent.revokedSlot=intent.slot;intent.revokedGeneration=intent.generation;}
      releaseGateCrossings(s,route,keepGateMotor,retainedMotors);
      if(route.reserved){
        s.residencyPinRevision++;
        if(s.executionEnabled&&!s.resettingBodies&&!s.removingBodies.count(route.reservationBody))
          s.stoppedReservationBodies.insert(route.reservationBody);
        s.reservedBodies.erase(route.reservationBody);route.reserved=false;
      }
      if(route.suspended)s.suspendedBodies.erase(route.reservationBody);
      if(route.coordinatedWorker){route.coordinatedWorker=false;route.retireOnArrival=false;}
      route.taskEndpointBlocker=0;
      route.taskGateWait.reset();
      route.suspended=route.resumable=false;route.motionOffset.fill(0);route.suspendedAt=0;route.stoppedTaskForHome=route.stoppedTaskReplanWaiting=false;
      route.stoppedDeliveryCrate=route.stoppedDeliveryRaid=0;
      route.centerEncounter.reset();route.animalRouteBinding.reset();route.startBinding.reset();route.consequenceBinding.reset();route.homeBinding.reset();route.idleStrollBinding.reset();route.farmArrivalBinding.reset();route.active=route.pendingResources=false;route.points.clear();route.distances.clear();route.timingMode=0;
      route.holds.clear();route.waitGate=0;route.gateCandidate=route.workerDrySweep=route.workerWadingSweep=route.animalAttackSweep=false;route.departureTime=0;
      route.gateReservations.clear();route.gateAdmitted=false;
      route.generation++;
    }
  }
  intent.slot=0;intent.generation=0;
}
// Suspension retains the ONE allocated slot, but revokes its executable handle.
// Cancel/target changes still use releaseRoute and permanently discard it.
bool routeCanSuspend(const IntentState& s,const ActiveIntent& intent){
  if(s.resettingBodies||intent.state!=PlanningState::RouteActive||intent.animal||intent.slot>=s.routeSlots.size())return false;
  const auto& route=s.routeSlots[intent.slot];
  if(!route.active||route.suspended||!route.resumable||!route.reserved||route.generation!=intent.generation)return false;
  const auto pose=route.hasExecution?route.executionPose:sampleRouteTiming(route,route.startTime);
  SpatialBodyView body;
  return !pose[6]&&spatialReadBody(route.reservationBody,body)&&body.x==pose[0]&&body.z==pose[1];
}
bool suspendRoute(IntentState& s,ActiveIntent& intent){
  if(!routeCanSuspend(s,intent))return false;
  auto& route=s.routeSlots[intent.slot];
  const auto pose=route.hasExecution?route.executionPose:sampleRouteTiming(route,route.startTime);
  intent.revokedSlot=intent.slot;intent.revokedGeneration=intent.generation;
  clearRouteDependencies(s,intent);releaseGateCrossings(s,route);
  s.reservedBodies.erase(route.reservationBody);route.reserved=false;
  s.suspendedBodies.emplace(route.reservationBody,intent.slot);
  if(s.executionEnabled)s.stoppedReservationBodies.insert(route.reservationBody);
  route.gateReservations.clear();route.gateAdmitted=false;
  route.executionPose=pose;route.hasExecution=true;route.suspended=true;route.suspendedAt=s.effectiveTime;route.stoppedTaskReplanWaiting=false;
  if(!++route.generation)route.generation=1;
  intent.generation=route.generation;intent.state=PlanningState::WaitingBlocked;
  intent.runBudget=pose[14];s.bodyDomainActive=true;s.residencyPinRevision++;s.routeSuspensions++;return true;
}
void stopRouteForEvent(IntentState& s,ActiveIntent& intent,bool preserveTask=false){
  if(suspendRoute(s,intent)){
    if(preserveTask)s.routeSlots[intent.slot].stoppedTaskForHome=true;
    return;
  }
  releaseRoute(s,intent);intent.state=PlanningState::NeedsPlan;
}
void releaseIntent(IntentState& s,uint64_t actor,PlanningState next,bool notify=true,bool keepGateMotor=false){
  const auto found=s.activeIntents.find(actor);
  if(found==s.activeIntents.end())return;
  ActiveIntent& intent=found->second;
  if(intent.target){auto it=s.byTarget.find(intent.target);
    if(it!=s.byTarget.end()){it->second.erase(actor);if(it->second.empty())s.byTarget.erase(it);}}
  if(intent.task){auto it=s.byTask.find(intent.task);
    if(it!=s.byTask.end()){it->second.erase(actor);if(it->second.empty())s.byTask.erase(it);}}
  for(uint64_t group:intent.blockedCropGroups){
    auto it=s.byBlockedCropGroup.find(group);
    if(it!=s.byBlockedCropGroup.end()){
      it->second.erase(actor);
      if(it->second.empty())s.byBlockedCropGroup.erase(it);
    }
  }
  intent.blockedCropGroups.clear();
  releaseRoute(s,intent,keepGateMotor);intent.restoredWaitingTaskMotion.reset();intent.state=next;
  if(notify)emitIntentChange(s,intent);
  intent.task=0;intent.target=0;if(notify)s.invalidations++;
}
static bool intactAttackCenter(const Target& target){
 return target.active&&target.kind==4&&target.damageKnown&&target.status==0;
}
static bool intactAttackGate(const IntentState& s,const Target& target,uint64_t mechanism){
 if(!mechanism||!target.active||target.kind!=3||!target.damageKnown||target.status!=0)return false;
 const auto gate=s.gates.find(target.id);
 return gate!=s.gates.end()&&gate->second.mesh&&gate->second.status==0&&gate->second.mechanism==mechanism;
}
static bool intactAttackSolidWall(const IntentState& s,const Target& target,int barrier){
 return barrier>0&&target.active&&target.kind==3&&target.damageKnown&&target.status==0&&!s.gates.count(target.id)&&
   spatialDefenseBarrierMatches(barrier,target.x,target.z,target.shape*1.09,.22*target.wallDepthScale,target.yaw);
}
static double animalAttackPurpose(const NativeAnimalRouteRequest& request){
 return request.wallBarrier?3.:request.attackGateMechanism?2.:request.attackCenter?1.:0.;
}
// A wave can still pace crop approaches around a fallen center. The
// lease belongs to the live crop, never to the lost site.
static bool wavePaceSite(const IntentState& s,uint64_t actor,uint64_t body,const Target& site){
 return site.kind==4&&site.damageKnown&&(liveAnimalWaveBody(s,actor,body)||coldAnimalBodyMatches(s,actor,body))&&
   (site.status==2?site.hp==0:site.active&&(site.status==0||site.status==1));
}
static bool animalRouteDestinationCurrent(const IntentState& s,const ActiveIntent& intent,const NativeAnimalRouteRequest& q){
 if(intent.retreat)return !intent.lease&&!intent.target&&!q.target&&!q.center&&intent.approachKnown&&
   intent.approachX==float(q.targetX)&&intent.approachZ==float(q.targetZ);
 const auto target=s.targets.find(q.target),center=s.targets.find(q.center);
 return intent.lease&&target!=s.targets.end()&&target->second.active&&
   (q.attackGateMechanism?intactAttackGate(s,target->second,q.attackGateMechanism):
    q.wallBarrier?intactAttackSolidWall(s,target->second,q.wallBarrier):q.attackCenter?(q.target==q.center&&intactAttackCenter(target->second)):target->second.kind<3)&&
   target->second.x==q.targetX&&target->second.z==q.targetZ&&center!=s.targets.end()&&
   (center->second.active||(target->second.kind<3&&!q.shieldPolygon&&wavePaceSite(s,q.actor,q.body,center->second)))&&
   center->second.x==q.centerX&&center->second.z==q.centerZ;
}

// The stopped disc stays in the body registry. Reuse the leased endpoint and
// remaining waypoints as input to the normal Route26 sweep and reservation.
static bool requestStoppedWaveRoute(IntentState& s,ActiveIntent& intent){
 if(!s.causalClock||!intent.animal||!intent.requiresResources||!intent.approachKnown||
    intent.state!=PlanningState::RouteActive||intent.slot>=s.routeSlots.size())return false;
 const auto& route=s.routeSlots[intent.slot];
 const auto& binding=route.animalRouteBinding;
 const auto& pose=route.executionPose;
 SpatialBodyView body;
 if(!binding||!binding->source||binding->flightHome||!route.hasExecution||pose[6]||
    binding->assignmentSequence!=intent.assignmentSequence||binding->source->body!=route.reservationBody||
    binding->source->actor!=intent.actor||binding->source->target!=intent.target||
    (binding->source->shieldPolygon&&!spatialShieldFootprintCurrent(binding->source->shieldPolygon,
       binding->source->shieldX,binding->source->shieldZ,binding->source->shieldRadius))||
    !liveAnimalWaveBody(s,intent.actor,route.reservationBody)||
    !executionBindingCoherent(s,route.reservationBody,intent.slot)||
    !spatialReadBody(route.reservationBody,body)||body.kind!=1||body.flags!=1||
    body.x!=pose[0]||body.z!=pose[1]||body.r!=binding->source->radius||
    !animalRouteDestinationCurrent(s,intent,*binding->source))return false;
 const size_t cursor=size_t(pose[5])*2;
 if(cursor>=route.points.size())return false;
 std::vector<float> remaining(route.points.begin()+cursor,route.points.end());
 const auto slot=intent.slot;
 auto request=std::make_shared<NativeAnimalRouteRequest>(*binding->source);
 request->at=s.effectiveTime;
 request->x=pose[0];request->z=pose[1];request->heading=pose[4];request->phase=pose[3];
 request->entering=!intent.retreat&&pose[15]==1;
 releaseRoute(s,intent);
 auto& replacement=s.routeSlots[slot];
 const auto generation=replacement.generation?replacement.generation:1;
 replacement=RouteSlot{};
 replacement.points=std::move(remaining);
 replacement.actor=intent.actor;
 replacement.originX=request->x;replacement.originZ=request->z;
 replacement.active=replacement.pendingResources=true;
 replacement.generation=generation;
 intent.slot=slot;intent.generation=generation;
 intent.routeStartX=float(request->x);intent.routeStartZ=float(request->z);intent.routeCursor=0;
 intent.state=PlanningState::AwaitingResources;
 intent.animalRouteRequest=request;
 request->sequence=emitIntentChange(s,intent);
 s.entityRevision++;
 return true;
}
static double farmBirthApproachFallDeadline(const IntentState& s,const RouteSlot& route,uint64_t blocker){
 const auto& contact=s.farmBirthContact;
 if(!contact||!contact->approach||contact->home->body!=blocker||route.actor!=contact->animal||
    !route.animalAttackSweep||route.attackGateMechanism||executionWorldStamp()!=contact->world||
    spatial_body_count()!=2||nav_farm_birth_contact_current(double(contact->home->actor),double(blocker),double(contact->hit))!=1)
  return 0;
 const auto intent=s.activeIntents.find(route.actor);
 if(intent==s.activeIntents.end()||intent->second.retreat)return 0;
 const auto& source=route.animalRouteBinding?route.animalRouteBinding->source:intent->second.animalRouteRequest;
 if(source!=contact->approach||route.originX!=source->x||route.originZ!=source->z||route.startTime!=contact->at||
    route.points.size()!=2||route.points[0]!=contact->approachGoal[0]||route.points[1]!=contact->approachGoal[1]||
    route.distances.size()!=1||routeTimeAtDistance(route,route.distances.back())>=contact->fallEnd)
  return 0;
 return contact->fallEnd;
}
static double farmBirthStationaryDeadline(const IntentState& s,const RouteSlot& route,uint64_t blocker){
 const auto& birth=s.farmBirthContact;
 if(!birth||!birth->stationary||blocker!=birth->home->body||route.actor!=birth->animal||
    !route.animalAttackSweep||route.attackGateMechanism||!route.points.empty()||!route.distances.empty()||
    executionWorldStamp()!=birth->world||spatial_body_count()!=2||
    nav_farm_birth_contact_current(double(birth->home->actor),double(blocker),double(birth->hit))!=1)return 0;
 const auto intent=s.activeIntents.find(birth->animal);
 if(intent==s.activeIntents.end()||intent->second.retreat)return 0;
 const auto source=route.animalRouteBinding?route.animalRouteBinding->source:intent->second.animalRouteRequest;
 if(!source||route.originX!=source->x||route.originZ!=source->z||route.startTime!=source->at)return 0;
 if(source!=birth->stationary)return 0;
 // An unacquired pose cannot carry a worker across a recovery boundary.
 // The committed stationary strike remains valid through Fall until GetUp.
 const auto& strike=intent->second.animalStrike;
 return source->at<birth->fallEnd&&(!strike||strike->source()!=source)?birth->fallEnd:birth->getUpEnd;
}
static bool farmBirthFlightRouteClear(const IntentState&,const RouteSlot&,const NativeHomeResourceRequest*,uint64_t);
#include "spatial-route-reservations.h"
static const RouteSlot* farmBirthRetreatHome(const IntentState& s,const FarmBirthContact& birth){
 if(!birth.flightHome||executionWorldStamp()!=birth.world||spatial_body_count()!=2)return nullptr;
 const auto worker=s.activeIntents.find(birth.flightHome->actor);
 if(worker==s.activeIntents.end()||!nativeHomeBodyCurrent(s,worker->second))return nullptr;
 const auto& route=s.routeSlots[worker->second.slot];
 if(route.homeBinding->requestSource!=birth.flightHome||!route.hasExecution||route.executionPose[6]||
    route.executionPose[7]!=s.effectiveTime||!route.gateReservations.empty()||
    (birth.retreatHome&&route.homeBinding!=birth.retreatHome))return nullptr;
 return &route;
}

extern "C" EMSCRIPTEN_KEEPALIVE int nav_farm_birth_return_prepare(double session,double at,
    double homeAssignment,double homeTicket,double retreatAssignment,double x,double z){
 auto& s=state();auto& birth=s.farmBirthContact;
 if(!birth||!birth->retreat||!birth->retreatHome||!birth->flightHome||birth->civilReturn||session!=double(s.session)||
    s.clockThrough!=s.effectiveTime||!integer(homeAssignment)||!integer(homeTicket)||!integer(retreatAssignment)||
    !coordinate(x)||!coordinate(z)||!std::isfinite(at)||at<=s.effectiveTime||at-s.effectiveTime>.021||
    s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -2;
 const auto* home=farmBirthRetreatHome(s,*birth);
 const auto worker=s.activeIntents.find(birth->flightHome->actor),animal=s.activeIntents.find(birth->animal);
 if(!home||worker->second.assignmentSequence!=uint64_t(homeAssignment)||home->homeBinding->actual.ticket!=uint64_t(homeTicket)||
    animal==s.activeIntents.end()||animal->second.assignmentSequence!=uint64_t(retreatAssignment)||
    !animal->second.retreat||animal->second.slot>=s.routeSlots.size())return -2;
 const auto& retreat=s.routeSlots[animal->second.slot];
 if(!retreat.animalRouteBinding||retreat.animalRouteBinding->source!=birth->retreat||!retreat.hasExecution||
    retreat.executionPose[6]||retreat.executionPose[7]!=s.effectiveTime)return -2;
 if(sampleRouteTiming(retreat,at)[6]!=1)return 0;
 const double oldX=home->executionPose[0],oldZ=home->executionPose[1],distance=std::hypot(x-oldX,z-oldZ);
 if(distance<=0||distance>.04||spatial_execution_segment_clear(oldX,oldZ,x,z,home->radius)!=1||
    spatial_body_segment_clear(double(birth->flightHome->body),oldX,oldZ,x,z,-1)!=1)return -3;
 birth->civilReturn=FarmBirthContact::CivilReturn{uint64_t(homeAssignment),uint64_t(homeTicket),s.clockSequence,s.effectiveTime,at,x,z};
 return 1;
}

extern "C" EMSCRIPTEN_KEEPALIVE int nav_farm_birth_return_consume(double session,double at,double x,double z){
 auto& s=state();auto& birth=s.farmBirthContact;
 if(!birth||!birth->civilReturn||session!=double(s.session)||s.activeIntents.count(birth->animal)||
    spatial_body_count()!=1||executionWorldStamp()!=birth->world||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -2;
 auto& cut=*birth->civilReturn;
 if(cut.sequence||at!=cut.at||at!=s.effectiveTime||s.clockThrough!=cut.from||s.clockSequence!=cut.clock||x!=cut.x||z!=cut.z)return -2;
 const uint64_t id=birth->flightHome->actor,body=birth->flightHome->body;
 const auto worker=s.activeIntents.find(id);
 const auto row=s.workers.find(id);
 if(worker==s.activeIntents.end()||row==s.workers.end()||worker->second.assignmentSequence!=cut.assignment||
    !nativeHomeBodyCurrent(s,worker->second))return -2;
 const auto& route=s.routeSlots[worker->second.slot];
 if(route.homeBinding!=birth->retreatHome||route.homeBinding->actual.ticket!=cut.ticket||
    route.executionPose[7]!=cut.from||route.executionPose[6])return -2;
 SpatialBodyView before;
 if(!spatialReadBody(body,before)||!spatialMoveBodyFromIntent(body,x,z))return -3;
 auto after=before;after.x=x;after.z=z;updateResidencyPinRevision(s,&before,&after);
 row->second.x=x;row->second.z=z;
 releaseIntent(s,id,PlanningState::Cancelled);s.activeIntents.erase(worker);
 cut.sequence=s.intentSequence;s.executionBodyUpdates++;s.entityRevision++;
 return 1;
}
static const RouteSlot* currentTaskResourceRoute(const IntentState& s,const ActiveIntent& intent){
  if(intent.animal||intent.home||!intent.requiresResources||intent.state!=PlanningState::AwaitingResources||
     !intent.resourceRequestSequence||intent.slot>=s.routeSlots.size())return nullptr;
  const auto& route=s.routeSlots[intent.slot];
  if(!route.active||!route.pendingResources||route.suspended||route.actor!=intent.actor||route.generation!=intent.generation)return nullptr;
  const auto task=s.tasks.find(intent.task);const auto target=s.targets.find(intent.target);
  if(task==s.tasks.end()||task->second.assigned!=route.actor||task->second.target!=intent.target||
     target==s.targets.end()||!target->second.active)return nullptr;
  return &route;
}
bool gateStaticProofCurrent(const IntentState&);
bool gateRouteBindingsCoherent(const IntentState&,const RouteSlot&,uint32_t);
bool gateMotionPending(const NativeGate&,double);
double gateOpening(const NativeGate&,double);
bool gateStationaryEgressClear(const IntentState&,const NativeGate&,double,double,const std::vector<float>&,const SpatialBodyView&);
#include "spatial-task-consequence-source.h"
#include "spatial-idle-cycle.h"
static bool encounterCrossingsReady(const IntentState&,const RouteSlot&,uint32_t);
static bool centerEncounterAfterGate(const IntentState&,const RouteSlot&,uint32_t,double,double,double,double,double);
static const NativeAnimalStrike* farmBirthGetUpStrike(const IntentState& s,const FarmBirthContact& birth,
    uint64_t attack,uint64_t ticket,double at){
 const auto intent=s.activeIntents.find(birth.animal);
 if(!birth.stationary||intent==s.activeIntents.end()||intent->second.retreat)return nullptr;
 const auto& strike=intent->second.animalStrike;
 if(!strike||strike->source()!=birth.stationary||
    strike->attackId!=attack||strike->header[17]!=double(ticket)||at<strike->header[15]||at>=strike->header[16]||
    executionWorldStamp()!=birth.world||spatial_body_count()!=2)return nullptr;
 const bool hasExited=(birth.rootExit&&birth.rootExit->consumed)||(birth.restoredHome&&birth.flightHome);
 if(strike->restored){
  if(intent->second.generation||intent->second.restoredAnimalStrike!=strike->restored||
     s.reservedBodies.count(birth.animalBody)||s.suspendedBodies.count(birth.animalBody)||
     (!hasExited&&nav_farm_birth_contact_current(double(birth.home->actor),double(birth.home->body),double(birth.hit))!=1))
   return nullptr;
 }else{
  if(!executionBindingCoherent(s,birth.animalBody,intent->second.slot))return nullptr;
  const auto& route=s.routeSlots[intent->second.slot];
  if(strike->route!=route.animalRouteBinding||(!hasExited&&farmBirthStationaryDeadline(s,route,birth.home->body)!=birth.getUpEnd))
   return nullptr;
 }
 SpatialBodyView body;
 if(!spatialReadBody(birth.animalBody,body)||body.kind!=1||body.flags!=1||body.r!=birth.animalRadius||
    body.x!=strike->header[11]||body.z!=strike->header[12])return nullptr;
 return strike.get();
}
#include "spatial-route-execution.h"
#include "spatial-gate-controller.h"
#include "spatial-gate-mechanism.h"
#include "spatial-gate-sweep.h"
static bool shelteredAttackPalisade(const IntentState& s,uint64_t target,uint64_t mechanism){
 const auto gate=s.gates.find(target);
 return gate!=s.gates.end()&&gate->second.mesh&&gate->second.mesh->id==2&&gate->second.status==0&&
   gate->second.mechanism==mechanism&&gate->second.target==0&&gateOpening(gate->second,s.effectiveTime)==0;
}
static int attackGateSegmentClear(uint64_t target,uint64_t mechanism,double x,double z,double nx,double nz,double radius){
  auto& s=state();const auto found=s.gates.find(target);
  if(found==s.gates.end()||!found->second.mesh||found->second.status!=0||
     found->second.mechanism!=mechanism||!gateStaticProofCurrent(s))return -2;
  for(const auto& [id,gate]:s.gates){
    if(id!=target&&gate.status!=2&&spatialStaticMutationBlocks(gate.unsupported,x,z,nx,nz,radius,0,true))return -2;
  }
  // This is an animal approach even when the leaf is open or a civil
  // route still owns a crossing. Check terrain with the animal profile.
  const int clearance=spatialPalisadeAnimalSegmentClear(x,z,nx,nz,radius);
  if(clearance!=1)return clearance;
  const auto& gate=found->second;
  SpatialBodyView body{};body.kind=1;body.flags=1;body.r=radius;
  int mask=0;
  return gateMechanismSegment(gate,body,x,z,nx,nz,mask,7);
}

#include "spatial-gate-static-sweep.h"
#include "spatial-gate-static-fences.h"
#include "spatial-gate-route-waits.h"
#include "spatial-static-mutation-state.h"
#include "spatial-residency-mutation-state.h"
#include "spatial-prop-mutation-state.h"
#include "spatial-terrain-mutation-state.h"
#include "spatial-gate-transactions.h"
#include "spatial-gate-addition.h"
#include "spatial-gate-crossings.h"

// An encounter depends on the crossings of this route, not on the number,
// material or pose of unrelated gates elsewhere in the settlement.
static bool encounterCrossingsReady(const IntentState& s,const RouteSlot& home,uint32_t slot){
 if(home.gateReservations.empty())return true;
 if(!gateRouteBindingsCoherent(s,home,slot)||!gateStaticProofCurrent(s))return false;
 for(const auto id:home.gateReservations){
  const auto& gate=s.gates.at(id);
  if(!gate.defined||gateOpening(gate,s.effectiveTime)!=1||gateMotionPending(gate,s.effectiveTime))return false;
 }
 return true;
}
static bool centerEncounterAfterGate(const IntentState& s,const RouteSlot& home,uint32_t slot,double at,double x,double z,double resultX,double resultZ){
 if(!encounterCrossingsReady(s,home,slot))return false;
 for(const auto id:home.gateReservations){
  const auto& gate=s.gates.at(id);
  // Keep the crossing occupied until the body and its knockback have cleared the opening.
  if(gate.crossings.at(home.actor).until>=at||
     spatialNativePolygonDistance(gate.closed.data(),int(gate.closed.size()/2),x,z,resultX,resultZ)<=home.radius)return false;
 }
 return true;
}

#include "spatial-idle-stroll-source.h"
static std::optional<IntentState::AnimalWaveWait> cropLossWait(const IntentState& s,const Change& change){
  const auto& cut=*change.cropLoss;
  const auto target=s.targets.find(change.id);
  const auto owner=s.activeIntents.find(cut.actor);
  SpatialBodyView body;
  if(!s.causalClock||cut.at!=s.effectiveTime||cut.event!=s.liveAnimalWaveEvent||
     !liveAnimalWaveBody(s,cut.actor,cut.body)||s.animalWaveWaits.count(cut.actor)||
     target==s.targets.end()||!target->second.active||(target->second.kind!=1&&target->second.kind!=2)||
     owner==s.activeIntents.end()||!spatialReadBody(cut.body,body)||body.kind!=1||body.flags!=1)return {};
  const auto& intent=owner->second;
  if(!intent.animal||intent.retreat||!intent.lease||intent.target!=change.id||
     intent.slot>=s.routeSlots.size())return {};
  const auto& route=s.routeSlots[intent.slot];
  if(!route.active||route.actor!=cut.actor||route.generation!=intent.generation||route.suspended)return {};
  double yaw,phase;
  if(intent.state==PlanningState::AwaitingResources&&route.pendingResources){
    const auto& request=intent.animalRouteRequest;
    if(!request||request->sequence!=cut.sequence||request->body!=cut.body||request->target!=change.id||
       request->attackCenter||request->shieldPolygon||request->x!=body.x||request->z!=body.z||request->radius!=body.r)return {};
    yaw=request->heading;phase=request->phase;
  }else if(intent.state==PlanningState::RouteActive&&!route.pendingResources){
    const auto& binding=route.animalRouteBinding;
    const auto& pose=route.executionPose;
    if(!binding||!binding->source||binding->source->body!=cut.body||binding->source->target!=change.id||
       binding->source->attackCenter||binding->source->shieldPolygon||intent.assignmentSequence!=cut.sequence||
       !route.hasExecution||!executionBindingCoherent(s,cut.body,intent.slot)||
       pose[0]!=body.x||pose[1]!=body.z||route.radius!=body.r)return {};
    yaw=pose[4];phase=pose[3];
  }else return {};
  return IntentState::AnimalWaveWait{cut.body,cut.event,cut.at,body.x,body.z,body.r,yaw,phase,cut.exitX,cut.exitZ};
}

// A revoked lease transfers the body to the stationary wait. An earlier
// strike may still be retained if the lease had not reached GO yet.
static bool retainAnimalWait(IntentState& s,uint64_t actor,const IntentState::AnimalWaveWait& wait){
  if(!s.animalWaveWaits.emplace(actor,wait).second)return false;
  s.finishedAnimalStrikes.erase(actor);
  return true;
}
void invalidateDependents(IntentState& s,const Change& change){
  if(change.kind==1){
    if(!change.op){
      const auto active=s.activeIntents.find(change.id);
      const uint64_t taskId=active==s.activeIntents.end()?0:active->second.task;
      releaseIntent(s,change.id,PlanningState::Cancelled);
      s.activeIntents.erase(change.id);
      s.planningCallsByActor.erase(change.id);
      const auto task=s.tasks.find(taskId);
      if(task!=s.tasks.end()&&task->second.assigned==change.id)task->second.assigned=0;
    }else{
      const auto current=s.workers.find(change.id);
      if(current!=s.workers.end()&&current->second.center!=change.center){
        const auto active=s.activeIntents.find(change.id);
        const uint64_t taskId=active==s.activeIntents.end()?0:active->second.task;
        releaseIntent(s,change.id,PlanningState::Cancelled);
        s.activeIntents.erase(change.id);
        const auto task=s.tasks.find(taskId);
        if(task!=s.tasks.end()&&task->second.assigned==change.id)task->second.assigned=0;
      }
    }
    return;
  }
  if(change.kind==4&&change.op&&change.assigned!=0){
    const auto target=s.targets.find(change.id);
    if(target==s.targets.end()||!target->second.damageKnown||
       target->second.status!=0)return;
    const auto owners=s.byTarget.find(change.id);
    if(owners==s.byTarget.end())return;
    std::vector<uint64_t> actors(owners->second.begin(),owners->second.end());
    std::sort(actors.begin(),actors.end());
    for(uint64_t actor:actors){
      const auto active=s.activeIntents.find(actor);
      if(active==s.activeIntents.end()||!active->second.animal)continue;
      if(active->second.state==PlanningState::ActionActive){
        // A committed clip completes at its original logical damage frame.
        active->second.tacticalPending=true;
        active->second.lease=false;
      }else{
        const auto cut=std::find_if(s.waveApproachCuts.begin(),s.waveApproachCuts.end(),
          [actor](const auto& row){return row.second.actor==actor;});
        if(cut!=s.waveApproachCuts.end()){
          const auto& hold=cut->second;
          const auto* swing=finishedAnimalStrikeFor(s,hold.hitter);
          const auto& route=s.routeSlots[hold.slot];
          const auto pose=hold.advancesBeforeCollapse?sampleRouteTiming(route,hold.to):hold.origin;
          const bool sourceCurrent=hold.request?
            active->second.animalRouteRequest==hold.request&&hold.request->sequence==hold.assignment&&route.pendingResources:
            active->second.assignmentSequence==hold.assignment&&route.animalRouteBinding==hold.route&&route.executionPose==pose;
          SpatialBodyView body;
          if(change.id==hold.center&&change.assigned==1&&s.effectiveTime==hold.to&&s.clockThrough==hold.from&&
             swing&&swing->attack==hold.attack&&swing->target==hold.center&&swing->at==hold.to&&
             active->second.slot==hold.slot&&active->second.generation==hold.generation&&
             sourceCurrent&&spatialReadBody(hold.body,body)&&body.x==pose[0]&&body.z==pose[1]&&
             retainAnimalWait(s,actor,IntentState::AnimalWaveWait{hold.body,hold.spawn,
               hold.advancesBeforeCollapse?hold.to:hold.from,pose[0],pose[1],body.r,pose[4],pose[3],hold.exitX,hold.exitZ,hold.to})){
            s.waveApproachCuts.erase(cut);
          }
        }
        releaseIntent(s,actor,PlanningState::Cancelled);
        s.activeIntents.erase(actor);
      }
    }
    return;
  }
  if(change.kind!=2&&change.kind!=3)return;
  const auto& index=change.kind==2?s.byTarget:s.byTask;
  const auto found=index.find(change.id);
  if(found==index.end())return;
  const auto oldTarget=change.kind==2?s.targets.find(change.id):s.targets.end();
  const auto oldTask=change.kind==3?s.tasks.find(change.id):s.tasks.end();
  const bool invalid=!change.op||change.kind==2&&!change.flag||
    change.kind==3&&(change.assigned==0||
      oldTask!=s.tasks.end()&&(oldTask->second.target!=change.target||
        oldTask->second.center!=change.center||
        oldTask->second.assigned!=change.assigned||
        oldTask->second.kind!=int(change.x)));
  const bool moved=change.kind==2&&change.op&&change.flag&&
    oldTarget!=s.targets.end()&&
    (oldTarget->second.x!=change.x||oldTarget->second.z!=change.z);
  if(!invalid&&!moved)return;
  std::vector<uint64_t> actors(found->second.begin(),found->second.end());
  std::sort(actors.begin(),actors.end());
  for(uint64_t actor:actors){
    const auto active=s.activeIntents.find(actor);
    if(active==s.activeIntents.end())continue;
    if(active->second.animal){
#ifdef WILD_DECLARATIVE_ATTACK
      const auto declaration=s.attackDeclarations.find(actor);
      if(declaration!=s.attackDeclarations.end()){
        clearAttackDeadline(s,actor);declaration->second.dirty=true;
        declaration->second.blockedApproach=false;
      }
#endif
      if(active->second.state==PlanningState::ActionActive){
        // A committed strike resolves against its original target ID at the
        // animation's damage frame. Its lease becomes stale, but the hit is
        // never moved, refunded, or applied early by this invalidation.
        active->second.tacticalPending=true;
        active->second.lease=false;
      }else{
        releaseIntent(s,actor,PlanningState::Cancelled);
        s.activeIntents.erase(actor);
      }
      continue;
    }
    if(moved&&!invalid){
      ActiveIntent& intent=active->second;
      releaseRoute(s,intent);intent.state=PlanningState::NeedsPlan;
      emitIntentChange(s,intent);s.invalidations++;
      continue;
    }
    const uint64_t task=active->second.task;
    releaseIntent(s,actor,PlanningState::NeedsPlan);
    s.activeIntents.erase(actor);
    const auto worker=s.workers.find(actor);
    if(worker!=s.workers.end())worker->second.eligible=true;
    const auto pending=s.tasks.find(task);
    if(pending!=s.tasks.end()&&pending->second.assigned==actor)
      pending->second.assigned=0;
  }
}
bool damaged(const Target& target){
  return target.damageKnown&&target.hp<target.maxHp&&
    (target.kind==3||target.kind==4);
}
DamageKey damageKey(const Target& target){
  return {(target.maxHp-target.hp)/target.maxHp,target.id};
}
void removeDamage(IntentState& s,const Target& target){
  if(!damaged(target))return;
  (target.kind==3?s.damagedWalls:s.damagedCenters).erase(damageKey(target));
}
void addDamage(IntentState& s,const Target& target){
  if(!damaged(target))return;
  (target.kind==3?s.damagedWalls:s.damagedCenters).insert(damageKey(target));
}
int64_t cropCell(int x,int z){
  return int64_t((uint64_t(uint32_t(x))<<32)^uint32_t(z));
}
int64_t cropBucket(double x,double z){
  return cropCell(int(std::floor(x/1.5)),int(std::floor(z/1.5)));
}
void removeCropCell(IntentState& s,const Target& target){
  if(!target.active||(target.kind!=1&&target.kind!=2))return;
  const int64_t key=cropBucket(target.x,target.z);
  const auto found=s.cropCells.find(key);if(found==s.cropCells.end())return;
  auto& ids=found->second;
  ids.erase(std::remove(ids.begin(),ids.end(),target.id),ids.end());
  if(ids.empty())s.cropCells.erase(found);
}
void addCropCell(IntentState& s,const Target& target){
  if(target.active&&(target.kind==1||target.kind==2))
    s.cropCells[cropBucket(target.x,target.z)].push_back(target.id);
}
bool cropOccupied(const IntentState& s,double x,double z){
  const int cx=int(std::floor(x/1.5)),cz=int(std::floor(z/1.5));
  for(int dz=-1;dz<=1;dz++)for(int dx=-1;dx<=1;dx++){
    const auto found=s.cropCells.find(cropCell(cx+dx,cz+dz));
    if(found==s.cropCells.end())continue;
    for(uint64_t id:found->second){
      const Target& crop=s.targets.at(id);
      if(std::hypot(crop.x-x,crop.z-z)<1.1)return true;
    }
  }
  for(const auto& entry:s.plantLeases)
    if(std::hypot(entry.second.x-x,entry.second.z-z)<1.1)return true;
  return false;
}
void rebuildCropGroups(IntentState& s){
  if(!s.cropGroupsDirty)return;
  s.cropGroups.clear();
  std::vector<const Target*> crops;
  for(const auto& entry:s.targets)if(entry.second.active&&
    (entry.second.kind==1||entry.second.kind==2))crops.push_back(&entry.second);
  std::sort(crops.begin(),crops.end(),[](const Target* a,const Target* b){return a->id<b->id;});
  constexpr double reach=1.7;
  std::unordered_map<int64_t,std::vector<size_t>> cells;
  cells.reserve(crops.size()*2);
  for(size_t i=0;i<crops.size();i++)cells[cropCell(int(std::floor(crops[i]->x/reach)),
    int(std::floor(crops[i]->z/reach)))].push_back(i);
  std::vector<uint8_t> seen(crops.size(),0);
  for(size_t seed=0;seed<crops.size();seed++){
    if(seen[seed])continue;
    CropGroup group{};group.id=crops[seed]->id;
    group.minX=group.maxX=crops[seed]->x;
    group.minZ=group.maxZ=crops[seed]->z;
    std::vector<size_t> queue{seed};seen[seed]=1;
    for(size_t head=0;head<queue.size();head++){
      const Target& crop=*crops[queue[head]];
      group.crops.push_back(crop.id);group.value+=crop.cropValue;
      group.x+=crop.x;group.z+=crop.z;
      group.minX=std::min(group.minX,crop.x);group.minZ=std::min(group.minZ,crop.z);
      group.maxX=std::max(group.maxX,crop.x);group.maxZ=std::max(group.maxZ,crop.z);
      const int cx=int(std::floor(crop.x/reach)),cz=int(std::floor(crop.z/reach));
      std::vector<size_t> near;
      for(int dz=-2;dz<=2;dz++)for(int dx=-2;dx<=2;dx++){
        const auto found=cells.find(cropCell(cx+dx,cz+dz));
        if(found!=cells.end())near.insert(near.end(),found->second.begin(),found->second.end());
      }
      std::sort(near.begin(),near.end());
      for(size_t next:near)if(!seen[next]&&
        crops[next]->cropSpecies==crop.cropSpecies&&
        std::hypot(crops[next]->x-crop.x,crops[next]->z-crop.z)<=reach){
        seen[next]=1;queue.push_back(next);
      }
    }
    group.x/=group.crops.size();group.z/=group.crops.size();
    std::sort(group.crops.begin(),group.crops.end());
    s.cropGroups.push_back(std::move(group));
  }
  std::sort(s.cropGroups.begin(),s.cropGroups.end(),[](const CropGroup& a,const CropGroup& b){
    return a.value!=b.value?a.value>b.value:a.id<b.id;
  });
  s.cropGroupsDirty=false;
}
int cropProtection(const Target& crop,float radius){
  bool open=false,unknown=false;
  const int xs[2]={int(std::floor(crop.x)),int(std::ceil(crop.x))};
  const int zs[2]={int(std::floor(crop.z)),int(std::ceil(crop.z))};
  bool found=false;
  for(int x:xs)for(int z:zs){
    if(!spatial_local_clear(float(crop.x),float(crop.z),float(x),float(z)))continue;
    const int region=lazy_weak_region(x,z);
    if(region==-1){unknown=true;continue;}
    if(region<0)continue;
    found=true;
    if(lazy_enclosure(x,z)!=1)open=true;
  }
  if(!found){
    // A crop beside a center may have no clear floor/ceil connector, while
    // the animal can still attack it from a nearby interaction site. Use
    // the same twelve local sites as attackSitesFor before calling the
    // whole group unknown. This work runs only for unresolved crops when
    // the selected profile's topology changes, never per animal or tick.
    constexpr int directions=12;
    for(int sample=0;sample<directions;sample++){
      const double angle=2*pi*sample/directions;
      const float px=float(crop.x+std::sin(angle)*(.6+radius));
      const float pz=float(crop.z+std::cos(angle)*(.6+radius));
      const int x=int(std::round(px)),z=int(std::round(pz));
      if(!spatial_local_clear(px,pz,float(x),float(z)))continue;
      const int region=lazy_weak_region(x,z);
      if(region==-1){unknown=true;continue;}
      if(region<0)continue;
      found=true;
      if(lazy_enclosure(x,z)!=1)open=true;
    }
  }
  if(!found)unknown=true;
  return open?0:unknown?-1:1;
}
// The crop-group index is already maintained for spatial advice. Attach one
// species-specific set of interaction regions to each group, rebuilding it
// only when that profile's topology or collision radius changes. Sites on
// different sides of a narrow barrier remain separate, even for one crop.
const AttackSiteCache& attackSitesFor(IntentState& s,CropGroup& group,float radius){
  const int profile=lazy_selected_context();
  const uint32_t topology=lazy_route_revision();
  AttackSiteCache& cache=group.attackSites[profile];
  if(cache.topology==topology&&cache.radius==radius)return cache;
  cache.topology=topology;cache.radius=radius;cache.byRegion.clear();
  constexpr int directions=12;
  for(uint64_t id:group.crops){
    const Target& crop=s.targets.at(id);
    std::set<std::tuple<int,int,int>> seen;
    for(int sample=0;sample<directions;sample++){
      const double angle=2*pi*sample/directions;
      const float px=float(crop.x+std::sin(angle)*(.6+radius));
      const float pz=float(crop.z+std::cos(angle)*(.6+radius));
      const int x=int(std::round(px)),z=int(std::round(pz));
      if(!spatial_local_clear(px,pz,float(x),float(z)))continue;
      const int region=lazy_weak_region(x,z);
      if(region<0||!seen.emplace(region,x,z).second)continue;
      cache.byRegion[region].push_back({id,region,x,z,px,pz});
    }
  }
  return cache;
}
bool attackSourceAnchor(double startX,double startZ,int& outX,int& outZ){
  double best=std::numeric_limits<double>::infinity();
  bool found=false;
  for(int x:{int(std::floor(startX)),int(std::ceil(startX))})
    for(int z:{int(std::floor(startZ)),int(std::ceil(startZ))}){
      const double distance=std::hypot(startX-x,startZ-z);
      if(distance>=best||
         !spatial_local_clear(float(startX),float(startZ),float(x),float(z))||
         lazy_weak_region(x,z)<0)continue;
      best=distance;outX=x;outZ=z;found=true;
    }
  return found;
}
// A single connectivity verdict represents the crop group's interaction
// regions. Missing sectors remain unknown; only all-proven-disconnected is
// a certified blocked group.
int attackGroupAccess(IntentState& s,CropGroup& group,float radius,int x,int z){
  const AttackSiteCache& sites=attackSitesFor(s,group,radius);
  if(sites.byRegion.empty())return -1;
  bool unknown=false;
  for(const auto& [region,candidates]:sites.byRegion){
    const AttackSite& first=candidates.front();
    const int connected=lazy_connected(x,z,first.x,first.z);
    if(connected>0)return 1;
    if(connected<0)unknown=true;
  }
  return unknown?-1:0;
}
struct Point {double x,z;};
struct ServicePoints {
  std::array<Point,16> values{};
  int count=0;
  void add(Point point){values[size_t(count++)]=point;}
};
bool waterHeight(const Target& target,Point point){
  const double ground=spatial_surface_anywhere(float(point.x),float(point.z));
  const double crop=spatial_surface_anywhere(float(target.x),float(target.z));
  const int biome=spatial_world_biome();
  const double worker=(biome==4||biome==5||biome==6||biome==7||biome==8)?
    std::max(ground,double(spatial_fluid_surface_level())):ground;
  return std::isfinite(worker)&&std::isfinite(crop)&&std::abs(worker-crop)<=.5;
}
ServicePoints servicePoints(const Worker& worker,const Target& target,int taskKind){
  ServicePoints points;
  if(taskKind==0){points.add({target.x,target.z});return points;}
  const double angle=std::atan2(worker.x-target.x,worker.z-target.z);
  if(taskKind==1){
    if(target.kind!=1&&target.kind!=2)return points;
    const double standOff=(target.kind==2?.65:.45)+.28+.1;
    for(const int offset:{0,1,-1,2,-2,3,-3,4}){
      const double yaw=angle+offset*pi/4;
      const Point point={target.x+std::sin(yaw)*standOff,
        target.z+std::cos(yaw)*standOff};
      if(waterHeight(target,point))points.add(point);
    }
  }else if(taskKind==2&&target.kind==4){
    for(int i=0;i<16;i++){
      const double offset=i==0?0:std::ceil(double(i)/2)*(i%2?1:-1)*pi/8;
      const double radius=target.shape+.28+.1;
      points.add({target.x+std::sin(angle+offset)*radius,
        target.z+std::cos(angle+offset)*radius});
    }
  }else if(taskKind==2&&target.kind==3){
    const double width=1.09*target.shape+.28+.1,
      depth=.22*target.wallDepthScale+.28+.1;
    const double c=std::cos(target.yaw),s=std::sin(target.yaw);
    for(const Point local:std::array<Point,4>{{{0,depth},{0,-depth},{width,0},{-width,0}}})
      points.add({target.x+local.x*c+local.z*s,
        target.z-local.x*s+local.z*c});
    std::stable_sort(points.values.begin(),points.values.begin()+points.count,[&](Point a,Point b){
      return std::hypot(a.x-worker.x,a.z-worker.z)<
        std::hypot(b.x-worker.x,b.z-worker.z);
    });
  }
  return points;
}
struct ServiceRoute {
  std::vector<float> points;
  Point approach{};
  bool unknown=false;
  int unknownReason=0;
  int queries=0;
};
// The first reachable side of a crop can require a long detour around a
// building or wall while another side is directly accessible. Probe the
// remaining service points only for a clearly circuitous route. This keeps
// the usual one-query path and avoids making workers walk around an entire
// enclosure to water a crop beside them.
ServiceRoute findServiceRoute(const Worker& worker,const Target& target,int kind,
                              const std::vector<wild::spatial::WorkerGate>& gates={},double radius=0){
  ServiceRoute best;
  const ServicePoints points=servicePoints(worker,target,kind);
  double bestLength=std::numeric_limits<double>::infinity();
  for(int i=0;i<points.count;i++){
    const Point point=points.values[size_t(i)];
    // Keep service poses clear of swinging leaves. A pickup is a fixed
    // world position, so it still requires a route to the actual object.
    if(kind!=0&&std::any_of(gates.begin(),gates.end(),[&](const auto& g){
        return g.sweeps(point.x,point.z,radius);
    }))continue;
    best.queries++;
    const int count=spatial_world_route_cached(float(worker.x),float(worker.z),
      float(point.x),float(point.z));
    if(count<0){
      best.unknown=true;best.unknownReason=spatial_world_route_reason();
      // An unresolved route to one side of a crop does not prove the other
      // bounded interaction sites are unresolved too.
      continue;
    }
    if(!count)continue;
    const float* path=spatial_world_route_ptr();
    double length=0,fromX=worker.x,fromZ=worker.z;
    for(int step=0;step<count;step++){
      const double x=path[step*2],z=path[step*2+1];
      length+=std::hypot(x-fromX,z-fromZ);fromX=x;fromZ=z;
    }
    if(length<bestLength){
      bestLength=length;best.approach=point;
      best.points.assign(path,path+count*2);
    }
    const double direct=std::hypot(worker.x-point.x,worker.z-point.z);
    if(kind!=1||bestLength<=direct*1.5+2)break;
  }
  return best;
}

// The execution reader and explicit Task stop use the same native owner proof.
static const RouteSlot* executedTaskRoute(const IntentState& s,uint64_t actor){
 const auto found=s.activeIntents.find(actor);if(found==s.activeIntents.end())return nullptr;
 const auto& intent=found->second;
 if(intent.animal||intent.home||intent.retreat||!intent.task||!intent.requiresResources||intent.state!=PlanningState::RouteActive||intent.slot>=s.routeSlots.size())return nullptr;
 const auto& route=s.routeSlots[intent.slot];SpatialBodyView body;
 if(!s.executionEnabled||!route.hasExecution||!executionBindingCoherent(s,route.reservationBody,intent.slot)||!spatialReadBody(route.reservationBody,body)||body.x!=route.executionPose[0]||body.z!=route.executionPose[1])return nullptr;
 return &route;
}

}

bool spatialIntentStaticProtectionActive(){return state().bodyDomainActive||state().gateStaticProofs;}
int spatialIntentBeginWorldPreview(){
  auto& s=state();if(s.worldMutationPreview||s.barrierProposal.pending)return -4;
  if(!s.session||!s.causalClock||s.clockThrough!=s.effectiveTime||s.clockIntentSequence!=s.intentSequence||
     !gateStaticProofCurrent(s)||s.executionEnabled&&s.executionWorldStamp!=executionWorldStamp())return -2;
  if(s.nextBarrierProposal>=uint64_t(maxId)||spatialBodiesMutationRevision()==std::numeric_limits<uint64_t>::max())return -5;
  s.worldPreviewRetainsRoutes=true;s.worldPreviewStoppedRoutes.clear();s.worldMutationPreview=true;return 1;
}
void spatialIntentEndWorldPreview(){state().worldMutationPreview=false;}
bool projectWorldRouteStops(const IntentState&,const std::set<uint64_t>&,std::vector<double>&,std::vector<double>&);
int spatialIntentStopWorkerRoute(const SpatialWorldProposalInput& input){
 const bool carryFlight=input.kind==25&&input.mode==spatialCarryFlightStopMode;
 if((input.kind!=12&&input.kind!=24&&input.kind!=25)||(!carryFlight&&input.mode)||
    !input.floats.empty()||input.integers.size()!=(carryFlight?12:8))return -1;
 const auto& ids=input.integers;
 for(int i:{1,3,7})if(ids[i]<0||ids[i]>0x1fffff)return -1;
 const auto id=[&](int offset){return uint64_t(uint32_t(ids[offset]))|(uint64_t(uint32_t(ids[offset+1]))<<32);};
 auto& s=state();const uint64_t session=id(0),actor=id(2),assignment=id(6);const uint32_t slot=uint32_t(ids[4]),generation=uint32_t(ids[5]);
 if(!session||!actor||!assignment||!generation)return -1;
 uint64_t crate=0,event=0;
 if(carryFlight){
   for(int i:{9,11})if(ids[i]<0||ids[i]>0x1fffff)return -1;
   crate=id(8);event=id(10);
   if(!crate||!event)return -1;
 }
 if(session!=s.session)return 0;
 const auto found=s.activeIntents.find(actor);
 if(found==s.activeIntents.end())return 0;
 auto& intent=found->second;
 if(intent.assignmentSequence!=assignment||intent.slot!=slot||intent.generation!=generation||!routeCanSuspend(s,intent))return 0;
 const bool current=carryFlight?intent.carriedTarget==crate&&nativeDeliveryBodyCurrent(s,intent):
   input.kind==24?nativeFarmArrivalBodyCurrent(s,intent):input.kind==12?bool(currentIdleStroll(double(actor))):bool(executedTaskRoute(s,actor));
 if(!current)return 0;
 // The existing world preflight expands the same held-disc/gate stop closure.
 // Neither preview nor resource capture mutates this actor or its trajectory.
 if(s.worldMutationPreview){s.worldPreviewStoppedRoutes.insert(actor);s.worldPreviewRetainsRoutes=false;return 1;}
 std::set<uint64_t> stoppedTasks;
 if(!carryFlight){
   // Read the executed sources before the first suspension freezes a shared
   // motor and makes dependent routes ineligible for execution reads.
   std::vector<double> routes,gates;
   if(!projectWorldRouteStops(s,{actor},routes,gates))return 0;
   for(size_t i=0;i<routes.size();i+=26){
     const uint64_t peer=uint64_t(routes[i]);
     if(peer!=actor&&routes[i+5]==double(PlanningState::WaitingBlocked)&&executedTaskRoute(s,peer))stoppedTasks.insert(peer);
   }
 }
 if(!suspendRoute(s,intent))return 0;
 auto& route=s.routeSlots[intent.slot];
 route.stoppedTaskForHome=input.kind==25;
 route.stoppedDeliveryCrate=crate;route.stoppedDeliveryRaid=event;
 emitIntentChange(s,intent,&stoppedTasks);s.entityRevision++;return 1;
}
// Transient consequence rows on the existing proposal, never another world or
// route store. Expand the same held-disc/gate closure using shared predicates.
// Rows describe actors by old assignment identity; they do not predict control
// sequence numbers, publish handles or grant execution/presentation time.
bool projectWorldRouteStops(const IntentState& s,const std::set<uint64_t>& seeds,
    std::vector<double>& rows,std::vector<double>& gates){
  std::set<uint64_t> pending=seeds,stopped=seeds,processed,frozen;
  while(!pending.empty()){
    const uint64_t actor=*pending.begin();pending.erase(actor);
    if(!processed.insert(actor).second)continue;
    const auto found=s.activeIntents.find(actor);
    if(found==s.activeIntents.end()||found->second.state!=PlanningState::RouteActive)return false;
    const auto& intent=found->second;if(intent.slot>=s.routeSlots.size())return false;
    const auto& route=s.routeSlots[intent.slot];SpatialBodyView body;
    if(!route.active||!route.reserved||route.generation!=intent.generation||
       !spatialReadBody(route.reservationBody,body))return false;
    auto pose=route.hasExecution?route.executionPose:sampleRouteTiming(route,s.effectiveTime);
    if(body.x!=pose[0]||body.z!=pose[1])return false;
    const bool suspend=routeCanSuspend(s,intent);uint32_t next=suspend?route.generation+1:0;if(suspend&&!next)next=1;
    rows.insert(rows.end(),{double(actor),double(intent.assignmentSequence),double(intent.slot),double(route.generation),
      double(route.reservationBody),double(int(suspend?PlanningState::WaitingBlocked:PlanningState::NeedsPlan)),s.effectiveTime,double(next)});
    // Attest when the body is frozen. Interpolating the route can reconstruct
    // the same pose with a time that differs from the authority boundary.
    pose[7]=s.effectiveTime;
    pose[15]=pose[16]=0;rows.insert(rows.end(),pose.begin(),pose.end());
    for(uint64_t id:route.gateReservations){const auto gate=s.gates.find(id);
      if(gate==s.gates.end()||frozen.count(id)||!gateCrossingReleaseStopsOthers(gate->second,route,s.effectiveTime))continue;
      frozen.insert(id);gates.insert(gates.end(),{double(id),double(gate->second.mechanism),gateOpening(gate->second,s.effectiveTime)});
      for(const auto& [other,crossing]:gate->second.crossings)if(stopped.insert(other).second)pending.insert(other);
    }
    if(s.executionEnabled&&(suspend||!s.resettingBodies&&!s.removingBodies.count(route.reservationBody)))
      visitStoppedReservationConflicts(s,route.reservationBody,[&](uint64_t other){return stopped.count(other)>0;},
        [&](uint64_t other,double){if(stopped.insert(other).second)pending.insert(other);});
  }
  return true;
}
int stageWorldMutationBoundary(const SpatialStaticMutation* shapes,int count,const std::set<uint64_t>& semanticStops={},bool checkBodies=false){
  auto& s=state();if(s.barrierProposal.pending)return -4;
  if(!s.session||!s.causalClock||s.clockThrough!=s.effectiveTime||s.clockIntentSequence!=s.intentSequence||
     !gateStaticProofCurrent(s)||s.executionEnabled&&s.executionWorldStamp!=executionWorldStamp())return -2;
  if(s.nextBarrierProposal>=uint64_t(maxId)||spatialBodiesMutationRevision()==std::numeric_limits<uint64_t>::max())return -5;
  // This is read-only preflight. No route, slot, world index, ID, or clock is
  // released or published while the graphics receipt is outstanding.
  if(count>=0&&!staticMutationPreflight(s,shapes,count,checkBodies))return 0;
  std::set<uint64_t> affected;uint64_t candidates=0,segments=0;
  if(count>=0&&s.executionEnabled&&!mutationAffectedRoutes(s,shapes,count,0,candidates,segments,affected))return -2;
  affected.insert(semanticStops.begin(),semanticStops.end());
  std::vector<double> routes,gates;if(!projectWorldRouteStops(s,count<0?s.worldPreviewStoppedRoutes:affected,routes,gates))return -2;
  auto& p=s.barrierProposal;p.routeEffects=std::move(routes);p.gateEffects=std::move(gates);p.pending=true;p.session=s.session;p.ticket=++s.nextBarrierProposal;p.at=s.effectiveTime;
  p.bodies=spatialBodiesMutationRevision();p.entities=s.entityRevision;p.facts=s.sequence;p.intents=s.intentSequence;
  p.reservations=s.residencyPinRevision;p.clock=s.clockSequence;p.gates=s.gateRevision;p.world=executionWorldStamp();
  p.retainsRoutes=count<0?s.worldPreviewRetainsRoutes:affected.empty();
  return 1;
}
int spatialIntentStageBarrier(const SpatialBarrierProposalInput& input,const SpatialStaticMutation& shape){
  const int result=stageWorldMutationBoundary(&shape,1);if(result!=1)return result;
  auto& p=state().barrierProposal;p.kind=1;p.input=input;return 1;
}
void clearWorldMutationProposal(PendingBarrierProposal&);
int spatialIntentStageWorld(const SpatialWorldProposalInput& input,const SpatialStaticMutation* shapes,int count,bool requireRetained,bool checkBodies){
  if(input.kind<2)return -1;
  const int result=stageWorldMutationBoundary(shapes,count,{},checkBodies);if(result!=1)return result;
  auto& p=state().barrierProposal;
  if(requireRetained&&(!p.retainsRoutes||!p.routeEffects.empty()||!p.gateEffects.empty())){clearWorldMutationProposal(p);return 0;}
  // A shift change can wait for a safe stopping point. A peer delivering
  // a crate cannot lose its corridor without the paired crate transfer.
  if(input.kind==12||input.kind==24||input.kind==25){
    const auto& s=state();
    for(size_t row=0;row<p.routeEffects.size();row+=26){
      const auto peer=uint64_t(p.routeEffects[row]);
      if(!s.worldPreviewStoppedRoutes.count(peer)&&s.activeIntents.at(peer).delivery){
        clearWorldMutationProposal(p);return 0;
      }
    }
  }
  p.kind=input.kind;p.worldInput=input;
  if(requireRetained&&input.kind==2)p.barrierAddition=PendingBarrierProposal::BarrierAdditionDraft{p.ticket,p.at,{}};
  if(input.kind==12||input.kind==24||input.kind==25)p.workerRouteStop=PendingBarrierProposal::WorkerRouteStopDraft{p.ticket,p.at,p.routeEffects,p.gateEffects,{}};
  return 1;
}
void clearWorldMutationProposal(PendingBarrierProposal& p){
  p.workdayShield.reset();
  p.solidWallCollapse.reset();
  p.gateRuin.reset();
  p.pending=false;p.kind=0;p.centerCollapse.reset();p.animalStrike.reset();p.animalRoute.reset();p.farmArrivalRoute.reset();p.resume.reset();p.start.reset();p.home.reset();p.action.reset();p.consequence.reset();p.settlement.reset();p.homeArrival.reset();p.initialIdleBody.reset();p.idleCycle.reset();p.idleStroll.reset();p.workerRouteStop.reset();p.barrierAddition.reset();p.worldInput=SpatialWorldProposalInput{};p.routeEffects.clear();p.gateEffects.clear();
}
int takeWorldMutationBoundary(double session,double ticket,double sequence,double time,double clockSequence,int kind){
  auto& s=state();const auto& p=s.barrierProposal;
  if(!integer(session)||!integer(ticket)||!p.pending||session!=double(p.session)||ticket!=double(p.ticket)||
     (kind==1?p.kind!=1:(kind>=13&&kind<=27)?p.kind!=kind:p.kind<2||(p.kind>12&&p.kind!=24&&p.kind!=25&&p.kind!=spatialVillageFoundationKind)))return -1;
  const bool current=p.session==s.session&&p.at==s.effectiveTime&&p.bodies==spatialBodiesMutationRevision()&&
    p.bodies!=std::numeric_limits<uint64_t>::max()&&p.entities==s.entityRevision&&p.facts==s.sequence&&
    p.intents==s.intentSequence&&p.reservations==s.residencyPinRevision&&p.clock==s.clockSequence&&
    p.gates==s.gateRevision&&p.world==executionWorldStamp()&&gateStaticProofCurrent(s)&&
    s.causalClock&&s.clockThrough==s.effectiveTime&&s.clockIntentSequence==s.intentSequence;
  if(!current){clearWorldMutationProposal(s.barrierProposal);return -2;}
  if(!integer(sequence,true)||sequence!=double(p.intents)||!std::isfinite(time)||time!=p.at||
     !integer(clockSequence)||clockSequence!=double(p.clock)){clearWorldMutationProposal(s.barrierProposal);return -3;}
  return 1;
}
int spatialIntentTakeBarrier(double session,double ticket,double sequence,double time,double clockSequence,SpatialBarrierProposalInput& out){
  const int result=takeWorldMutationBoundary(session,ticket,sequence,time,clockSequence,1);if(result!=1)return result;
  auto& p=state().barrierProposal;out=p.input;clearWorldMutationProposal(p);return 1;
}
// Revalidate a prepared solid addition on the existing pending world owner.
// Immutable geometry and route owners survive elapsed execution; a changed
// native fact, intent, gate or world cannot borrow this preparation.
int spatialIntentRevalidateBarrierAddition(double session,double ticket,const SpatialStaticMutation* shapes,int count,std::array<double,8>& translation){
  auto& s=state();auto& p=s.barrierProposal;
  if(!integer(session)||!integer(ticket)||!p.pending||p.kind!=2||!p.barrierAddition||p.barrierAddition->removal||session!=double(p.session)||ticket!=double(p.ticket))return -1;
  if(p.session!=s.session||p.facts!=s.sequence||p.intents!=s.intentSequence||p.gates!=s.gateRevision||p.world!=executionWorldStamp()){
    clearWorldMutationProposal(p);return -2;
  }
  auto origin=*p.barrierAddition;const auto input=std::move(p.worldInput);clearWorldMutationProposal(p);
  for(auto& [id,gate]:origin.gate){gate.at=s.effectiveTime;const int proof=proveGateMechanismCandidate(s,gate);if(proof!=1)return proof;}
  const int result=spatialIntentStageWorld(input,shapes,count,true);if(result!=1)return result;
  origin.translation={1,double(origin.preparedTicket),double(p.ticket),origin.preparedAt,p.at,1,double(count),0};
  translation=origin.translation;p.barrierAddition=origin;return 1;
}
int spatialIntentTakeBarrierAddition(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket,SpatialWorldProposalInput& out,std::array<double,5>& receipt,bool allowGate){
  const auto& p=state().barrierProposal;
  if(!integer(preparedTicket)||!p.pending||p.kind!=2||!p.barrierAddition||!p.retainsRoutes||!p.routeEffects.empty()||!p.gateEffects.empty())return -1;
  const auto& origin=*p.barrierAddition;if(!origin.gate.empty()&&!allowGate)return -1;
  if(preparedTicket!=double(p.ticket)&&(preparedTicket!=double(origin.preparedTicket)||origin.translation[0]!=1||origin.translation[5]!=1))return -9;
  const std::array<double,5> proof{1,preparedTicket,preparedTicket==double(p.ticket)?p.at:origin.preparedAt,double(p.ticket),p.at};
  const int result=spatialIntentTakeWorld(session,ticket,sequence,time,clockSequence,out,allowGate||p.worldInput.requiresBoundBarrier);if(result==1)receipt=proof;return result;
}
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_barrier_addition_proposal_translation_ptr(double session,double ticket){
  const auto& p=state().barrierProposal;return p.pending&&p.kind==2&&p.barrierAddition&&session==double(p.session)&&ticket==double(p.ticket)&&p.barrierAddition->translation[0]==1?p.barrierAddition->translation.data():nullptr;
}
// Shared by explicit source families12/24/25. Refresh only the final stop frontier; immutable route/gate owners must still
// match the original preparation. Keep one bounded origin, never a chain.
// A prepared Farm motor can finish naturally while READY is retained. It no
// longer needs a mutation, but its already-prepared scalar still needs a final
// native projection. The caller has rechecked the original world/gate/intent
// revisions and exact stopped route owners. Never add a new motor or borrow a
// different mechanism; only preserve a completed original, still-owned curve.
static bool retainCompletedFarmStopMotorProjection(const IntentState& s,const std::vector<double>& prepared,const std::vector<double>& routes,std::vector<double>& gates){
 std::map<uint64_t,std::array<double,3>> pending;
 for(size_t i=0;i<gates.size();i+=3)if(!pending.emplace(uint64_t(gates[i]),std::array<double,3>{gates[i],gates[i+1],gates[i+2]}).second)return false;
 std::vector<double> projected;projected.reserve(prepared.size());
 for(size_t i=0;i<prepared.size();i+=3){const auto id=uint64_t(prepared[i]),mechanism=uint64_t(prepared[i+1]);const auto changed=pending.find(id);
  if(changed!=pending.end()){if(changed->second[1]!=double(mechanism))return false;projected.insert(projected.end(),changed->second.begin(),changed->second.end());pending.erase(changed);continue;}
  const auto found=s.gates.find(id);if(found==s.gates.end())return false;const auto& gate=found->second;
  if(!gate.mesh||gate.status!=0||gate.mechanism!=mechanism||gateMotionPending(gate,s.effectiveTime)||gateMotionEnd(gate)>s.effectiveTime||gateOpening(gate,s.effectiveTime)!=gate.target)return false;
  bool owned=false;
  for(size_t j=0;j<routes.size();j+=26){const auto lease=gate.crossings.find(uint64_t(routes[j]));const auto slot=size_t(routes[j+2]);
   if(lease==gate.crossings.end()||slot>=s.routeSlots.size())continue;const auto& route=s.routeSlots[slot];
   if(lease->second.slot==slot&&lease->second.generation==uint32_t(routes[j+3])&&lease->second.body==uint64_t(routes[j+4])&&std::find(route.gateReservations.begin(),route.gateReservations.end(),id)!=route.gateReservations.end()){owned=true;break;}
  }
  if(!owned)return false;
  projected.insert(projected.end(),{double(id),double(mechanism),gate.target});
 }
 if(!pending.empty())return false;
 gates=std::move(projected);return true;
}
int spatialIntentRevalidateWorkerRouteStop(double session,double ticket,std::array<double,8>& translation){
  auto& s=state();auto& p=s.barrierProposal;
  if(!integer(session)||!integer(ticket)||!p.pending||(p.kind!=12&&p.kind!=24&&p.kind!=25)||!p.workerRouteStop||session!=double(p.session)||ticket!=double(p.ticket))return -1;
  if(p.session!=s.session||p.facts!=s.sequence||p.intents!=s.intentSequence||p.gates!=s.gateRevision||p.world!=executionWorldStamp()||
     (p.kind==25&&p.worldInput.mode==spatialCarryFlightStopMode&&p.at!=s.effectiveTime)){
    clearWorldMutationProposal(p);return -2;
  }
  // Entity/body revisions advance on execution ticks. Reprove the current
  // bodies and original source instead of treating movement as stale assets.
  auto origin=std::move(*p.workerRouteStop);const auto input=std::move(p.worldInput);clearWorldMutationProposal(p);
  int result=spatialIntentBeginWorldPreview();if(result!=1)return result;
  result=spatialIntentStopWorkerRoute(input);spatialIntentEndWorldPreview();if(result!=1)return result;
  result=spatialIntentStageWorld(input,nullptr,-1);if(result!=1)return result;
  const auto& routes=p.routeEffects;auto& gates=p.gateEffects;
  bool same=routes.size()==origin.preparedRoutes.size();
  for(size_t i=0;same&&i<routes.size();i+=26)for(size_t j=0;j<8;j++)if(j!=6&&routes[i+j]!=origin.preparedRoutes[i+j]){same=false;break;}
  if(same&&input.kind==24)same=retainCompletedFarmStopMotorProjection(s,origin.preparedGates,routes,gates);
  else same=same&&gates.size()==origin.preparedGates.size();
  for(size_t i=0;same&&i<gates.size();i+=3)if(gates[i]!=origin.preparedGates[i]||gates[i+1]!=origin.preparedGates[i+1])same=false;
  origin.translation={1,double(origin.preparedTicket),double(p.ticket),origin.preparedAt,p.at,same?1.:0.,double(routes.size()/26),double(gates.size()/3)};
  translation=origin.translation;p.workerRouteStop=std::move(origin);return 1;
}
int spatialIntentTakeWorkerRouteStop(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket,SpatialWorldProposalInput& out,std::array<double,5>& receipt){
  const auto& p=state().barrierProposal;
  if(!integer(preparedTicket)||!p.pending||(p.kind!=12&&p.kind!=24&&p.kind!=25)||!p.workerRouteStop)return -1;
  const auto& origin=*p.workerRouteStop;
  if(preparedTicket!=double(p.ticket)&&(preparedTicket!=double(origin.preparedTicket)||origin.translation[0]!=1||origin.translation[5]!=1))return -9;
  const std::array<double,5> proof{1,preparedTicket,preparedTicket==double(p.ticket)?p.at:origin.preparedAt,double(p.ticket),p.at};
  if(p.kind==25&&p.worldInput.mode==spatialCarryFlightStopMode){
    const int result=takeWorldMutationBoundary(session,ticket,sequence,time,clockSequence,25);
    if(result!=1)return result;
    auto& proposal=state().barrierProposal;
    out=std::move(proposal.worldInput);clearWorldMutationProposal(proposal);receipt=proof;return 1;
  }
  const int result=spatialIntentTakeWorld(session,ticket,sequence,time,clockSequence,out);if(result==1)receipt=proof;return result;
}
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_idle_stroll_stop_proposal_translation_ptr(double session,double ticket){
  const auto& p=state().barrierProposal;return p.pending&&p.kind==12&&p.workerRouteStop&&session==double(p.session)&&ticket==double(p.ticket)&&p.workerRouteStop->translation[0]==1?p.workerRouteStop->translation.data():nullptr;
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_farm_arrival_stop_proposal_version(){return 1;}
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_farm_arrival_stop_proposal_translation_ptr(double session,double ticket){
  const auto& p=state().barrierProposal;return p.pending&&p.kind==24&&p.workerRouteStop&&session==double(p.session)&&ticket==double(p.ticket)&&p.workerRouteStop->translation[0]==1?p.workerRouteStop->translation.data():nullptr;
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_task_route_stop_proposal_version(){return 1;}
static const SpatialWorldProposalInput* workerRouteStopSource(double session,double ticket,double actor,double slot,double generation,double assignment,int mode){
  const auto& p=state().barrierProposal;
  if(!p.pending||p.kind!=25||!p.workerRouteStop||session!=double(p.session)||ticket!=double(p.ticket)||
     p.worldInput.mode!=mode)return nullptr;
  const auto& ids=p.worldInput.integers;
  if(ids.size()!=(mode==spatialCarryFlightStopMode?12:8))return nullptr;
  const auto id=[&](int offset){return uint64_t(uint32_t(ids[offset]))|(uint64_t(uint32_t(ids[offset+1]))<<32);};
  return session==double(id(0))&&actor==double(id(2))&&slot==double(uint32_t(ids[4]))&&
         generation==double(uint32_t(ids[5]))&&assignment==double(id(6))?&p.worldInput:nullptr;
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_task_route_stop_proposal_source_matches(double session,double ticket,double actor,double slot,double generation,double assignment){
  return workerRouteStopSource(session,ticket,actor,slot,generation,assignment,0)!=nullptr;
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_carry_flight_stop_proposal_source_matches(double session,double ticket,double actor,double slot,double generation,double assignment,double crate,double event){
  const auto* input=workerRouteStopSource(session,ticket,actor,slot,generation,assignment,spatialCarryFlightStopMode);
  if(!input)return 0;
  const auto& ids=input->integers;
  const auto id=[&](int offset){return uint64_t(uint32_t(ids[offset]))|(uint64_t(uint32_t(ids[offset+1]))<<32);};
  return crate==double(id(8))&&event==double(id(10));
}
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_task_route_stop_proposal_translation_ptr(double session,double ticket){
  const auto& p=state().barrierProposal;return p.pending&&p.kind==25&&p.workerRouteStop&&session==double(p.session)&&ticket==double(p.ticket)&&p.workerRouteStop->translation[0]==1?p.workerRouteStop->translation.data():nullptr;
}

int spatialIntentTakeWorld(double session,double ticket,double sequence,double time,double clockSequence,SpatialWorldProposalInput& out,bool allowGate){
  if(state().barrierProposal.centerCollapse||state().barrierProposal.gateRuin||state().barrierProposal.solidWallCollapse||state().barrierProposal.workdayShield)return -1;
  const auto& input=state().barrierProposal.worldInput;
  if(input.kind==25&&input.mode==spatialCarryFlightStopMode)return -1;
  const auto& draft=state().barrierProposal.barrierAddition;
  if(!allowGate&&(input.requiresBoundBarrier||draft&&!draft->gate.empty()))return -1;
  const int result=takeWorldMutationBoundary(session,ticket,sequence,time,clockSequence,2);if(result!=1)return result;
  auto& p=state().barrierProposal;out=std::move(p.worldInput);clearWorldMutationProposal(p);return 1;
}
// Global C++ bridge: resource preview and canonical barriers remain in spatial-savanna.
static int prepareGateAdditionCandidate(IntentState& s,const std::array<double,7>& value,NativeGate& gate,std::set<uint64_t>* inspectedRoutes=nullptr){
 const double id=value[0],modelId=value[1],x=value[2],z=value[3],yaw=value[4],sx=value[5],sz=value[6];
 if(!s.session||!integer(id)||!integer(modelId)||modelId>3||!coordinate(x)||!coordinate(z)||!std::isfinite(yaw)||!std::isfinite(sx)||!std::isfinite(sz)||sx<=0||sz<=0||sx>100||sz>100||s.gates.count(uint64_t(id))||s.nextGateMechanism>=uint64_t(maxId))return -1;
 if(!gateStaticProofCurrent(s))return -2;
 const auto* model=nativeGateMeshModel(int(modelId));if(!model)return -1;
 gate.id=uint64_t(id);gate.x=x;gate.z=z;gate.yaw=yaw;gate.sx=sx;gate.sz=sz;gate.hx=model->hx;gate.hz=model->hz;gate.at=s.effectiveTime;gate.local.assign(model->policy,model->policy+model->policyCount*2);prepareGateGeometry(gate);
 const auto facts=gateFacts(s,gate);if(!facts.complete)return -2;
 gate.from=gate.target=facts.occupied?1:0;gate.defined=true;gate.occupied=facts.occupied;gate.requested=facts.requested;
 if(!gateStaticRegistrationClear(s,gate)||!prepareGateMechanismGeometry(gate,model))return 0;
 const int proof=proveGateMechanismCandidate(s,gate,inspectedRoutes);if(proof!=1)return proof;
 return 1;
}
// Read-only impact query on the same original mechanism and native route index.
// Reuse the gate service scratch output; no proposal, handle, ID or clock is issued.
extern "C" EMSCRIPTEN_KEEPALIVE int nav_gate_addition_stop_query_version(){return 1;}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_gate_addition_inspect_stops(double id,int model,double x,double z,double yaw,double sx,double sz){
 auto& s=state();s.gateResult.clear();if(s.barrierProposal.pending)return -4;
 if(!s.session||!s.causalClock||s.clockThrough!=s.effectiveTime||s.clockIntentSequence!=s.intentSequence||
    !gateStaticProofCurrent(s)||s.executionEnabled&&s.executionWorldStamp!=executionWorldStamp())return -2;
 NativeGate gate;std::set<uint64_t> affected;
 const int proof=prepareGateAdditionCandidate(s,{id,double(model),x,z,yaw,sx,sz},gate,&affected);
 if(proof!=1)return proof==0?-5:proof;
 // Include the existing held-disc/gate closure before any actor is stopped.
 std::vector<double> rows,gates;if(!projectWorldRouteStops(s,affected,rows,gates))return -2;
 s.gateResult.clear();for(size_t i=0;i<rows.size();i+=26)s.gateResult.push_back(rows[i]);
 return int(s.gateResult.size());
}
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_gate_addition_stop_actors_ptr(){return state().gateResult.data();}

// Cold restore uses the same authored projection as the prepared purchase.
// This query only writes scratch rows and needs no installed gate or intent.
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_gate_addition_proxy_geometry(int modelId,double x,double z,double yaw,double sx,double sz){
 const auto* model=nativeGateMeshModel(modelId);
 if(!model||!coordinate(x)||!coordinate(z)||!std::isfinite(yaw)||!std::isfinite(sx)||!std::isfinite(sz)||
    sx<=0||sz<=0||sx>100||sz>100)return nullptr;
 NativeGate gate;gate.x=x;gate.z=z;gate.yaw=yaw;gate.sx=sx;gate.sz=sz;gate.mesh=model;
 const auto proxies=gateAdditionProxies(gate);if(proxies.size()!=18)return nullptr;
 auto& rows=state().gateResult;rows.assign(proxies.begin(),proxies.end());return rows.data();
}

// A completely opened gate also needs a resident worker connection. The
// mechanism can clear its neighbours and still leave too little room to cross.
static bool gateEnclosureConnection(const NativeGate& gate,const std::vector<SpatialStaticMutation>& solids){
 if(gate.workerParts[0].empty()||gate.workerParts[1].empty())return false;
 const double c=std::cos(gate.yaw),s=std::sin(gate.yaw),radius=.28;
 double left=-std::numeric_limits<double>::infinity(),right=-left,low=right,high=left;
 std::array<std::vector<double>,4> parts;
 for(int i=0;i<4;i++){
  parts[i]=gatePartWorld(gate,i==3?gate.physicalLeaf:gate.workerParts[i],i==3,gate.at,1);
  for(size_t k=0;k<parts[i].size();k+=2){
   const double x=parts[i][k]-gate.x,z=parts[i][k+1]-gate.z,lateral=x*c-z*s,spread=x*s+z*c;
   if(i==0||i==3)left=std::max(left,lateral);else if(i==1)right=std::min(right,lateral);
   low=std::min(low,spread);high=std::max(high,spread);
  }
 }
 if(right-left<=2*radius+1e-4)return false;
 const double middle=(left+right)/2,u=low-radius-.1,v=high+radius+.1;
 const float x=float(gate.x+middle*c+u*s),z=float(gate.z-middle*s+u*c),nx=float(gate.x+middle*c+v*s),nz=float(gate.z-middle*s+v*c);
 for(const auto& polygon:parts)if(polygon.size()>=6&&spatialNativePolygonDistance(polygon.data(),int(polygon.size()/2),x,z,nx,nz)<=radius+1e-4)return false;
 const auto clear=[&](const SpatialStaticMutation& shape){return !spatialStaticMutationBlocks(shape,x,z,nx,nz,radius+1e-4,0,true);};
 const auto proxies=gateAdditionShapes(gateAdditionProxies(gate));
 return proxies.size()==3&&clear(proxies[0])&&clear(proxies[1])&&std::all_of(solids.begin(),solids.end(),clear)&&
  spatialGateCandidateSegmentClear(x,z,nx,nz,radius)==1&&spatialGateCandidateSegmentClear(nx,nz,x,z,radius)==1;
}
static bool gateEnclosureSwing(IntentState& s,const NativeGate& gate,const std::vector<SpatialStaticMutation>& solids){
 NativeGate opening=gate;opening.from=0;opening.target=1;
 const auto& bounds=gate.unsupported;
 for(const auto& shape:solids){
  if(bounds.maxX<shape.minX||bounds.minX>shape.maxX||bounds.maxZ<shape.minZ||bounds.minZ>shape.maxZ)continue;
  if(!gateSweepStaticPair(s,opening,shape,s.effectiveTime,gateMotionEnd(opening)).clear||
     (!gateWallEndJoint(gate,shape)&&!gateFixedPartsClear(s,gate,shape)))return false;
 }
 auto proposed=s.gates;proposed.emplace(opening.id,std::move(opening));
 return gateSweepStaticObjects(s,proposed,true)==1;
}
int spatialIntentGateEnclosureTravel(const std::array<double,7>& value,const std::vector<float>& values){
 auto& s=state();NativeGate gate;std::set<uint64_t> affected;
 if(prepareGateAdditionCandidate(s,value,gate,&affected)!=1)return 0;
 const auto solids=gateAdditionShapes(values);
 for(int degrees=90;degrees>=1;degrees--)for(int direction:{1,-1}){
  gate.openingDirection=direction;gate.openingDegrees=degrees;
  if(gateEnclosureConnection(gate,solids)&&gateEnclosureSwing(s,gate,solids))return direction*degrees;
 }
 return 0;
}
int spatialIntentStageGateAdditions(const std::vector<std::array<double,8>>& values,int firstBarrier,const std::vector<float>& solids,std::vector<float>& proxies){
 auto& s=state();if(s.barrierProposal.pending)return -4;
 if(values.empty()||solids.size()%6||values.size()+solids.size()/6>256||firstBarrier<1||
    values.size()*3+solids.size()/6>size_t(std::numeric_limits<int>::max()-firstBarrier)||values.size()>uint64_t(maxId)-s.nextGateMechanism)return -1;
 const auto solidShapes=gateAdditionShapes(solids);
 std::map<uint64_t,NativeGate> candidates;auto mechanism=s.nextGateMechanism;
 for(const auto& value:values){
  NativeGate gate;
  if(!std::isfinite(value[7])||std::abs(value[7])>90||std::floor(value[7])!=value[7])return -1;
  if(value[7]!=0){gate.openingDirection=value[7]<0?-1:1;gate.openingDegrees=int(std::abs(value[7]));}
  const int proof=prepareGateAdditionCandidate(s,{value[0],value[1],value[2],value[3],value[4],value[5],value[6]},gate);if(proof!=1)return proof;
  if(value[7]!=0&&(!gateEnclosureConnection(gate,solidShapes)||!gateEnclosureSwing(s,gate,solidShapes)))return 0;
  const int first=firstBarrier+int(proxies.size()/6);
  gate.navigationBarriers={first,first+1,first+2};gate.mechanism=++mechanism;gate.bodySweepCertified=gate.staticSweepCertified=true;
  const auto parts=gateAdditionProxies(gate);
  if(parts.size()!=18||!candidates.emplace(gate.id,std::move(gate)).second)return -1;
  proxies.insert(proxies.end(),parts.begin(),parts.end());
 }
 if(candidates.size()>1){
  auto proposed=s.gates;
  for(const auto& [id,gate]:candidates){auto opening=gate;opening.from=0;opening.target=1;proposed.emplace(id,std::move(opening));}
  if(gateSweepStaticObjects(s,proposed,true)!=1)return 0;
 }
 proxies.insert(proxies.end(),solids.begin(),solids.end());
 auto shapes=gateAdditionShapes(proxies);const SpatialWorldProposalInput input{2,0,proxies,{}};
 const int staged=spatialIntentStageWorld(input,shapes.data(),int(shapes.size()),true);if(staged!=1)return staged;
 s.barrierProposal.barrierAddition->gate=std::move(candidates);return 1;
}

int spatialIntentCommitGateAddition(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket,int firstBarrier,SpatialWorldProposalInput& input,std::array<double,5>& receipt,int(*apply)(const SpatialWorldProposalInput&)){
 auto& s=state();auto& p=s.barrierProposal;
 if(!p.pending||p.kind!=2||!p.barrierAddition||p.barrierAddition->removal||p.barrierAddition->gate.empty()||!apply)return -1;
 const auto& draft=*p.barrierAddition;const auto nextMechanism=s.nextGateMechanism+draft.gate.size();
 for(const auto& [id,gate]:draft.gate){
  if(s.gates.count(id)||gate.mechanism<=s.nextGateMechanism||gate.mechanism>nextMechanism||
     gate.navigationBarriers[0]!=firstBarrier+3*int(gate.mechanism-s.nextGateMechanism-1))return -2;
 }
 // Validate the receipt before transferring the prepared node. A foreign
 // prepared ticket leaves the original proposal available, as for solid walls.
 if(!integer(preparedTicket)||!p.retainsRoutes||!p.routeEffects.empty()||!p.gateEffects.empty())return -1;
 if(preparedTicket!=double(p.ticket)&&(preparedTicket!=double(draft.preparedTicket)||draft.translation[0]!=1||draft.translation[5]!=1))return -9;
 const int valid=takeWorldMutationBoundary(session,ticket,sequence,time,clockSequence,2);if(valid!=1)return valid;
 auto gates=std::move(p.barrierAddition->gate);
 const int taken=spatialIntentTakeBarrierAddition(session,ticket,sequence,time,clockSequence,preparedTicket,input,receipt,true);if(taken!=1)return taken;
 // apply is the original barrier batch. All expected geometric rejection and
 // allocation of the gate node precede the first published mutation.
 if(apply(input)!=1)return -6;
 const auto before=executionWorldStamp();s.nextGateMechanism=nextMechanism;s.gates.merge(gates);s.gateRevision++;
 cancelGateMotionProposal(s);updateGateStaticDomain(s);acknowledgeGateSupport(s,before);return 1;
}
// A removal is another kind2 batch on the existing world owner. The query
// Collect every executable owner, including historical route dependencies.
// Acquired delivery, stroll and Home routes can keep their timetable when this obstacle is removed.
// Other owners must release the dependency through their own stop transaction.
bool spatialIntentGateCandidateOwnsEnvelope(int);
int gateRemovalActors(IntentState& s,uint64_t id,std::set<uint64_t>& actors,PendingBarrierProposal::GateRemovalRoutes& retained){
 const auto found=s.gates.find(id);if(found==s.gates.end())return -1;
 const auto& gate=found->second;
 if(!gate.mesh||!gate.mechanism||gate.status!=0||!gateStaticProofCurrent(s)||!spatialIntentGateCandidateOwnsEnvelope(gate.navigationBarriers[2]))return -2;
 const auto proxies=gateAdditionProxies(gate);if(proxies.size()!=18)return -2;
 for(int i=0;i<3;i++){const auto* p=proxies.data()+i*6;if(!spatialGateProxyBarrierMatches(gate.navigationBarriers[i],p[0],p[1],p[2],p[3],p[4],int(p[5])))return -2;}
 std::set<uint64_t> retainedActors;
 for(const auto& [actor,crossing]:gate.crossings){
  const auto found=s.activeIntents.find(actor);
  if(found!=s.activeIntents.end()){
   const auto& intent=found->second;
   const bool carry=nativeDeliveryBodyCurrent(s,intent),stroll=currentIdleStroll(double(actor))!=nullptr,home=nativeHomeBodyCurrent(s,intent);
   if(intent.slot==crossing.slot&&intent.generation==crossing.generation&&(carry||stroll||home)){
    const auto& route=s.routeSlots[intent.slot];
    if(route.reservationBody==crossing.body&&
       std::find(route.gateReservations.begin(),route.gateReservations.end(),id)!=route.gateReservations.end()){
     retainedActors.insert(actor);
     auto& owners=carry?retained.deliveries:stroll?retained.strolls:retained.homes;
     owners.push_back({actor,intent.assignmentSequence,intent.slot,intent.generation,route.reservationBody});
     continue;
    }
   }
  }
  actors.insert(actor);
 }
 for(const auto& [actor,intent]:s.activeIntents){
  if(retainedActors.count(actor))continue;
  if(intent.state!=PlanningState::RouteActive||intent.slot>=s.routeSlots.size())continue;
  const auto& route=s.routeSlots[intent.slot];
  if(std::find(route.gateReservations.begin(),route.gateReservations.end(),id)!=route.gateReservations.end())actors.insert(actor);
 }
 return 1;
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_gate_removal_inspect_stops(double id){
 auto& s=state();s.gateResult.clear();if(!integer(id))return -1;if(s.barrierProposal.pending||s.gateMotionProposal.pending)return -4;
 if(!s.causalClock||s.clockThrough!=s.effectiveTime||s.clockIntentSequence!=s.intentSequence||s.executionEnabled&&s.executionWorldStamp!=executionWorldStamp())return -2;
 std::set<uint64_t> actors;PendingBarrierProposal::GateRemovalRoutes retained;const int valid=gateRemovalActors(s,uint64_t(id),actors,retained);if(valid!=1)return valid;
 std::vector<double> rows,gates;if(!projectWorldRouteStops(s,actors,rows,gates))return -2;
 for(size_t i=0;i<rows.size();i+=26)s.gateResult.push_back(rows[i]);return int(s.gateResult.size());
}
int spatialIntentStageGateRemoval(double id,std::array<int,3>& ids){
 auto& s=state();if(!integer(id))return -1;if(s.barrierProposal.pending||s.gateMotionProposal.pending)return -4;
 std::set<uint64_t> actors;PendingBarrierProposal::GateRemovalRoutes retained;const int valid=gateRemovalActors(s,uint64_t(id),actors,retained);if(valid!=1)return valid;if(!actors.empty())return 0;
 const auto& gate=s.gates.at(uint64_t(id));ids=gate.navigationBarriers;
 SpatialWorldProposalInput input;input.kind=2;input.mode=3;input.integers.assign(ids.begin(),ids.end());
 const int result=spatialIntentStageWorld(input,nullptr,0,true);if(result!=1)return result;
 auto& draft=*s.barrierProposal.barrierAddition;draft.gateId=gate.id;draft.removal=true;draft.gate.emplace(gate.id,gate);draft.retainedRoutes=std::move(retained);return 1;
}
static int gateRemovalRetainedRoutes(double session,double ticket,std::vector<PendingBarrierProposal::GateRemovalRoutes::Owner> PendingBarrierProposal::GateRemovalRoutes::*family){
 auto& s=state();const auto& p=s.barrierProposal;s.gateResult.clear();
 if(!integer(session)||!integer(ticket)||!p.pending||p.kind!=2||!p.barrierAddition||!p.barrierAddition->removal||
    session!=double(p.session)||ticket!=double(p.ticket))return -1;
 const auto& owners=p.barrierAddition->retainedRoutes.*family;
 for(const auto& row:owners)for(uint64_t value:row)s.gateResult.push_back(double(value));
 return int(owners.size());
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_gate_removal_retained_deliveries(double session,double ticket){return gateRemovalRetainedRoutes(session,ticket,&PendingBarrierProposal::GateRemovalRoutes::deliveries);}
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_gate_removal_retained_deliveries_ptr(){return state().gateResult.data();}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_gate_removal_retained_strolls(double session,double ticket){return gateRemovalRetainedRoutes(session,ticket,&PendingBarrierProposal::GateRemovalRoutes::strolls);}
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_gate_removal_retained_strolls_ptr(){return state().gateResult.data();}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_gate_removal_retained_homes(double session,double ticket){return gateRemovalRetainedRoutes(session,ticket,&PendingBarrierProposal::GateRemovalRoutes::homes);}
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_gate_removal_retained_homes_ptr(){return state().gateResult.data();}
int spatialIntentRevalidateGateRemoval(double session,double ticket){
 auto& s=state();auto& p=s.barrierProposal;
 if(!integer(session)||!integer(ticket)||!p.pending||p.gateRuin||p.kind!=2||!p.barrierAddition||!p.barrierAddition->removal||session!=double(p.session)||ticket!=double(p.ticket))return -1;
 if(p.session!=s.session||p.facts!=s.sequence||p.intents!=s.intentSequence||p.gates!=s.gateRevision||p.world!=executionWorldStamp()){clearWorldMutationProposal(p);return -2;}
 const auto origin=*p.barrierAddition;clearWorldMutationProposal(p);std::array<int,3> ids{};
 const int result=spatialIntentStageGateRemoval(double(origin.gateId),ids);if(result!=1)return result;
 auto& next=*p.barrierAddition;
 if(next.gate.at(origin.gateId).mechanism!=origin.gate.at(origin.gateId).mechanism||ids!=origin.gate.at(origin.gateId).navigationBarriers||next.retainedRoutes!=origin.retainedRoutes){clearWorldMutationProposal(p);return -2;}
 next.preparedTicket=origin.preparedTicket;next.preparedAt=origin.preparedAt;
 next.translation={1,double(origin.preparedTicket),double(p.ticket),origin.preparedAt,p.at,1,3,0};return 1;
}
int spatialIntentCommitGateRemoval(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket,SpatialWorldProposalInput& input,std::array<double,5>& receipt,int(*apply)(const SpatialWorldProposalInput&)){
 auto& s=state();auto& p=s.barrierProposal;
 if(!p.pending||p.gateRuin||p.kind!=2||!p.barrierAddition||!p.barrierAddition->removal||!apply)return -1;
 const auto& d=*p.barrierAddition;const auto found=s.gates.find(d.gateId);std::set<uint64_t> actors;PendingBarrierProposal::GateRemovalRoutes retained;
 if(found==s.gates.end()||gateRemovalActors(s,d.gateId,actors,retained)!=1||!actors.empty()||retained!=d.retainedRoutes||found->second.mechanism!=d.gate.at(d.gateId).mechanism||found->second.navigationBarriers!=d.gate.at(d.gateId).navigationBarriers)return -2;
 const auto id=d.gateId;
 const int taken=spatialIntentTakeBarrierAddition(session,ticket,sequence,time,clockSequence,preparedTicket,input,receipt,true);if(taken!=1)return taken;
 // The batch validates the entire triplet before changing its index. Extract
 // only inside this synchronous commit so the ordinary proxy guard stays strict.
 auto node=s.gates.extract(id);
 if(apply(input)!=1){s.gates.insert(std::move(node));return -6;}
 for(const auto* owners:{&retained.deliveries,&retained.strolls,&retained.homes})for(const auto& row:*owners){
  auto& route=s.routeSlots[row[2]];
  const auto dep=std::find(route.gateReservations.begin(),route.gateReservations.end(),id);
  route.gateReservations.erase(dep);
  route.gateAdmitted=!route.gateReservations.empty();
 }
 const auto before=executionWorldStamp();s.gateRevision++;cancelGateMotionProposal(s);updateGateStaticDomain(s);acknowledgeGateSupport(s,before);
 for(const auto& [actor,intent]:s.activeIntents){
  if(!intent.animal||intent.slot>=s.routeSlots.size()||intent.target==id)continue;
  // A body waiting for its turn can outlive the obstacle too. Its
  // destination is unchanged. Check the path against the current world.
  if(const auto& pending=intent.animalRouteRequest){
   const auto& gate=pending->collapsingGateSource;
   if(gate&&gate->attackGate==id&&gate->attackGateMechanism==node.mapped().mechanism){
    pending->collapsingGateSource.reset();
    pending->restoredCollapsingGate=false;
   }
  }
  auto& route=s.routeSlots[intent.slot];
  if(route.active&&route.actor==actor&&route.attackGate==id&&route.attackGateMechanism==node.mapped().mechanism){
   route.attackGate=route.attackGateMechanism=0;
   route.staticProofStamp=executionWorldStamp();
  }
 }
 return 1;
}
static int gateAdditionProposalPose(double session,double ticket,double id){
 auto& s=state();s.gateMechanismPose.fill(0);std::array<double,6> boundary{};
 if(spatialIntentWorldProposalSnapshot(boundary)!=1||boundary[0]!=session||boundary[1]!=ticket||!s.barrierProposal.barrierAddition||s.barrierProposal.barrierAddition->removal)return 0;
 const auto& gates=s.barrierProposal.barrierAddition->gate;
 const auto found=id==0&&gates.size()==1?gates.begin():integer(id)?gates.find(uint64_t(id)):gates.end();
 if(found==gates.end())return 0;
 const auto& gate=found->second;const auto root=gateRootMatrix(gate),leaf=gateLeafMatrix(gate,s.effectiveTime);auto& out=s.gateMechanismPose;
 out[0]=double(gate.id);out[1]=gate.mesh->id;out[2]=double(gate.mechanism);out[3]=gate.baseY;out[4]=gate.supportMin;out[5]=gate.supportMax;out[6]=s.effectiveTime;out[7]=gateOpening(gate,s.effectiveTime);
 std::copy(root.begin(),root.end(),out.begin()+8);std::copy(leaf.begin(),leaf.end(),out.begin()+24);out[40]=gate.openingDirection;out[41]=gate.openingDegrees;return 1;
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_gate_addition_proposal_pose(double session,double ticket){return gateAdditionProposalPose(session,ticket,0);}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_gate_additions_proposal_pose(double session,double ticket,double id){return gateAdditionProposalPose(session,ticket,id);}

static const RouteSlot* centerRuinHomeRoute(const IntentState& s,const PendingBarrierProposal::CenterCollapse& c){
  if(!c.home||!c.home->requestSource)return nullptr;
  const auto& source=*c.home->requestSource;
  const auto worker=s.activeIntents.find(source.actor);
  if(!source.raidSpawnSequence||source.body==c.body||worker==s.activeIntents.end()||!nativeHomeBodyCurrent(s,worker->second))return nullptr;
  const auto& route=s.routeSlots[worker->second.slot];
  return route.homeBinding==c.home?&route:nullptr;
}
static bool animalRouteRequestCurrent(const IntentState&,const ActiveIntent&,bool);
static bool committedWaveStrikeLostCenter(const IntentState&,const ActiveIntent&,const NativeAnimalRouteRequest&);
static std::optional<std::array<double,13>> centerRuinFinishedStrike(const IntentState& s,uint64_t actor,uint64_t body,uint64_t center){
  const auto* finished=finishedAnimalStrikeFor(s,actor);
  SpatialBodyView position;
  if(!finished||finished->session!=s.session||finished->actor!=actor||finished->body!=body||
     finished->covered||finished->flightHome||finished->gateSource||
     finished->at>s.clockThrough||s.reservedBodies.count(body)||!spatialReadBody(body,position)||
     position.kind!=1||position.flags!=1||position.x!=finished->x||position.z!=finished->z||position.r!=finished->radius)
    return std::nullopt;
  if(finished->target!=center||finished->center!=center){
    const auto site=s.targets.find(finished->center);
    if(finished->target==finished->center||finished->wallBarrier||s.targets.count(finished->target)||
       site==s.targets.end()||!wavePaceSite(s,actor,body,site->second))return std::nullopt;
  }
  return std::array<double,13>{double(s.session),double(actor),double(body),double(finished->center),double(finished->target),
    double(finished->attack),double(finished->ticket),finished->x,finished->z,finished->radius,finished->phase,finished->yaw,finished->at};
}
// Removing one polygon must preserve other programs whose own lease,
// target and body still match the committed world.
static bool survivingWaveProgram(const IntentState& s,const ActiveIntent& intent,
                                   const NativeAnimalRouteRequest& q,uint64_t removed,uint64_t body){
  return !intent.retreat&&!q.attackGateMechanism&&!q.wallBarrier&&!q.shieldPolygon&&
    q.target!=removed&&intent.target==q.target&&
    intent.actor==q.actor&&body==q.body&&animalRouteDestinationCurrent(s,intent,q);
}
static bool centerRuinGatesCurrent(IntentState& s,const PendingBarrierProposal::CenterCollapse& c,const RouteSlot* home){
  for(const auto& [id,gate]:s.gates){
    if(!gate.defined||!gate.mesh||gate.status!=0)return false;
    if(!gate.crossings.empty()){
      if(!home||gate.crossings.size()!=1||
         std::find(home->gateReservations.begin(),home->gateReservations.end(),id)==home->gateReservations.end())return false;
      const auto& [actor,crossing]=*gate.crossings.begin();
      if(actor!=home->actor||crossing.body!=home->reservationBody||crossing.generation!=home->generation||
         crossing.slot!=c.home->actual.header[20])return false;
      continue;
    }
    const auto facts=gateFacts(s,gate);
    if(!facts.complete||facts.occupied)return false;
    // Keep only independent, already certified closing programs.
    if(gateMotionPending(gate,s.clockThrough)||gateMotionEnd(gate)>s.clockThrough||
       gateOpening(gate,s.clockThrough)!=gate.target){
      if(!gate.mechanism||!gate.bodySweepCertified||!gate.staticSweepCertified||!gateStaticProofCurrent(s)||
         gate.precedingMotor||facts.requested||gate.target!=0)return false;
    }
  }
  return true;
}
static bool centerRuinWaveCurrent(const IntentState& s,const PendingBarrierProposal::CenterCollapse& c){
  const size_t count=c.wave.size();
  if((!count&&s.coordinatedFlights.empty())||count!=s.liveAnimalWaveBodies.size()||
     count+s.coordinatedFlights.size()!=size_t(spatial_body_count())||
     !homeReturnCensus(s,s.liveAnimalWaveEvent,0,&s.liveAnimalWaveBodies))return false;
  size_t reserved=0,active=0;
  for(const auto& [id,body]:s.coordinatedFlights){
    active+=s.activeIntents.count(id);
    reserved+=s.reservedBodies.count(body);
  }
  for(const auto& member:c.wave){
    const auto owner=s.liveAnimalWaveBodies.find(member.actor);
    const auto found=s.activeIntents.find(member.actor);
    if(owner==s.liveAnimalWaveBodies.end()||owner->second!=member.body)return false;
    if(member.guardianRevocation){
      if(s.reservedBodies.count(member.body)||s.suspendedBodies.count(member.body)||
         !nav_animal_guardian_interrupt_current(double(s.session),double(member.actor),
           double(member.body),double(member.guardianRevocation)))return false;
      continue;
    }
    if(member.waiting){
      if(member.waiting->at(1)!=double(member.body)||animalWaveWaitSnapshot(s,member.actor)!=member.waiting)return false;
      continue;
    }
    if(member.finishedStrike){
      if(found!=s.activeIntents.end()||centerRuinFinishedStrike(s,member.actor,member.body,c.waveCenter)!=member.finishedStrike)
        return false;
      continue;
    }
    if(found==s.activeIntents.end())return false;
    active++;
    const auto& intent=found->second;
    if(intent.slot!=member.slot||intent.generation!=member.generation)return false;
    if(member.strike){
      const auto& strike=*member.strike;
      const auto& source=*strike.source();
      // The action must still own the body at the committed start. Game may
      // finish it after applying the ruin and before publishing the end clock.
      if(intent.animalStrike!=member.strike||source.body!=member.body||
         strike.header[15]>s.effectiveTime||strike.header[16]<=s.clockThrough||
         !(source.target==c.waveCenter?committedWaveStrikeLostCenter(s,intent,source):
           survivingWaveProgram(s,intent,source,c.waveCenter,member.body))||
         nav_animal_crop_state(double(member.actor))!=3||nav_animal_strike_snapshot(double(member.actor))!=1)return false;
      if(!strike.restored)reserved++;
      continue;
    }
    if(member.slot>=s.routeSlots.size())return false;
    const auto& route=s.routeSlots[member.slot];
    if(intent.animalStrike||
       route.actor!=member.actor||route.generation!=member.generation)return false;
    if(member.pending){
      const auto& q=*member.pending;
      if(member.binding||route.animalRouteBinding||intent.animalRouteRequest!=member.pending||
         q.body!=member.body||q.actor!=member.actor||!q.sequence||
         (intent.retreat?q.target||q.center:!survivingWaveProgram(s,intent,q,c.waveCenter,member.body))||
         q.at>s.clockThrough||!animalRouteRequestCurrent(s,intent,true))return false;
      continue;
    }
    reserved++;
    if(route.reservationBody!=member.body||
       !route.hasExecution||!route.gateReservations.empty()||!executionBindingCoherent(s,member.body,member.slot)||
       !member.binding||route.animalRouteBinding!=member.binding||!member.binding->source||
       (intent.retreat?member.binding->source->target!=0:
        !survivingWaveProgram(s,intent,*member.binding->source,c.waveCenter,member.body)))return false;
  }
  return reserved==s.reservedBodies.size()&&active==s.activeIntents.size();
}
static bool centerRuinSourceCurrent(IntentState& s,const PendingBarrierProposal::CenterCollapse& c,bool keepPalisadeApproach=false,bool keepNeighborStrike=false){
  if(s.gateMotionProposal.pending||s.clockPaused||!s.causalClock)return false;
  if(c.waveCenter){
    // A restored wave can finish its strikes before any Retreat has started
    // route execution. The exact census already proves each body is held.
    const bool stationary=std::all_of(c.wave.begin(),c.wave.end(),[](const auto& member){
      return member.pending||member.finishedStrike||member.waiting||member.guardianRevocation;
    });
    return (s.executionEnabled||stationary)&&centerRuinGatesCurrent(s,c,nullptr)&&centerRuinWaveCurrent(s,c);
  }
  // A restored neighboring strike holds a stationary native body with no route slot.
  if(!s.executionEnabled&&!(keepNeighborStrike&&c.strike&&c.strike->restored))return false;
  const size_t bodies=c.home?2:1;
  if(s.activeIntents.size()!=bodies||spatial_body_count()!=bodies)return false;
  const auto* home=centerRuinHomeRoute(s,c);
  if(c.home&&!home)return false;
  if(!centerRuinGatesCurrent(s,c,home))return false;
  const auto it=s.activeIntents.find(c.actor);
  if(it==s.activeIntents.end())return false;
  const auto& intent=it->second;
  if(c.strike){
    if(intent.animalStrike!=c.strike||s.intentSequence!=c.assignment||nav_animal_strike_snapshot(double(c.actor))!=1)return false;
    const auto& strike=*c.strike;const auto& h=strike.header;const auto& source=*strike.source();
    const auto target=s.targets.find(source.target);
    SpatialBodyView body;
    const bool targetCurrent=target!=s.targets.end()&&(keepNeighborStrike?
      intactAttackSolidWall(s,target->second,source.wallBarrier):source.attackCenter&&target->second.active&&target->second.kind==4);
    if(!targetCurrent||source.shieldPolygon||source.actor!=c.actor||source.body!=c.body||
       h[17]!=double(c.routeTicket)||h[15]>s.effectiveTime||c.end>=h[16]||
       target->second.x!=source.targetX||target->second.z!=source.targetZ||
       !spatialReadBody(c.body,body)||body.kind!=1||body.flags!=1||body.r!=source.radius||body.x!=h[11]||body.z!=h[12])return false;
    if(strike.restored)return !home&&s.reservedBodies.empty();
    return s.reservedBodies.size()==bodies&&intent.slot<s.routeSlots.size()&&
      s.routeSlots[intent.slot].gateReservations.empty()&&executionBindingCoherent(s,c.body,intent.slot)&&
      s.routeSlots[intent.slot].executionPose[6]==1;
  }
  if(s.reservedBodies.size()!=bodies||c.slot>=s.routeSlots.size()||intent.animalStrike||
     intent.slot!=c.slot||intent.generation!=c.generation)return false;
  const auto& r=s.routeSlots[c.slot];
  if(!(r.generation==c.generation&&r.actor==c.actor&&r.reservationBody==c.body&&r.hasExecution&&
    r.gateReservations.empty()&&executionBindingCoherent(s,c.body,c.slot)&&c.binding&&c.binding->source&&r.animalRouteBinding==c.binding&&
    (intent.retreat||c.binding->source->attackCenter||keepPalisadeApproach&&
      (c.binding->source->attackGateMechanism||c.binding->source->wallBarrier))&&
    c.binding->actual.ticket==c.routeTicket&&c.binding->assignmentSequence==c.assignment))return false;
  if(c.end<c.binding->actual.header[11])return true;
  // A center approach keeps its body and its terminal pose until Strike27
  // acquires it. Retreat removes the body at arrival.
  return !intent.retreat&&intent.state==PlanningState::RouteActive&&
    r.executionPose==sampleRouteTiming(r,s.effectiveTime);
}
int stageCenterRuin(const SpatialWorldProposalInput& input,const SpatialStaticMutation& shape,int center,
    double actor,double body,double slot,double gen,double assignment,double routeTicket,double end){
  auto& s=state();
  if(!integer(actor)||!integer(body)||!integer(slot,true)||slot>=s.routeSlots.size()||!integer(gen)||
     !integer(assignment)||!integer(routeTicket)||!std::isfinite(end)||end<=s.effectiveTime||end>s.effectiveTime+.020000001)return -1;
  const auto& binding=s.routeSlots[size_t(slot)].animalRouteBinding;
  const PendingBarrierProposal::CenterCollapse c{uint64_t(actor),uint64_t(body),uint64_t(slot),uint64_t(gen),
    uint64_t(assignment),uint64_t(routeTicket),end,binding,nullptr,
    binding&&spatial_body_count()==2?binding->flightHome:nullptr};
  if(!centerRuinSourceCurrent(s,c)||c.binding->source->target==uint64_t(center))return -2;
  const int ok=spatialIntentStageWorld(input,&shape,1,true);
  if(ok==1)s.barrierProposal.centerCollapse=c;
  return ok;
}
int stageCenterRuinStrike(const SpatialWorldProposalInput& input,const SpatialStaticMutation& shape,int center,
    double actor,double body,double assignment,double strikeTicket,double attackId,double end){
  auto& s=state();
  if(!integer(actor)||!integer(body)||!integer(assignment)||!integer(strikeTicket)||!integer(attackId)||
     !std::isfinite(end)||end<=s.effectiveTime||end>s.effectiveTime+.020000001)return -1;
  const auto it=s.activeIntents.find(uint64_t(actor));
  if(it==s.activeIntents.end()||!it->second.animalStrike)return -2;
  const auto& strike=it->second.animalStrike;
  const PendingBarrierProposal::CenterCollapse c{uint64_t(actor),uint64_t(body),0,0,
    uint64_t(assignment),uint64_t(strikeTicket),end,nullptr,strike,spatial_body_count()==2?strike->flightHome:nullptr};
  if(strike->attackId!=uint64_t(attackId)||!centerRuinSourceCurrent(s,c)||strike->source()->target==uint64_t(center))return -2;
  const int ok=spatialIntentStageWorld(input,&shape,1,true);
  if(ok==1)s.barrierProposal.centerCollapse=c;
  return ok;
}
int stageCenterRuinWave(const SpatialWorldProposalInput& input,const SpatialStaticMutation& shape,int center,double end){
  auto& s=state();
  if(!std::isfinite(end)||end<=s.effectiveTime||end>s.effectiveTime+.020000001)return -1;
  PendingBarrierProposal::CenterCollapse c{};c.end=end;c.waveCenter=uint64_t(center);
  for(const auto& [actor,body]:s.liveAnimalWaveBodies){
    const auto it=s.activeIntents.find(actor);
    if(it==s.activeIntents.end()){
      // Another animal can destroy the center while the guardian still
      // holds this body. Recheck the same interruption before committing.
      if(const auto* held=s.guardianSource(actor)){
        c.wave.push_back({actor,body,0,0,nullptr,nullptr,nullptr,std::nullopt,std::nullopt,held->revocation});
        continue;
      }
      if(const auto wait=animalWaveWaitSnapshot(s,actor)){
        c.wave.push_back({actor,body,0,0,nullptr,nullptr,nullptr,std::nullopt,wait});
        continue;
      }
      const auto finished=centerRuinFinishedStrike(s,actor,body,c.waveCenter);
      if(!finished)return -2;
      c.wave.push_back({actor,body,0,0,nullptr,nullptr,nullptr,finished});
      continue;
    }
    const auto& intent=it->second;
    if(intent.animalStrike){
      c.wave.push_back({actor,body,intent.slot,intent.generation,nullptr,nullptr,intent.animalStrike});
      continue;
    }
    if(intent.slot>=s.routeSlots.size())return -2;
    const auto& binding=s.routeSlots[intent.slot].animalRouteBinding;
    const auto& pending=intent.animalRouteRequest;
    if(binding?bool(pending)||(intent.retreat&&binding->actual.header[11]<=s.effectiveTime):!pending)return -2;
    c.wave.push_back({actor,body,intent.slot,intent.generation,binding,pending,nullptr});
  }
  if(!centerRuinSourceCurrent(s,c))return -2;
  const int ok=spatialIntentStageWorld(input,&shape,1,true);
  if(ok==1)s.barrierProposal.centerCollapse=std::move(c);
  return ok;
}
static bool verifyRuinRouteAdvance(const IntentState& s,const RouteSlot& route,double from,double to,
    uint64_t& moved,uint64_t& pinChanges){
  const auto start=sampleRouteTiming(route,from),expected=sampleRouteTiming(route,to);
  SpatialBodyView position;
  if(route.executionPose!=expected||!spatialReadBody(route.reservationBody,position)||
     position.x!=expected[0]||position.z!=expected[1])return false;
  if(start[0]!=expected[0]||start[1]!=expected[1]){
    moved++;
    auto origin=position;origin.x=start[0];origin.z=start[1];
    if(s.bodyDomainActive&&residencyPinChanged(&origin,&position))pinChanges++;
  }
  return true;
}
static bool ruinMotionRevisionsMatch(const IntentState& s,const PendingBarrierProposal& p,uint64_t moved,uint64_t pinChanges){
  // Execution revises the cohort once, each moved body once, and only the pins crossed by those poses.
  return s.entityRevision==p.entities+(moved!=0)&&spatialBodiesMutationRevision()==p.bodies+moved&&
    s.residencyPinRevision==p.reservations+pinChanges;
}
static bool gateFlightHomeRetired(const IntentState&,const NativeAnimalRouteRequest&);
static std::optional<std::array<double,13>> gateRuinFinishedStrike(const IntentState& s,
    uint64_t gate,uint64_t mechanism,uint64_t actor,uint64_t body){
 const auto* strike=finishedAnimalStrikeFor(s,actor);
 SpatialBodyView pose;
 if(!strike||strike->session!=s.session||strike->actor!=actor||strike->body!=body||strike->target!=gate||
    !strike->gateSource||strike->gateSource->attackGate!=gate||strike->gateSource->attackGateMechanism!=mechanism||
    strike->gateSource->actor!=actor||strike->gateSource->body!=body||strike->covered||
    !gateFlightHomeRetired(s,*strike->gateSource)||strike->at>s.clockThrough||!s.causalClock||spatial_world_biome()!=1||strike->radius!=1.1||
    spatial_body_count()!=1||!s.activeIntents.empty()||s.reservedBodies.count(body)||s.suspendedBodies.count(body)||
    !spatialReadBody(body,pose)||pose.kind!=1||pose.flags!=1||pose.x!=strike->x||pose.z!=strike->z||pose.r!=strike->radius)
   return std::nullopt;
 const int profile=lazy_selected_context();
 if(profile!=0)spatial_select_nav_profile_index(0);
 const bool clear=attackGateSegmentClear(gate,mechanism,pose.x,pose.z,pose.x,pose.z,pose.r)==1;
 if(profile!=0)spatial_select_nav_profile_index(profile);
 if(!clear)return std::nullopt;
 return std::array<double,13>{double(s.session),double(actor),double(body),double(strike->center),double(gate),
   double(strike->attack),double(strike->ticket),strike->x,strike->z,strike->radius,strike->phase,strike->yaw,strike->at};
}
static bool gateRuinSourceCurrent(IntentState& s,const PendingBarrierProposal::GateRuin& cut){
 const auto& c=cut.retreat;
 const auto gate=s.gates.find(cut.gate);
 const auto target=s.targets.find(cut.gate);
 if(gate==s.gates.end()||gate->second.mechanism!=cut.mechanism||
    target==s.targets.end()||!target->second.active||target->second.kind!=3||
    !target->second.damageKnown||target->second.status!=1||
    !gate->second.crossings.empty()||gateMotionEnd(gate->second)>s.clockThrough||
    gateOpening(gate->second,s.clockThrough)!=gate->second.target)return false;
 const auto* home=centerRuinHomeRoute(s,c);
 if(home&&std::find(home->gateReservations.begin(),home->gateReservations.end(),cut.gate)!=home->gateReservations.end())return false;
 for(const auto& [id,peer]:s.gates){
   if(id==cut.gate)continue;
   const bool unsettled=!peer.crossings.empty()||gateMotionPending(peer,s.clockThrough)||
     gateMotionEnd(peer)>s.clockThrough||gateOpening(peer,s.clockThrough)!=peer.target;
   // The center-route cohort proof checks the crossing's actor, body,
   // slot and generation below. Unowned motors cannot cross this cut.
   if(unsettled&&(!home||peer.crossings.empty()||
      std::find(home->gateReservations.begin(),home->gateReservations.end(),id)==home->gateReservations.end()))return false;
 }
 if(cut.stationaryStrike)return gateRuinFinishedStrike(s,cut.gate,cut.mechanism,c.actor,c.body)==cut.stationaryStrike;
 const bool palisade=shelteredAttackPalisade(s,cut.gate,cut.mechanism);
 if(!centerRuinSourceCurrent(s,c,palisade))return false;
 const auto& source=*c.binding->source;
 const auto& intent=s.activeIntents.at(c.actor);
 const auto& route=s.routeSlots[c.slot];
 const auto* dependency=intent.retreat?&source:source.collapsingGateSource.get();
 const auto destination=s.targets.find(source.target);
 const bool wallApproach=palisade&&source.wallBarrier&&destination!=s.targets.end()&&
   intactAttackSolidWall(s,destination->second,source.wallBarrier);
 if(!dependency||(!intent.retreat&&!source.attackCenter&&!wallApproach)||dependency->attackGate!=cut.gate||
    dependency->attackGateMechanism!=cut.mechanism||dependency->actor!=c.actor||dependency->body!=c.body||
    route.attackGate!=cut.gate||route.attackGateMechanism!=cut.mechanism||
    (c.home?intent.retreat||!dependency->gateFlightHome||c.home->requestSource!=dependency->gateFlightHome:
      !gateFlightHomeRetired(s,*dependency))||intent.routeCursor>route.points.size()/2)return false;
 // Ignore the envelope of the removed leaf. Every remaining mechanism
 // still bounds the retained corridor, along with terrain and the proxies.
 const auto clearSegment=[&](double x,double z,double nx,double nz){
   const int clear=palisade?spatialPalisadeAnimalSegmentClear(x,z,nx,nz,route.radius):
     spatialGateCandidateSegmentClear(x,z,nx,nz,route.radius);
   return clear==1&&
     std::none_of(s.gates.begin(),s.gates.end(),[&](const auto& entry){
       return entry.first!=cut.gate&&spatialStaticMutationBlocks(entry.second.unsupported,x,z,nx,nz,route.radius,0,true);
     });
 };
 const int profile=lazy_selected_context();
 if(profile!=intent.profile)spatial_select_nav_profile_index(intent.profile);
 double x=route.executionPose[0],z=route.executionPose[1];
 bool clear=clearSegment(x,z,x,z);
 for(size_t i=size_t(intent.routeCursor)*2;clear&&i<route.points.size();i+=2){
   const double nx=route.points[i],nz=route.points[i+1];
   clear=clearSegment(x,z,nx,nz);
   x=nx;z=nz;
 }
 if(profile!=intent.profile)spatial_select_nav_profile_index(profile);
 return clear;
}
int stageGateRuin(double entity,double mechanism,double actor,double body,double slot,double gen,
                  double assignment,double routeTicket,double end,std::array<int,3>& ids){
 auto& s=state();
 if(!integer(entity)||!integer(mechanism)||!integer(actor)||!integer(body)||!integer(slot,true)||
    slot>=s.routeSlots.size()||!integer(gen)||!integer(assignment)||!integer(routeTicket)||
    !std::isfinite(end)||end<=s.effectiveTime||end-s.effectiveTime>.020000001)return -1;
 const auto& binding=s.routeSlots[size_t(slot)].animalRouteBinding;
 PendingBarrierProposal::GateRuin cut{uint64_t(entity),uint64_t(mechanism),{
   uint64_t(actor),uint64_t(body),uint64_t(slot),uint64_t(gen),uint64_t(assignment),uint64_t(routeTicket),
   end,binding,nullptr,binding&&spatial_body_count()==2?binding->flightHome:nullptr}};
 if(!gateRuinSourceCurrent(s,cut))return -2;
 const int result=spatialIntentStageGateRemoval(entity,ids);
 if(result==1)s.barrierProposal.gateRuin=std::move(cut);
 return result;
}
int stageStationaryGateRuin(double entity,double mechanism,double actor,double body,double attack,double strikeTicket,
                           double end,std::array<int,3>& ids){
 auto& s=state();
 if(!integer(entity)||!integer(mechanism)||!integer(actor)||!integer(body)||!integer(attack)||!integer(strikeTicket)||
    !std::isfinite(end)||end<=s.effectiveTime||end-s.effectiveTime>.020000001)return -1;
 auto witness=gateRuinFinishedStrike(s,uint64_t(entity),uint64_t(mechanism),uint64_t(actor),uint64_t(body));
 if(!witness||(*witness)[5]!=attack||(*witness)[6]!=strikeTicket)return -2;
 PendingBarrierProposal::GateRuin cut{uint64_t(entity),uint64_t(mechanism),{
   uint64_t(actor),uint64_t(body),0,0,0,0,end,nullptr,nullptr,nullptr},witness};
 if(!gateRuinSourceCurrent(s,cut))return -2;
 const int result=spatialIntentStageGateRemoval(entity,ids);
 if(result==1)s.barrierProposal.gateRuin=std::move(cut);
 return result;
}
int consumeGateRuin(double session,double ticket,double gate,double mechanism,double end,std::array<int,3>& ids,
                    int(*apply)(const SpatialWorldProposalInput&)){
 auto& s=state();auto& p=s.barrierProposal;
 if(!p.pending||!p.gateRuin||p.kind!=2||session!=p.session||ticket!=p.ticket||!apply)return -1;
 const auto& cut=*p.gateRuin;
 const auto& c=cut.retreat;
 if(gate!=cut.gate||mechanism!=cut.mechanism||c.end!=end||end!=s.effectiveTime||s.clockThrough!=p.at||
    s.session!=p.session||s.clockSequence!=p.clock||s.clockIntentSequence!=p.intents||
    s.intentSequence!=p.intents||s.sequence!=p.facts||s.gateRevision!=p.gates||
    executionWorldStamp()!=p.world||!gateRuinSourceCurrent(s,cut))return -2;
 uint64_t moved=0,pinChanges=0;
 if(!cut.stationaryStrike&&!verifyRuinRouteAdvance(s,s.routeSlots[c.slot],p.at,end,moved,pinChanges))return -2;
 if(const auto* home=centerRuinHomeRoute(s,c);home&&!verifyRuinRouteAdvance(s,*home,p.at,end,moved,pinChanges))return -2;
 if(!ruinMotionRevisionsMatch(s,p,moved,pinChanges))return -2;
 const auto owner=s.gates.find(cut.gate);
 if(owner->second.navigationBarriers!=p.barrierAddition->gate.at(cut.gate).navigationBarriers)return -2;
 auto node=s.gates.extract(owner);
 if(apply(p.worldInput)!=1){s.gates.insert(std::move(node));return -6;}
 ids=node.mapped().navigationBarriers;
 auto* route=cut.stationaryStrike?nullptr:&s.routeSlots[c.slot];
 if(route)route->attackGate=route->attackGateMechanism=0;
 if(cut.stationaryStrike)s.finishedAnimalStrikes.at(c.actor).retiredGateTicket=p.ticket;
 clearWorldMutationProposal(p);
 const auto before=executionWorldStamp();s.gateRevision++;cancelGateMotionProposal(s);updateGateStaticDomain(s);acknowledgeGateSupport(s,before);
 if(route)route->staticProofStamp=executionWorldStamp();
 return 1;
}
int takeCenterRuin(double session,double ticket,double end,SpatialWorldProposalInput& out){
  auto& s=state();auto& p=s.barrierProposal;
  if(!p.pending||!p.centerCollapse||p.kind!=4||session!=p.session||ticket!=p.ticket)return -1;
  const auto& c=*p.centerCollapse;
  if(c.end!=end||end!=s.effectiveTime||s.clockThrough!=p.at||s.session!=p.session||s.clockSequence!=p.clock||
     s.clockIntentSequence!=p.intents||s.intentSequence!=p.intents||s.sequence!=p.facts||s.gateRevision!=p.gates||
     executionWorldStamp()!=p.world||!centerRuinSourceCurrent(s,c))return -2;
  uint64_t moved=0,pinChanges=0;
  const auto checkAdvance=[&](const RouteSlot& route){
    return verifyRuinRouteAdvance(s,route,p.at,end,moved,pinChanges);
  };
  if(c.waveCenter){
    for(const auto& [id,body]:s.coordinatedFlights){
      const auto flight=s.reservedBodies.find(body);
      if(flight!=s.reservedBodies.end()&&!checkAdvance(s.routeSlots[flight->second]))return -2;
    }
    for(const auto& member:c.wave){
      if(member.pending||member.strike||member.finishedStrike||member.waiting||member.guardianRevocation)continue;
      if(!checkAdvance(s.routeSlots[member.slot]))return -2;
    }
  }else if(!c.strike&&!checkAdvance(s.routeSlots[c.slot]))return -2;
  if(const auto* home=centerRuinHomeRoute(s,c);home){
    if(!checkAdvance(*home))return -2;
  }
  if(!ruinMotionRevisionsMatch(s,p,moved,pinChanges))return -2;
  out=std::move(p.worldInput);clearWorldMutationProposal(p);return 1;
}
static bool solidWallRuinCivilCohortCurrent(const IntentState& s,uint64_t wall,double end){
  if(!s.causalClock||!s.suspendedBodies.empty()||
     s.activeIntents.size()!=size_t(spatial_body_count()))return false;
  std::set<uint64_t> bodies;
  for(const auto& [id,intent]:s.activeIntents){
    if(intent.animal)return false;
    const auto worker=s.workers.find(id);
    if(worker==s.workers.end()||!worker->second.bodyBound||!bodies.insert(worker->second.body).second)return false;
    const uint64_t body=worker->second.body;
    if(intent.state==PlanningState::RouteActive){
      const auto reservation=s.reservedBodies.find(body);
      if(!s.executionEnabled||reservation==s.reservedBodies.end()||reservation->second!=intent.slot||
         !executionBindingCoherent(s,body,intent.slot))return false;
      const auto& route=s.routeSlots[intent.slot];
      if(!(route.startBinding||route.consequenceBinding||route.homeBinding||route.idleStrollBinding||route.farmArrivalBinding)||
         route.timingMode!=2||!route.gateReservations.empty()||!route.hasExecution)return false;
      // Home retains its terminal pose until the separate Home19 removes the body.
      if(sampleRouteTiming(route,end)[6]&&(!route.homeBinding||!nativeHomeBodyCurrent(s,intent)))return false;
      continue;
    }
    if(s.reservedBodies.count(body))return false;
    if(intent.state==PlanningState::ActionActive){
      if(intent.target==wall||!nativeTaskActionBodyCurrent(s,intent))return false;
      const auto& action=intent.actionBinding->actual;
      // Action15 owns the stationary body through the final pose until the
      // separate consequence commits, even after the animation has finished.
      if(action[15]>s.clockThrough)return false;
      continue;
    }
    if(intent.state==PlanningState::AwaitingResources){
      // An unacquired Task owns the previous body's pose at the request time.
      // Only a live claim with that stationary owner can cross the removal.
      if(intent.target==wall||!currentTaskResourceRoute(s,intent)||intent.resourceRequestedAt>s.effectiveTime)return false;
      if(intent.idleCycle){
        if(!nativeIdleCycleBodyCurrent(s,intent)||nativeIdleCycleFinished(*intent.idleCycle,intent.resourceRequestedAt))return false;
      }else if(!nativeInitialIdleBodyCurrent(s,intent))return false;
      continue;
    }
    if(intent.state!=PlanningState::StationaryActive)return false;
    if(intent.idleCycle){
      if(!nativeIdleCycleCurrent(s,intent)||nativeIdleCycleFinished(*intent.idleCycle,end))return false;
    }else if(!nativeInitialIdleBodyCurrent(s,intent))return false;
  }
  return true;
}
extern "C" int nav_intent_worker_inactive(double actor);
// A live motor needs current static support and a swept body proof.
 // A leaf being attacked still needs its own closed, unreserved identity.
static bool waveDefensesCurrent(const IntentState& s){
  return s.gates.empty()||(gateStaticProofCurrent(s)&&
    std::all_of(s.gates.begin(),s.gates.end(),[](const auto& entry){
      const auto& g=entry.second;
      return g.mesh&&g.mechanism&&g.status==0&&g.bodySweepCertified&&g.staticSweepCertified;
    }));
}
// An idle gate is a static obstacle for this batch. The registered proxies
// still participate in every path query and swept execution check.
static bool staticWaveDefenses(const IntentState& s){
  for(const auto& [id,gate]:s.gates){
    if(!gate.crossings.empty()||gateMotionPending(gate,s.effectiveTime)||
       gateMotionEnd(gate)>s.effectiveTime||gateOpening(gate,s.effectiveTime)!=gate.target)return false;
  }
  return true;
}
// Each inactive worker must have an actual refuge. Only a single-body
// request with a named shelter witness ties it to a particular center.
static bool allWorkersSheltered(const IntentState& s,uint64_t witness=0){
  return std::all_of(s.workers.begin(),s.workers.end(),[&](const auto& peer){
    const auto refuge=s.targets.find(peer.second.center);
    return (!witness||peer.second.center==witness)&&refuge!=s.targets.end()&&
      intactAttackCenter(refuge->second)&&nav_intent_worker_inactive(double(peer.first))==1;
  });
}
// A closed gate is a structural target. Resolve its mechanism from the same
// registered entity at birth, on reload and when validating its successors.
static uint64_t waveGateMechanism(const IntentState& s,uint64_t id){
  const auto gate=s.gates.find(id);
  const auto site=s.targets.find(id);
  if(gate==s.gates.end()||site==s.targets.end()||
     !intactAttackGate(s,site->second,gate->second.mechanism))return 0;
  const auto& leaf=gate->second;
  return leaf.crossings.empty()&&leaf.target==0&&!gateMotionPending(leaf,s.effectiveTime)&&
    gateMotionEnd(leaf)<=s.effectiveTime&&gateOpening(leaf,s.effectiveTime)==0?leaf.mechanism:0;
}
static bool waveGateOwner(const IntentState& s,const NativeAnimalRouteRequest& q){
  // A finished strike keeps its owner after making the gate collapse.
  // Only selection of a new target requires an intact, closed gate.
  const auto gate=s.gates.find(q.attackGate);
  return q.attackGateMechanism&&gate!=s.gates.end()&&gate->second.mechanism==q.attackGateMechanism&&
    (coldAnimalBodyMatches(s,q.actor,q.body)||liveAnimalWaveBody(s,q.actor,q.body));
}
static bool shelteredWallOwner(const IntentState& s,uint64_t actor,uint64_t body,uint64_t center){
  if(coldAnimalBodyMatches(s,actor,body)||liveAnimalWaveBody(s,actor,body))return true;
  return !s.workers.empty()&&spatial_body_count()==1&&center&&allWorkersSheltered(s,center);
}
static bool shelteredAttackActors(const IntentState& s,uint64_t center){
  return !s.workers.empty()&&spatial_body_count()==1&&center&&allWorkersSheltered(s,center);
}
static bool restoredGateHomeCurrent(const IntentState& s,uint64_t actor,uint64_t center){
  return actor&&s.workers.count(actor)&&shelteredAttackActors(s,center);
}
static bool solidWallRuinAnimalRouteCurrent(IntentState& s,const PendingBarrierProposal::CenterCollapse& route,
    uint64_t wall,int barrier){
  if(s.workers.empty()||!shelteredAttackActors(s,s.workers.begin()->second.center))return false;
  if(route.strike){
    const auto& source=*route.strike->source();
    return source.target!=wall&&source.wallBarrier!=barrier&&
      source.sourceCollapseWall==wall&&source.sourceCollapseBarrier==barrier&&centerRuinSourceCurrent(s,route,false,true);
  }
  if(!route.binding||route.binding->collapseWall!=wall||route.binding->collapseBarrier!=barrier||
     !centerRuinSourceCurrent(s,route,true))return false;
  const auto& intent=s.activeIntents.at(route.actor);
  SpatialBodyView body;
  const auto& source=*route.binding->source;
  const auto target=s.targets.find(source.target);
  const bool neighbor=source.wallBarrier!=barrier&&target!=s.targets.end()&&intactAttackSolidWall(s,target->second,source.wallBarrier);
  const bool approaching=source.sourceCollapseWall==wall&&source.sourceCollapseBarrier==barrier&&
    source.target!=wall&&(neighbor||shelteredAttackPalisade(s,source.attackGate,source.attackGateMechanism))&&
    route.end<route.binding->actual.header[11];
  return (intent.retreat||approaching)&&spatialReadBody(route.body,body)&&body.kind==1&&body.flags==1&&
    body.r==route.binding->source->radius;
}
static std::optional<PendingBarrierProposal::CenterCollapse> solidWallRuinAnimalRoute(IntentState& s,
    uint64_t wall,int barrier,double end){
  if(s.activeIntents.size()!=1)return {};
  const auto& [actor,intent]=*s.activeIntents.begin();
  if(!intent.animal)return {};
  if(intent.animalStrike){
    const auto& strike=intent.animalStrike;
    const PendingBarrierProposal::CenterCollapse source{actor,strike->source()->body,intent.slot,intent.generation,
      s.intentSequence,uint64_t(strike->header[17]),end,nullptr,strike,nullptr};
    return solidWallRuinAnimalRouteCurrent(s,source,wall,barrier)?std::make_optional(source):std::nullopt;
  }
  if(intent.slot>=s.routeSlots.size())return {};
  const auto& route=s.routeSlots[intent.slot];
  const auto& binding=route.animalRouteBinding;
  if(!binding)return {};
  PendingBarrierProposal::CenterCollapse source{actor,route.reservationBody,intent.slot,intent.generation,
    binding->assignmentSequence,binding->actual.ticket,end,binding,nullptr,nullptr};
  return solidWallRuinAnimalRouteCurrent(s,source,wall,barrier)?std::make_optional(source):std::nullopt;
}
static bool solidWallRuinOwnerCurrent(const IntentState& s,uint64_t entity,const float* shape){
  const auto found=s.targets.find(entity);
  if(found==s.targets.end())return false;
  const auto& wall=found->second;
  return wall.active&&wall.kind==3&&wall.damageKnown&&wall.status==1&&
     float(wall.x)==shape[0]&&float(wall.z)==shape[1]&&float(wall.shape*1.09)==shape[2]&&
     wall.wallDepthScale==1&&float(.22)==shape[3]&&float(wall.yaw)==shape[4];
}
int stageSolidWallRuinBatch(const SpatialWorldProposalInput& input,const std::vector<uint64_t>& entities,const float* shapes,double end,
    std::optional<SpatialWallShieldExpiry> shield,double rate){
  auto& s=state();
  if((rate!=1&&(rate!=5||!s.activeIntents.empty()||spatial_body_count()!=0))||
     entities.empty()||entities.size()>1024||!std::isfinite(end)||end<=s.effectiveTime||end-s.effectiveTime>.02*rate+1e-9||
     input.kind!=2||input.mode!=int(entities.size())||input.integers.size()!=entities.size())return -2;
  if(shield&&!spatialShieldFootprintCurrent(shield->polygon,shield->x,shield->z,shield->radius))return -2;
  const auto retainedAnimal=entities.size()==1&&!shield&&rate==1?
    solidWallRuinAnimalRoute(s,entities.front(),input.integers.front(),end):std::nullopt;
  std::set<uint64_t> unique;
  for(size_t i=0;i<entities.size();++i)
    if(!unique.insert(entities[i]).second||!solidWallRuinOwnerCurrent(s,entities[i],shapes+i*6)||
       (!retainedAnimal&&!solidWallRuinCivilCohortCurrent(s,entities[i],end)))return -2;
  const int result=spatialIntentStageWorld(input,nullptr,0,true);
  if(result==1){
    auto& p=s.barrierProposal;
    p.barrierAddition.reset();
    p.solidWallCollapse=PendingBarrierProposal::SolidWallCollapse{entities,end,rate,shield,0,retainedAnimal};
  }
  return result;
}
int stageSolidWallRuin(const SpatialWorldProposalInput& input,double entity,const float* shape,double end,double rate){
  if(!integer(entity)||input.mode!=1)return -2;
  return stageSolidWallRuinBatch(input,{uint64_t(entity)},shape,end,std::nullopt,rate);
}
static bool solidWallRuinCutCurrent(const IntentState& s,const PendingBarrierProposal& p,double end){
  return end==p.solidWallCollapse->end&&end==s.effectiveTime&&s.clockThrough==p.at&&
    s.session==p.session&&s.clockSequence==p.clock&&s.clockIntentSequence==p.intents&&
    s.intentSequence==p.intents&&s.sequence==p.facts&&s.gateRevision==p.gates&&executionWorldStamp()==p.world;
}
static bool solidWallRuinMotionCurrent(const IntentState& s,const PendingBarrierProposal& p,double end,bool afterGameFacts=false){
  uint64_t moved=0,pinChanges=0;
  for(const auto& [body,slot]:s.reservedBodies){
    if(!verifyRuinRouteAdvance(s,s.routeSlots[slot],p.at,end,moved,pinChanges))return false;
  }
  if(!afterGameFacts)return ruinMotionRevisionsMatch(s,p,moved,pinChanges);
  return spatialBodiesMutationRevision()==p.bodies+moved&&s.residencyPinRevision==p.reservations+pinChanges;
}
int takeSolidWallRuin(double session,double ticket,double entity,double end,SpatialWorldProposalInput& out){
  auto& s=state();auto& p=s.barrierProposal;
  if(!p.pending||!p.solidWallCollapse||p.kind!=2||session!=p.session||ticket!=p.ticket)return -1;
  const auto& cut=*p.solidWallCollapse;
  if(cut.shield||cut.entities.size()!=1||entity!=double(cut.entities.front())||!solidWallRuinCutCurrent(s,p,end)||
     !(cut.retainedAnimal?solidWallRuinAnimalRouteCurrent(s,*cut.retainedAnimal,cut.entities.front(),p.worldInput.integers.front()):
       solidWallRuinCivilCohortCurrent(s,cut.entities.front(),end))||!solidWallRuinMotionCurrent(s,p,end))return -2;
  out=std::move(p.worldInput);clearWorldMutationProposal(p);return 1;
}
int takeSolidWallRuinBatchStep(double session,double ticket,double entity,double end,int32_t& proxy){
  const auto& s=state();const auto& p=s.barrierProposal;
  if(!p.pending||!p.solidWallCollapse||p.kind!=2||session!=p.session||ticket!=p.ticket)return -1;
  const auto& cut=*p.solidWallCollapse;
  if((!cut.shield&&cut.entities.size()<2)||cut.next>=cut.entities.size()||entity!=double(cut.entities[cut.next])||!solidWallRuinCutCurrent(s,p,end)||
     !solidWallRuinMotionCurrent(s,p,end))return -2;
  for(size_t i=cut.next;i<cut.entities.size();++i)
    if(!solidWallRuinCivilCohortCurrent(s,cut.entities[i],end))return -2;
  proxy=p.worldInput.integers[cut.next];
  return 1;
}
int finishSolidWallRuinBatchStep(std::vector<int32_t>& ids){
  auto& p=state().barrierProposal;
  auto& cut=*p.solidWallCollapse;
  if(++cut.next<cut.entities.size()||cut.shield){
    p.world=executionWorldStamp();
    return 2;
  }
  ids=std::move(p.worldInput.integers);
  clearWorldMutationProposal(p);
  return 1;
}

int stageWorkdayShieldExpiry(const SpatialWorldProposalInput& input,const SpatialStaticMutation& shape,
    SpatialWallShieldExpiry shield,double actor,double body,double cycle,double end,double village,double homeX,double homeZ,double rate){
  auto& s=state();
  if((rate!=1&&(rate!=5||actor!=0))||!std::isfinite(end)||end<=s.effectiveTime||end-s.effectiveTime>.02*rate+1e-9||
     !s.reservedBodies.empty()||!s.suspendedBodies.empty()||
     !spatialShieldFootprintCurrent(shield.polygon,shield.x,shield.z,shield.radius))return -2;
  std::shared_ptr<const NativeIdleCycleBinding> binding;
  if(actor==0){
    if(body||cycle||village||homeX||homeZ||!s.activeIntents.empty()||spatial_body_count()!=0)return -2;
  }else{
    if(!integer(actor)||!integer(body)||!integer(cycle)||!integer(village)||!coordinate(homeX)||!coordinate(homeZ)||
       s.activeIntents.size()!=1||spatial_body_count()!=1)return -2;
    const auto it=s.activeIntents.find(uint64_t(actor));
    if(it==s.activeIntents.end()||!nativeIdleCycleCurrent(s,it->second))return -2;
    binding=it->second.idleCycle->binding;
    if(binding->cycleSequence!=cycle||binding->source.body!=body)return -2;
  }
  const int result=spatialIntentStageWorld(input,&shape,1,true);
  if(result==1)s.barrierProposal.workdayShield=PendingBarrierProposal::WorkdayShield{shield,binding,end,rate,uint64_t(village),homeX,homeZ};
  return result;
}
int stageGuardianShieldExpiry(const SpatialWorldProposalInput& input,const SpatialStaticMutation& shape,
    SpatialWallShieldExpiry shield,double actor,double body,double revocation,double end){
  auto& s=state();
  if(!integer(revocation)||!s.causalClock||s.clockThrough!=s.effectiveTime||s.clockIntentSequence!=s.intentSequence||
     s.intentSequence!=revocation||!std::isfinite(end)||end<=s.effectiveTime||end-s.effectiveTime>.020000001||
     !s.reservedBodies.empty()||!s.suspendedBodies.empty()||
     !nav_animal_guardian_interrupt_current(double(s.session),actor,body,revocation)||
     !spatialShieldFootprintCurrent(shield.polygon,shield.x,shield.z,shield.radius))return -2;
  const int result=spatialIntentStageWorld(input,&shape,1,true);
  if(result==1){
    auto& cut=s.barrierProposal.workdayShield;
    cut=PendingBarrierProposal::WorkdayShield{shield,nullptr,end,1,0,0,0};
    cut->guardianRevocation=uint64_t(revocation);
  }
  return result;
}
static bool protectedStrikeExpiryCurrent(const IntentState& s,const std::shared_ptr<const NativeAnimalStrike>& strike,
    const SpatialWallShieldExpiry& shield,double end){
  if(!strike||s.activeIntents.size()!=1||!s.suspendedBodies.empty()||spatial_body_count()!=1)return false;
  const auto& q=*strike->source();
  const auto& h=strike->header;
  const auto it=s.activeIntents.find(q.actor);
  SpatialBodyView body;
  if(it==s.activeIntents.end()||it->second.animalStrike!=strike||nav_animal_strike_snapshot(double(q.actor))!=1||
     q.attackCenter||q.attackGateMechanism||q.shieldPolygon!=shield.polygon||q.shieldX!=shield.x||q.shieldZ!=shield.z||
     q.shieldRadius!=shield.radius||h[15]>s.effectiveTime||s.effectiveTime>end||
     !spatialReadBody(q.body,body)||body.kind!=1||body.flags!=1||body.r!=q.radius||body.x!=h[11]||body.z!=h[12])return false;
  if(strike->restored)return !strike->restored->shieldExpired&&s.reservedBodies.empty();
  const auto& intent=it->second;
  return s.reservedBodies.size()==1&&intent.slot<s.routeSlots.size()&&
    s.routeSlots[intent.slot].gateReservations.empty()&&executionBindingCoherent(s,q.body,intent.slot)&&
    s.routeSlots[intent.slot].executionPose[6]==1;
}
int stageProtectedStrikeShieldExpiry(const SpatialWorldProposalInput& input,const SpatialStaticMutation& shape,
    SpatialWallShieldExpiry shield,double actor,double body,double assignment,double strikeTicket,double attack,double end){
  auto& s=state();
  if(!integer(actor)||!integer(body)||!integer(assignment)||!integer(strikeTicket)||!integer(attack)||
     !std::isfinite(end)||end<=s.effectiveTime||end-s.effectiveTime>.020000001||
     !s.causalClock||s.clockThrough!=s.effectiveTime||s.clockIntentSequence!=s.intentSequence||s.intentSequence!=assignment||
     !spatialShieldFootprintCurrent(shield.polygon,shield.x,shield.z,shield.radius))return -2;
  const auto it=s.activeIntents.find(uint64_t(actor));
  if(it==s.activeIntents.end())return -2;
  const auto strike=it->second.animalStrike;
  if(!protectedStrikeExpiryCurrent(s,strike,shield,end)||s.effectiveTime>=strike->header[16]||
     strike->source()->body!=body||strike->header[17]!=strikeTicket||
     strike->attackId!=attack)return -2;
  const int result=spatialIntentStageWorld(input,&shape,1,true);
  if(result==1){
    // The last execution drops its reservation and may stop the execution domain.
    const uint64_t pinChanges=end>=strike->header[16]?uint64_t(!strike->restored)+s.executionEnabled:0;
    s.barrierProposal.workdayShield=PendingBarrierProposal::WorkdayShield{shield,nullptr,end,1,0,0,0,0,strike,pinChanges};
  }
  return result;
}
static bool protectedStrikeExpiryCompleted(const IntentState& s,const PendingBarrierProposal::WorkdayShield& cut){
  const auto& strike=*cut.strike;
  const auto& q=*strike.source();
  const auto& h=strike.header;
  const auto* receipt=finishedAnimalStrikeFor(s,q.actor);
  SpatialBodyView body;
  return s.activeIntents.empty()&&s.reservedBodies.empty()&&s.suspendedBodies.empty()&&spatial_body_count()==1&&
    receipt&&receipt->session==s.session&&receipt->actor==q.actor&&receipt->body==q.body&&receipt->target==q.target&&
    receipt->center==q.center&&receipt->attack==strike.attackId&&receipt->ticket==h[17]&&receipt->at==cut.end&&
    receipt->covered==strike.source()&&!receipt->gateSource&&!receipt->flightHome&&
    receipt->x==h[11]&&receipt->z==h[12]&&receipt->radius==q.radius&&receipt->phase==h[13]&&receipt->yaw==h[14]&&
    spatialReadBody(q.body,body)&&body.kind==1&&body.flags==1&&body.x==h[11]&&body.z==h[12]&&body.r==q.radius;
}
int takeWorkdayShieldExpiry(double session,double ticket,double end,SpatialWorldProposalInput& out){
  auto& s=state();
  auto& p=s.barrierProposal;
  if(!p.pending||p.kind!=4||!p.workdayShield||session!=p.session||ticket!=p.ticket)return -1;
  const auto& cut=*p.workdayShield;
  const bool startsHome=bool(cut.idle);
  const bool finishesStrike=cut.strike&&cut.end>=cut.strike->header[16];
  if(end!=cut.end||s.effectiveTime!=end||s.clockThrough!=end||s.clockRate!=cut.rate||s.session!=p.session||
     s.clockSequence!=p.clock+1||s.intentSequence!=p.intents+startsHome+finishesStrike||s.clockIntentSequence!=s.intentSequence||
     s.sequence!=p.facts+startsHome+cut.cropTaskBatches||s.entityRevision!=p.entities+2*startsHome+cut.cropTaskBatches||
     s.gateRevision!=p.gates||executionWorldStamp()!=p.world||s.residencyPinRevision!=p.reservations+cut.terminalPinChanges||
     spatialBodiesMutationRevision()!=p.bodies)return -2;
  if(!spatialShieldFootprintCurrent(cut.shield.polygon,cut.shield.x,cut.shield.z,cut.shield.radius))return -6;
  if(cut.strike){
    if(!(finishesStrike?protectedStrikeExpiryCompleted(s,cut):protectedStrikeExpiryCurrent(s,cut.strike,cut.shield,end)))return -3;
    out=std::move(p.worldInput);
    clearWorldMutationProposal(p);
    return 1;
  }
  if(!startsHome){
    if(!s.reservedBodies.empty()||!s.suspendedBodies.empty())return -3;
    if(cut.guardianRevocation){
      if(s.guardianInterrupts.size()!=1||!s.activeIntents.empty()||spatial_body_count()!=1)return -3;
      const auto* source=&s.guardianInterrupts.begin()->second;
      if(!source||!nav_animal_guardian_interrupt_current(session,double(source->actor),double(source->body),double(cut.guardianRevocation)))return -3;
    }else if(!s.activeIntents.empty()||spatial_body_count()!=0)return -3;
    out=std::move(p.worldInput);
    clearWorldMutationProposal(p);
    return 1;
  }
  const auto& origin=cut.idle->source;
  const auto it=s.activeIntents.find(origin.actor);
  if(s.activeIntents.size()!=1||it==s.activeIntents.end())return -3;
  const auto& intent=it->second;
  if(!intent.idleCycle||intent.idleCycle->binding!=cut.idle||!nativeHomeRequestBodyCurrent(s,intent))return -4;
  const auto& home=*intent.homeRequest;
  if(home.at!=end||home.sequence!=s.intentSequence||home.idleCycleSourceSequence!=cut.idle->cycleSequence||
     home.raidSpawnSequence||home.village!=cut.village||home.homeX!=cut.homeX||home.homeZ!=cut.homeZ||home.actor!=origin.actor||home.body!=origin.body||home.session!=origin.session||
     home.profile!=origin.profile||home.bodyFlags!=origin.bodyFlags||home.x!=origin.x||home.z!=origin.z||
     home.yaw!=origin.yaw||home.radius!=origin.radius||home.runPhase!=origin.runPhase||
     home.walkPhase!=origin.walkPhase||home.carryPhase!=origin.carryPhase||home.runRemaining!=origin.runRemaining)return -5;
  out=std::move(p.worldInput);
  clearWorldMutationProposal(p);
  return 1;
}

int takeSolidWallShieldExpiry(double session,double ticket,double end,SpatialWorldProposalInput& input,std::vector<int32_t>& owners){
  auto& s=state();auto& p=s.barrierProposal;
  if(!p.pending||!p.solidWallCollapse||!p.solidWallCollapse->shield||p.kind!=2||
     session!=p.session||ticket!=p.ticket)return -1;
  const auto& cut=*p.solidWallCollapse;
  const auto& shield=*cut.shield;
  if(cut.next!=cut.entities.size()||end!=cut.end||s.effectiveTime!=end||s.clockThrough!=end||s.clockRate!=cut.rate||
     s.session!=p.session||s.clockSequence!=p.clock+1||s.clockIntentSequence!=p.intents||
     s.intentSequence!=p.intents||s.sequence<=p.facts||s.gateRevision!=p.gates||executionWorldStamp()!=p.world||
     !solidWallRuinMotionCurrent(s,p,end,true)||!spatialShieldFootprintCurrent(shield.polygon,shield.x,shield.z,shield.radius))return -2;
  // Game has projected the ruin facts before committing the step's clock.
  for(uint64_t owner:cut.entities){
    const auto wall=s.targets.find(owner);
    if(wall==s.targets.end()||wall->second.kind!=3||wall->second.status!=2||wall->second.hp!=0||
       !solidWallRuinCivilCohortCurrent(s,owner,end))return -2;
  }
  input={4,0,{},{shield.polygon},{},true};
  owners=std::move(p.worldInput.integers);
  owners.push_back(shield.polygon);
  clearWorldMutationProposal(p);
  return 1;
}
int spatialIntentStageShieldCrop(const SpatialWorldProposalInput& input,const SpatialStaticMutation* shape,
    const SpatialShieldCropRoute* owner,const std::array<double,3>* area){
  auto& s=state();const bool expiry=input.kind==4;
  if(owner&&owner->protection)area=&*owner->protection;
  // Pending proposals have no execution yet. Their source is verified
  // below without treating them as a reservation.
  if((!s.executionEnabled&&(owner||!s.reservedBodies.empty()))||(expiry?input.mode||!area||input.integers.size()!=1:input.kind!=3||input.mode!=1||!shape))return -2;
  if(area){
    const auto [x,z,r]=*area;
    if(!(expiry?spatialShieldFootprintCurrent(input.integers[0],x,z,r):spatialShieldFootprintMatches(shape->xy,shape->count,x,z,r)))return -2;
  }
  std::set<uint64_t> covered;
  std::vector<SpatialShieldCropStop> stops;
  bool matched=!owner;
  for(const auto& [actor,intent]:s.activeIntents){
    if(!intent.animal||intent.retreat||intent.animalStrike||!intent.approachKnown||!intent.lease||
       intent.slot>=s.routeSlots.size())continue;
    const auto& route=s.routeSlots[intent.slot];const auto& b=route.animalRouteBinding;
    const auto& q=b?b->source:intent.animalRouteRequest;
    if(!q||q->attackGateMechanism||q->wallBarrier)continue;
    // A work center is approached at its boundary. Covering its origin
    // affects damage, but does not by itself obstruct a stance.
    const bool contact=!q->attackCenter&&area&&(expiry?q->shieldPolygon==input.integers[0]:
      std::hypot(q->targetX-(*area)[0],q->targetZ-(*area)[1])<=(*area)[2]);
    if(owner&&actor==owner->actor){
      if(!b||intent.state!=PlanningState::RouteActive||intent.slot!=owner->slot||intent.generation!=owner->generation||
        b->actual.ticket!=owner->ticket||b->assignmentSequence!=owner->assignment||route.reservationBody!=owner->body||
        !route.hasExecution||(!expiry&&route.executionPose[6])||!executionBindingCoherent(s,route.reservationBody,intent.slot)||
        (area&&!contact))return -2;
      matched=true;
    }
    // Pending requests have no reservation to hit in the spatial index.
    // Test the same swept suffix even when the target lies outside the spell.
    const bool crosses=!owner&&!expiry&&!b&&!contact&&
      mutationBlocksSuffix(*shape,route,intent.routeCursor,q->x,q->z,q->radius,1,s.staticMutationSegments);
    if(!contact&&!crosses)continue;
    if(b)covered.insert(actor);
    else{
      // An unaccepted request owns a pose, but no reservation or route ticket.
      if(owner||!animalRouteRequestCurrent(s,intent,true))return -2;
      stops.push_back({{double(actor),double(q->body),double(intent.slot),double(intent.generation),
        double(intent.assignmentSequence),0,*area},s.effectiveTime,q->x,q->z,q->heading,q->phase,q->entering,double(q->sequence)});
    }
  }
  if(!matched)return -2;
  const int result=stageWorldMutationBoundary(shape,expiry?0:1,covered);
  if(result!=1)return result;
  auto& p=s.barrierProposal;const auto& rows=p.routeEffects;
  auto cancel=[&](){clearWorldMutationProposal(p);return -2;};
  if(!p.gateEffects.empty()||(owner&&rows.size()>26))return cancel();
  for(size_t i=0;i<rows.size();i+=26){
    auto actor=uint64_t(rows[i]);
    const auto& route=s.routeSlots[size_t(rows[i+2])];const auto& b=route.animalRouteBinding;
    if(!b||!b->source||b->source->attackGateMechanism||b->source->wallBarrier||
       !executionBindingCoherent(s,route.reservationBody,uint32_t(rows[i+2]))||
       b->source->target==0||b->assignmentSequence!=rows[i+1]||!route.hasExecution||(!expiry&&route.executionPose[6])||
       (owner&&actor!=owner->actor)||rows[i+5]!=double(int(PlanningState::NeedsPlan))||rows[i+6]!=p.at||rows[i+7]!=0)return cancel();
    SpatialShieldCropRoute source{rows[i],rows[i+4],rows[i+2],rows[i+3],rows[i+1],double(b->actual.ticket)};
    if(area)source.protection=*area;
    stops.push_back({source,p.at,rows[i+8],rows[i+9],rows[i+12],rows[i+11],route.executionPose[15]==1});
  }
  p.kind=input.kind;p.worldInput=input;p.worldInput.shieldCrops=std::move(stops);
  return 1;
}
int spatialIntentWorldProposalSnapshot(std::array<double,6>& out){
  auto& p=state().barrierProposal;if(!p.pending||p.kind<2)return 0;
  const int valid=takeWorldMutationBoundary(double(p.session),double(p.ticket),double(p.intents),p.at,double(p.clock),2);
  if(valid!=1)return valid;
  out={double(p.session),double(p.ticket),double(p.intents),p.at,double(p.clock),double(p.kind)};return 1;
}
// A read-only consequence of the existing complete native mutation preflight.
// No direct stop means no held-disc/gate stop closure can be introduced by it.
extern "C" EMSCRIPTEN_KEEPALIVE int nav_intent_world_proposal_retains_routes(double session,double ticket){
  auto& s=state();const auto& p=s.barrierProposal;
  const int current=takeWorldMutationBoundary(session,ticket,double(p.intents),p.at,double(p.clock),p.kind==1?1:2);
  return current==1?(p.retainsRoutes?1:0):current;
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_intent_world_proposal_effects_version(){return 1;}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_intent_world_proposal_route_effects(double session,double ticket){
  const int valid=nav_intent_world_proposal_retains_routes(session,ticket);return valid<0?valid:int(state().barrierProposal.routeEffects.size()/26);
}
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_intent_world_proposal_route_effects_ptr(){return state().barrierProposal.routeEffects.data();}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_intent_world_proposal_gate_effects(double session,double ticket){
  const int valid=nav_intent_world_proposal_retains_routes(session,ticket);return valid<0?valid:int(state().barrierProposal.gateEffects.size()/3);
}
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_intent_world_proposal_gate_effects_ptr(){return state().barrierProposal.gateEffects.data();}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_intent_barrier_proposal_version(){return 1;}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_intent_barrier_proposal_ticket(){
  auto& s=state();s.barrierProposalResult.fill(0);const auto& p=s.barrierProposal;if(!p.pending)return 0;
  s.barrierProposalResult={double(p.session),double(p.ticket),double(p.intents),p.at,double(p.clock),double(p.kind)};return 1;
}
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_intent_barrier_proposal_ticket_ptr(){return state().barrierProposalResult.data();}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_intent_barrier_proposal_cancel(double session,double ticket){
  auto& s=state();const auto& p=s.barrierProposal;
  if(!integer(session)||!integer(ticket)||!p.pending||session!=double(p.session)||ticket!=double(p.ticket)||
     p.solidWallCollapse&&p.solidWallCollapse->next>0)return 0;
  clearWorldMutationProposal(s.barrierProposal);return 1;
}
bool spatialIntentGateUnsupported(double x,double z,double nx,double nz,double radius){
  const auto& s=state();for(const auto& [id,gate]:s.gates)
    if(gate.status!=2&&spatialStaticMutationBlocks(gate.unsupported,x,z,nx,nz,radius,0,true))return true;
  return false;
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_qa_attack_gate_segment(double target,double mechanism,double x,double z,double nx,double nz,double radius){
  if(!integer(target)||!integer(mechanism))return -1;
  return attackGateSegmentClear(uint64_t(target),uint64_t(mechanism),x,z,nx,nz,radius);
}
bool spatialIntentPropsProtected(){const auto& s=state();return s.worldMutationPreview||s.bodyDomainActive||!s.reservedBodies.empty()||s.gateStaticProofs;}
bool spatialIntentTerrainProtected(){return spatialIntentPropsProtected();}
SpatialStaticTicket spatialIntentTerrainBefore(const SpatialStaticMutation* boxes,int count,
    SpatialTerrainProbe probe,void* context,int recipes,bool known,bool retainRoutes){
  return terrainMutationBefore(state(),boxes,count,probe,context,recipes,known,retainRoutes);
}
void spatialIntentTerrainCommitted(const SpatialStaticTicket& ticket,bool overlaysChanged){terrainMutationCommitted(state(),ticket,overlaysChanged);}
SpatialStaticTicket spatialIntentPropsBefore(const SpatialStaticMutation* shapes,int count,int recipes,bool known){
  return propMutationBefore(state(),shapes,count,recipes,known);
}
void spatialIntentPropsCommitted(const SpatialStaticTicket& ticket,int terrainDelta){propMutationCommitted(state(),ticket,terrainDelta);}
SpatialStaticTicket spatialIntentResidencyBefore(const SpatialResidencyRegion* regions,int count,bool removing,bool releaseOnly){
  return residencyMutationBefore(state(),regions,count,removing,releaseOnly);
}
void spatialIntentResidencyCommitted(const SpatialStaticTicket& ticket,int count){residencyMutationCommitted(state(),ticket,count);}

bool spatialIntentGateCandidateOwnsEnvelope(int id){
 const auto& s=state();if(id<=0||!s.session||!gateStaticProofCurrent(s))return false;
 const NativeGate* owner=nullptr;
 for(const auto& [gateId,gate]:s.gates){
  if(gate.navigationBarriers[2]!=id)continue;
  const auto& ids=gate.navigationBarriers;
  if(owner||gate.id!=gateId||!gate.defined||!gate.mesh||!gate.mechanism||gate.status!=0||
     !gate.staticSweepCertified||!gate.bodySweepCertified||ids[0]<=0||ids[1]<=0||
     ids[0]==ids[1]||ids[0]==id||ids[1]==id)return false;
  owner=&gate;
 }
 // Installation/commit validates the full triplet against the authored mesh;
 // its canonical barrier IDs cannot be removed while that mechanism is live.
 return owner!=nullptr;
}
bool spatialIntentGatePlanningClear(double x,double z,double nx,double nz,double radius){
 const auto& s=state();
 for(const auto& [id,gate]:s.gates){
  if(!gate.mesh||!gate.navigationBarriers[2])continue;
  const auto& b=gate.unsupported;
  if(std::max(x,nx)+radius<b.minX||std::min(x,nx)-radius>b.maxX||
     std::max(z,nz)+radius<b.minZ||std::min(z,nz)-radius>b.maxZ)continue;
  if(!spatialIntentGateCandidateOwnsEnvelope(gate.navigationBarriers[2]))return false;
  const float magnitude=float(std::max({1.0,std::abs(x),std::abs(z),std::abs(nx),std::abs(nz)}));
  const double error=std::max(1e-5,4.0*double(std::nextafter(magnitude,std::numeric_limits<float>::infinity())-magnitude));
  // Reuse the mounted worker frame and the SAME full leaf as the timed sweep.
  // Actual route terrain/height and continuous motor proof remain at admission.
  for(int part=0;part<4;part++){
   const auto& local=part==3?gate.physicalLeaf:gate.workerParts[part];if(local.size()<6)continue;
   const auto polygon=gatePartWorld(gate,local,part==3,s.effectiveTime,1);
   if(spatialNativePolygonDistance(polygon.data(),int(polygon.size()/2),x,z,nx,nz)<=radius+error)return false;
  }
 }
 return true;
}
bool spatialIntentGateProxyRetirementAllowed(int id){
 for(const auto& [gateId,gate]:state().gates)if(gate.mesh&&std::find(gate.navigationBarriers.begin(),gate.navigationBarriers.end(),id)!=gate.navigationBarriers.end())return false;
 return true;
}
bool spatialIntentStaticRestorationAllowed(){return !state().bodyDomainActive&&!state().gateStaticProofs;}
bool spatialIntentStaticPreflight(const SpatialStaticMutation* shapes,int count){
  return staticMutationPreflight(state(),shapes,count);
}
SpatialStaticTicket spatialIntentStaticBefore(const SpatialStaticMutation* shapes,int count){
  return staticMutationBefore(state(),shapes,count);
}
void spatialIntentStaticCommitted(const SpatialStaticTicket& ticket){staticMutationCommitted(state(),ticket);}
bool spatialIntentBodyCanChange(uint64_t id,const SpatialBodyView& proposed){
  auto& s=state();if(!nativeTaskActionBodyCanChange(s,id,proposed)||!gateMechanismBodyCanChange(s,proposed)||!gateMotionBodyCanChange(s,proposed)||!reservationBodyCanChange(s,id,proposed))return false;
  for(const auto& [actor,wait]:s.animalWaveWaits)if(wait.body==id&&
     (proposed.x!=wait.x||proposed.z!=wait.z||proposed.r!=wait.radius||proposed.kind!=1||proposed.flags!=1))return false;
  if(s.bodyDomainActive){SpatialBodyView previous;const bool exists=spatialReadBody(id,previous);
    updateResidencyPinRevision(s,exists?&previous:nullptr,&proposed);}
  return true;
}
void spatialIntentBodyRemoving(uint64_t id){
  auto& s=state();SpatialBodyView previous;
  for(auto it=s.coordinatedFlights.begin();it!=s.coordinatedFlights.end();)
    if(it->second==id)it=s.coordinatedFlights.erase(it);else ++it;
  const auto wave=std::find_if(s.liveAnimalWaveBodies.begin(),s.liveAnimalWaveBodies.end(),
    [id](const auto& owner){return owner.second==id;});
  if(wave!=s.liveAnimalWaveBodies.end())s.liveAnimalWaveBodies.erase(wave);
  for(auto wait=s.animalWaveWaits.begin();wait!=s.animalWaveWaits.end();){
    if(wait->second.body==id)wait=s.animalWaveWaits.erase(wait);
    else ++wait;
  }
  for(auto strike=s.finishedAnimalStrikes.begin();strike!=s.finishedAnimalStrikes.end();){
    if(strike->second.body==id)strike=s.finishedAnimalStrikes.erase(strike);
    else ++strike;
  }
  for(auto it=s.guardianInterrupts.begin();it!=s.guardianInterrupts.end();)
    if(it->second.body==id)it=s.guardianInterrupts.erase(it);else ++it;
  if(const auto binding=s.gateBodyActors.find(id);binding!=s.gateBodyActors.end()){
    const auto intent=s.activeIntents.find(binding->second);
    if(intent!=s.activeIntents.end()&&(intent->second.actionBinding||intent->second.restoredActionSource||intent->second.homeRequest||intent->second.farmArrivalRequest||intent->second.initialIdleRequest||intent->second.initialIdleBodyBinding||intent->second.idleCycle||intent->second.heldIdleTaskSource||intent->second.strollRequest)){releaseIntent(s,intent->first,PlanningState::Cancelled);s.activeIntents.erase(intent);}
    if(const auto worker=s.workers.find(binding->second);worker!=s.workers.end())worker->second.bodyBound=false;
    s.gateBodyActors.erase(binding);
  }
  if(s.bodyDomainActive&&spatialReadBody(id,previous))updateResidencyPinRevision(s,&previous,nullptr);
  reservationBodyRemoving(s,id);
}
void spatialIntentBodiesResetting(){
  auto& s=state();
  s.coordinatedFlights.clear();
  s.liveAnimalWaveBodies.clear();
  s.liveAnimalWaveEvent=0;
  s.animalWaveWaits.clear();
  s.finishedAnimalStrikes.clear();
  s.guardianInterrupts.clear();
  std::vector<uint64_t> actions;for(const auto& [actor,intent]:s.activeIntents)if(intent.actionBinding||intent.restoredActionSource||intent.settlementBinding||intent.homeRequest||intent.farmArrivalRequest||intent.initialIdleRequest||intent.initialIdleBodyBinding||intent.idleCycle||intent.heldIdleTaskSource||intent.strollRequest)actions.push_back(actor);
  std::sort(actions.begin(),actions.end());for(uint64_t actor:actions){releaseIntent(s,actor,PlanningState::Cancelled);s.activeIntents.erase(actor);}
  for(auto& [id,worker]:s.workers)worker.bodyBound=false;s.gateBodyActors.clear();
  s.resettingBodies=true;
  while(!s.reservedBodies.empty())reservationBodyRemoving(s,s.reservedBodies.begin()->first);
  while(!s.suspendedBodies.empty())reservationBodyRemoving(s,s.suspendedBodies.begin()->first);
  s.resettingBodies=false;
  if(s.bodyDomainActive){s.bodyDomainActive=false;s.residencyPinRevision++;}
}

extern "C" {
// Native graph mutation notifications only enqueue inverse dependents. Physical
// validation runs after the graph transaction is coherent, never from a draw or
// actor tick. Global init remains conservatively scoped to its movement profile.
void nav_intent_sector_changed(int profile,int sx,int sz,int global){
  if(profile<0||profile>=6)return;
  IntentState& s=state();
  if(global){
    const auto& actors=s.profileParticipants[profile];
    s.changedRouteActors.insert(actors.begin(),actors.end());
  }else{
    const auto found=s.routeSubscribers.find({profile,sx,sz});
    if(found!=s.routeSubscribers.end())
      s.changedRouteActors.insert(found->second.begin(),found->second.end());
    // Waiting routes do not yet have a usable spatial corridor. Wake them on
    // profile changes until native frontier dependencies are represented.
    const auto& waiting=s.waitingSubscribers[profile];
    s.changedRouteActors.insert(waiting.begin(),waiting.end());
  }
}
// Reset on a new WASM world/session or before replaying a restored snapshot.
void nav_intent_reset(){
  IntentState& s=state();
  if(!s.gates.empty())spatialGateSupportChanged();
  s.gates.clear();s.gateBodyActors.clear();s.gateInput.clear();s.gateResult.clear();
  cancelGateMotionProposal(s);s.gateMotionResult.fill(0);
  s.barrierProposal=PendingBarrierProposal{};s.pendingShieldCropStops.clear();s.barrierProposalResult.fill(0);s.homeArrivalResult.fill(0);s.retiredCarryFlightHome.reset();s.retiredGateFlightHome.reset();s.gateRevision=0;s.worldMutationPreview=false;s.worldPreviewRetainsRoutes=true;s.worldPreviewStoppedRoutes.clear();
  s.farmArrivalRequestResult.fill(0);s.farmArrivalRequestsResult.clear();s.farmArrivalRouteBindingResult.clear();s.farmArrivalExecutionResult.fill(0);
  s.homeRequestResult.fill(0);s.homeRequestsResult.clear();s.strollRequestResult.fill(0);s.strollRequestsResult.clear();s.strollFailedRestResult.fill(0);s.initialIdleRequestResult.fill(0);s.initialIdleRequestsResult.clear();s.initialIdleBodyBindingResult.clear();
  s.routeHoldResult.clear();s.routeKnotResult.clear();s.gateWaitSegments=0;
  s.gateStaticPairs=s.gateStaticEvaluations=s.gateStaticRejected=0;s.gateStaticResult.fill(0);
  s.gateStaticProofs=0;s.gateStaticWorldStamp.fill(0);
  s.gateBoundaries=s.gateWorkerChecks=s.gatePrefixSegments=0;
  s.gateSweepPairs=s.gateSweepEvaluations=s.gateSweepRejected=0;s.gateSweepResult.fill(0);
  s.session++;
  if(!s.session)s.session=1;
  s.farmBirthContact.reset();
  s.finishedAnimalStrikes.clear();s.guardianInterrupts.clear();s.activeIntents.clear();s.byTarget.clear();s.byTask.clear();
  s.routeSubscribers.clear();s.changedRouteActors.clear();
  for(auto& actors:s.profileParticipants)actors.clear();
  for(auto& actors:s.waitingSubscribers)actors.clear();
  s.routeValidations=s.routeValidationSegments=s.reconcileCandidates=0;
#ifdef WILD_DECLARATIVE_ATTACK
  s.attackDeclarations.clear();s.attackDeadlines.clear();
#ifdef WILD_DECLARATIVE_STATS
  s.attackWakeEvents=s.attackWakeVisits=s.attackWakeIdle=s.attackWakeTransitions=0;
#endif
#endif
  s.byBlockedCropGroup.clear();s.wallOpportunityActors.clear();
  s.routeSlots.clear();s.intentChanges.clear();s.controlSnapshot.clear();s.taskActionBindingResult.clear();s.intentResult.fill(0);
  s.timingResult.fill(0);s.sampleResult.fill(0);s.routeTimeSamples=0;s.timingRejection=0;
  s.reservedBodies.clear();s.suspendedBodies.clear();s.reservationResult.fill(0);
  s.routeSuspensions=s.routeResumptions=0;s.suspendedRouteResult.fill(0);
  s.reservationChecks=s.reservationPairs=s.reservationBodyChecks=s.reservationMutationCandidates=0;
  s.executionEnabled=s.bodyDomainActive=s.drainingStops=s.resettingBodies=false;
  s.executionWorldStamp.fill(0);s.executionResult.fill(0);
  s.causalClock=s.clockPaused=false;s.clockReanchor=true;s.clockThrough=0;s.clockRate=1;
  s.clockSequence=s.clockIntentSequence=0;s.clockProofSequence=UINT64_MAX;s.clockResult.fill(0);
  s.coldAnimalBodies.clear();s.restoringRoutes.clear();s.coldAnimalBodyInput.fill(0);
  s.animalBirthBodies.clear();s.animalBirthEvent=0;
  s.coordinatedFlights.clear();
  s.liveAnimalWaveBodies.clear();s.liveAnimalWaveEvent=0;
  s.animalWaveWaits.clear();s.waveApproachCuts.clear();s.animalWaveWaitResult.fill(0);
  s.stoppedReservationBodies.clear();s.stoppedGateRouteActors.clear();s.removingBodies.clear();
  s.executionAdvances=s.executionEvaluations=s.executionBodyUpdates=s.executionStopInvalidations=0;
  s.staticMutationCandidates=s.staticMutationSegments=s.staticMutationBodyChecks=0;
  s.staticMutationRevocations=s.staticMutationRejected=s.staticMutationCommits=0;
  s.residencyCandidates=s.residencySegments=s.residencyBodyChecks=0;
  s.residencyRevocations=s.residencyRejected=s.residencyCommits=s.residencyPinRevision=0;
  s.propMutationCandidates=s.propMutationSegments=s.propMutationBodyChecks=s.propMutationRevocations=0;
  s.propMutationRejected=s.propMutationCommits=s.propMutationRecipeChunks=0;
  s.terrainCandidates=s.terrainSegments=s.terrainBodyChecks=s.terrainRevocations=0;
  s.terrainRejected=s.terrainCommits=s.terrainRecipeChunks=0;
  s.attackRouteInput.clear();s.flightSourceInput.clear();s.attackBlockers.clear();
  s.attackReservedTargets.clear();s.attackResult.fill(0);
  s.wallAttackResult.fill(0);
  s.invalidations=0;
  s.planningCallsByActor.clear();
  s.workers.clear();s.targets.clear();s.tasks.clear();
  s.damagedWalls.clear();s.damagedCenters.clear();s.damagedResults.clear();
  s.cropGroups.clear();s.cropGroupRows.clear();s.cropGroupMembers.clear();
  s.cropProtection.clear();
  s.cropRevision=0;s.cropGroupsDirty=true;
  s.cropCells.clear();s.plantSearches.clear();s.plantLeases.clear();
  s.plantResult.fill(0);s.nextPlantLease=1;s.centerRevision=0;
  s.changes.clear();s.results.clear();s.routes.clear();clearProposal(s);
  s.wallPortalCaches.clear();s.wallRevision=0;s.wallPortalBuilds=0;
  s.perimeterRows.clear();
  s.sequence=0;s.entityRevision=0;s.damageRevision=0;
  s.intentSequence=0;s.effectiveTime=0;
  s.routeQueries=0;s.candidates=0;
}
// Diagnostic prototype: project physical wall faces into the same weak-region
// graph used for crop enclosure classification. No target is selected and no
// reservation or intention is changed here. A missing sector leaves the edge
// unknown, never a certified wall separating two regions.
int nav_intent_wall_portals(double radius){
  IntentState& s=state();
  if(!std::isfinite(radius)||radius<=0||radius>2||
     lazy_selected_context()==1)return -1;
  WallPortalCache& cache=s.wallPortalCaches[lazy_selected_context()];
  if(cache.built&&cache.topology==lazy_route_revision()&&
     cache.walls==s.wallRevision&&cache.radius==radius)
    return int(cache.rows.size()/5);
  cache.rows.clear();cache.built=false;
  s.wallPortalBuilds++;
  std::vector<const Target*> walls;
  for(const auto& [id,target]:s.targets)
    if(target.kind==3&&target.active&&target.status!=2)
      walls.push_back(&target);
  std::sort(walls.begin(),walls.end(),[](const Target* a,const Target* b){
    return a->id<b->id;
  });
  const auto regions=[](double x,double z){
    std::set<int> ids;bool unknown=false;
    for(int ax:{int(std::floor(x)),int(std::ceil(x))})
      for(int az:{int(std::floor(z)),int(std::ceil(z))}){
        if(!spatial_local_clear(float(x),float(z),float(ax),float(az)))continue;
        const int id=lazy_weak_region(ax,az);
        if(id==-1)unknown=true;
        else if(id>=0)ids.insert(id);
      }
    return std::pair<std::set<int>,bool>{std::move(ids),unknown};
  };
  for(const Target* wall:walls){
    const double c=std::cos(wall->yaw),sn=std::sin(wall->yaw);
    const double width=1.09*wall->shape;
    const double offset=.22*wall->wallDepthScale+radius+.6;
    for(double along:{0.0,-.6,.6}){
      const double cx=wall->x+c*width*along;
      const double cz=wall->z-sn*width*along;
      const double ax=cx+sn*offset,az=cz+c*offset;
      const double bx=cx-sn*offset,bz=cz-c*offset;
      const auto a=regions(ax,az),b=regions(bx,bz);
      if(a.second||b.second||a.first.empty()||b.first.empty())continue;
      bool distinct=false;
      for(int from:a.first)for(int to:b.first)if(from!=to){
        cache.rows.insert(cache.rows.end(),
          {double(wall->id),double(from),double(to),ax,az});
        cache.rows.insert(cache.rows.end(),
          {double(wall->id),double(to),double(from),bx,bz});
        distinct=true;
      }
      if(distinct)break;
    }
  }
  cache.topology=lazy_route_revision();cache.walls=s.wallRevision;
  cache.radius=radius;cache.built=true;
  return int(cache.rows.size()/5);
}
const double* nav_intent_wall_portals_ptr(){
  const auto found=state().wallPortalCaches.find(lazy_selected_context());
  return found==state().wallPortalCaches.end()?nullptr:found->second.rows.data();
}
double nav_intent_wall_portal_builds(){return double(state().wallPortalBuilds);}
// Return only the first wall crossing from the animal's weak region toward a
// sealed crop group. This is a read-only candidate query; the physical route,
// approach lease and target priority still need validation before adoption.
// 1 = candidates, 0 = already inside, -1 = unresolved, -2 = invalid request.
int nav_intent_perimeter_walls(double startX,double startZ,double radius,
                               double groupId){
  IntentState& s=state();s.perimeterRows.clear();
  if(!coordinate(startX)||!coordinate(startZ)||
     !std::isfinite(radius)||radius<=0||radius>2||!integer(groupId)||
     lazy_selected_context()==1)return -2;
  rebuildCropGroups(s);
  auto group=std::find_if(s.cropGroups.begin(),s.cropGroups.end(),
    [groupId](const CropGroup& value){return value.id==uint64_t(groupId);});
  if(group==s.cropGroups.end())return -2;
  std::set<int> origins;
  for(int x:{int(std::floor(startX)),int(std::ceil(startX))})
    for(int z:{int(std::floor(startZ)),int(std::ceil(startZ))}){
      if(!spatial_local_clear(float(startX),float(startZ),float(x),float(z)))
        continue;
      const int region=lazy_weak_region(x,z);
      if(region>=0)origins.insert(region);
    }
  if(origins.empty())return -1;
  const AttackSiteCache& sites=attackSitesFor(s,*group,float(radius));
  if(sites.byRegion.empty())return -1;
  std::set<int> destinations;
  for(const auto& [region,points]:sites.byRegion){
    const AttackSite& first=points.front();
    if(lazy_enclosure(first.x,first.z)!=1)return -1;
    if(origins.count(region))return 0;
    destinations.insert(region);
  }
  const int count=nav_intent_wall_portals(radius);
  if(count<0)return -2;
  const auto& portals=s.wallPortalCaches.at(lazy_selected_context()).rows;
  std::map<int,std::vector<std::array<double,5>>> graph;
  for(int index=0;index<count;index++){
    const size_t offset=size_t(index)*5;
    std::array<double,5> edge{};
    std::copy_n(portals.begin()+offset,5,edge.begin());
    graph[int(edge[1])].push_back(edge);
  }
  std::map<int,int> distance;
  std::queue<int> pending;
  for(int region:destinations){distance[region]=0;pending.push(region);}
  while(!pending.empty()){
    const int region=pending.front();pending.pop();
    for(const auto& edge:graph[region]){
      const int next=int(edge[2]);
      if(distance.count(next))continue;
      distance[next]=distance[region]+1;pending.push(next);
    }
  }
  int best=std::numeric_limits<int>::max();
  for(int region:origins){
    const auto found=distance.find(region);
    if(found!=distance.end())best=std::min(best,found->second);
  }
  if(best==std::numeric_limits<int>::max())return -1;
  for(int region:origins){
    const auto found=distance.find(region);
    if(found==distance.end()||found->second!=best)continue;
    for(const auto& edge:graph[region])
      if(distance.count(int(edge[2]))&&distance[int(edge[2])]==best-1)
        s.perimeterRows.insert(s.perimeterRows.end(),
          {edge[0],edge[3],edge[4]});
  }
  std::vector<std::array<double,3>> unique;
  for(size_t index=0;index<s.perimeterRows.size();index+=3)
    unique.push_back({s.perimeterRows[index],s.perimeterRows[index+1],
      s.perimeterRows[index+2]});
  std::sort(unique.begin(),unique.end(),[](const auto& a,const auto& b){
    return a[0]!=b[0]?a[0]<b[0]:a[1]!=b[1]?a[1]<b[1]:a[2]<b[2];
  });
  unique.erase(std::unique(unique.begin(),unique.end(),[](const auto& a,
    const auto& b){return a==b;}),unique.end());
  s.perimeterRows.clear();
  for(const auto& row:unique)s.perimeterRows.insert(s.perimeterRows.end(),
    row.begin(),row.end());
  return s.perimeterRows.empty()?-1:1;
}
int nav_intent_perimeter_wall_count(){return int(state().perimeterRows.size()/3);}
const double* nav_intent_perimeter_walls_ptr(){return state().perimeterRows.data();}
double* nav_intent_changes_ptr(int count){
  if(count<0||count>maxChangeBatch)return nullptr;
  IntentState& s=state();s.changes.resize(size_t(count)*changeWidth);
  return s.changes.data();
}
// Sequence must be exactly previous+1. Invalid batches change nothing.
int nav_intent_apply_changes(double sequence,int count){
  IntentState& s=state();
  if(!integer(sequence)||uint64_t(sequence)!=s.sequence+1||
    count<0||count>maxChangeBatch||
    s.changes.size()<size_t(count)*changeWidth)return 0;
  std::vector<Change> parsed(static_cast<size_t>(count));
  for(int i=0;i<count;i++)
    if(!parse(s.changes.data()+size_t(i)*changeWidth,parsed[size_t(i)]))return 0;
  std::map<uint64_t,IntentState::AnimalWaveWait> cropLossWaits;
  for(const Change& change:parsed){
    if(!change.cropLoss)continue;
    const auto wait=cropLossWait(s,change);
    if(!wait||!cropLossWaits.emplace(change.cropLoss->actor,*wait).second||
       std::count_if(parsed.begin(),parsed.end(),[&](const Change& other){
         return other.kind==2&&other.id==change.id;
       })!=1)return 0;
  }
  for(const auto& change:parsed)if(change.kind==1&&change.op){const auto active=s.activeIntents.find(change.id);if(active!=s.activeIntents.end()&&active->second.actionBinding){const auto& h=active->second.actionBinding->actual;if(change.x!=h[12]||change.z!=h[13])return 0;}}
  if(s.executionEnabled)for(const auto& change:parsed){
    if(change.kind!=1||!change.op)continue;
    const auto active=s.activeIntents.find(change.id);
    if(active==s.activeIntents.end()||active->second.state!=PlanningState::RouteActive)continue;
    const auto& route=s.routeSlots[active->second.slot];if(!route.reserved||!route.hasExecution)continue;
    if(change.x!=route.executionPose[0]||change.z!=route.executionPose[1]||
       change.target&&route.executionPose[6]!=1)return 0;
  }
  std::unordered_map<uint64_t,int> touchedTargetKinds;
  for(const Change& change:parsed){
    if(change.kind==2)touchedTargetKinds[change.id]=change.op?int(change.center):0;
    if((change.kind!=4&&change.kind!=5&&change.kind!=6)||!change.op)continue;
    const auto pending=touchedTargetKinds.find(change.id);
    const int current=pending!=touchedTargetKinds.end()?pending->second:
      s.targets.count(change.id)?s.targets.at(change.id).kind:0;
    if(change.kind==4&&current!=int(change.center))return 0;
    if(change.kind==5&&current!=1&&current!=2)return 0;
    if(change.kind==6&&current!=4)return 0;
  }
  // An unassigned crop job created by this tick owns no body or geometry.
  // Attribute only append batches at the reserved substep to Shield expiry.
  auto& barrier=s.barrierProposal;
  auto& shield=barrier.workdayShield;
  const bool shelteredCropTasks=shield&&!shield->idle&&s.effectiveTime==shield->end&&s.clockThrough==barrier.at&&
    (shield->strike?(protectedStrikeExpiryCurrent(s,shield->strike,shield->shield,shield->end)||
      (shield->end>=shield->strike->header[16]&&protectedStrikeExpiryCompleted(s,*shield))):s.activeIntents.empty())&&!parsed.empty()&&std::all_of(parsed.begin(),parsed.end(),[&](const Change& change){
      if(change.kind!=3||!change.op||change.assigned||change.x>1||s.tasks.count(change.id))return false;
      const auto crop=s.targets.find(change.target),center=s.targets.find(change.center);
      return crop!=s.targets.end()&&crop->second.active&&(crop->second.kind==1||crop->second.kind==2)&&
        center!=s.targets.end()&&center->second.active&&center->second.kind==4;
    });
  bool planningChange=false,damageChange=false,cropChange=false,cropRemoved=false,
    centerChange=false,wallChange=false;
  std::unordered_set<uint64_t> invalidPlantCenters;
  for(const Change& change:parsed){
    const auto prior=s.targets.find(change.id);
    if(change.kind==2&&prior!=s.targets.end()&&prior->second.kind==4&&
       (!change.op||change.center!=4||prior->second.x!=change.x||
        prior->second.z!=change.z||prior->second.yaw!=change.created||
        prior->second.shape!=change.rank||prior->second.active!=change.flag))
      invalidPlantCenters.insert(change.id);
    if(change.kind==6&&prior!=s.targets.end()&&prior->second.kind==4&&
       (!change.op||!prior->second.serviceKnown||
        prior->second.serviceX!=change.x||prior->second.serviceZ!=change.z))
      invalidPlantCenters.insert(change.id);
    if(change.kind==4&&prior!=s.targets.end()&&prior->second.kind==4&&
       (!change.op||change.assigned!=0))
      invalidPlantCenters.insert(change.id);
    if(change.kind==2||change.kind==4)damageChange=true;
    if(change.kind==2&&
       (change.op&&change.center==3||
        s.targets.count(change.id)&&s.targets.at(change.id).kind==3))
      wallChange=true;
    if(change.kind==4&&s.targets.count(change.id)&&
       s.targets.at(change.id).kind==3&&
       (!change.op||!s.targets.at(change.id).damageKnown||
        s.targets.at(change.id).status!=int(change.assigned)))
      wallChange=true;
    if(change.kind==5||change.kind==2&&
      (change.op&&change.center<=2||
       s.targets.count(change.id)&&s.targets.at(change.id).kind>=1&&
       s.targets.at(change.id).kind<=2))cropChange=true;
    if(change.kind==2&&s.targets.count(change.id)&&
       s.targets.at(change.id).active&&
       (s.targets.at(change.id).kind==1||s.targets.at(change.id).kind==2)&&
       (!change.op||!change.flag||
        s.targets.at(change.id).x!=change.x||s.targets.at(change.id).z!=change.z))cropRemoved=true;
    if(change.kind==6||change.kind==2&&
      (change.op&&change.center==4||
       s.targets.count(change.id)&&s.targets.at(change.id).kind==4))centerChange=true;
    if(change.kind==5||change.kind==6)continue;
    if(change.kind!=4){planningChange=true;continue;}
    if(!change.op){planningChange=true;continue;}
    const auto found=s.targets.find(change.id);
    if(found!=s.targets.end()&&found->second.damageKnown&&
       found->second.status!=int(change.assigned))planningChange=true;
  }
  if(wallChange)s.wallRevision++;
  // One hit can destroy several targets. Retain all affected bodies
  // before replanning around them, or one stop invalidates a peer's
  // route just before that route is cancelled by the same hit.
  const bool batchStops=!s.drainingStops&&(!cropLossWaits.empty()||!s.waveApproachCuts.empty());
  if(batchStops)s.drainingStops=true;
  for(const Change& change:parsed){
    if(change.kind==2||change.kind==5)s.cropProtection.erase(change.id);
    invalidateDependents(s,change);
    if(change.cropLoss){
      const auto actor=change.cropLoss->actor;
      retainAnimalWait(s,actor,cropLossWaits.at(actor));
    }
#ifdef WILD_DECLARATIVE_ATTACK
    if(change.kind==2||change.kind==5){
#ifdef WILD_DECLARATIVE_STATS
      s.attackWakeEvents++;
#endif
      for(auto& [actor,declaration]:s.attackDeclarations){
#ifdef WILD_DECLARATIVE_STATS
        s.attackWakeVisits++;
#endif
        if(!s.activeIntents.count(actor)){
#ifdef WILD_DECLARATIVE_STATS
          s.attackWakeIdle++;if(!declaration.dirty)s.attackWakeTransitions++;
#endif
          declaration.dirty=true;
        }
      }
    }
#endif
    if(!change.op){
      if(change.kind==1){const auto worker=s.workers.find(change.id);
        if(worker!=s.workers.end()&&worker->second.bodyBound)s.gateBodyActors.erase(worker->second.body);s.workers.erase(change.id);}
      else if(change.kind==2){
        const auto found=s.targets.find(change.id);
        if(found!=s.targets.end()){
          removeDamage(s,found->second);removeCropCell(s,found->second);
          s.targets.erase(found);
        }
      }else if(change.kind==3)s.tasks.erase(change.id);
      else if(const auto found=s.targets.find(change.id);found!=s.targets.end()){
        removeDamage(s,found->second);found->second.damageKnown=false;
      }
    }else if(change.kind==1){
      Worker next{change.id,change.center,change.x,change.z,change.flag,change.target!=0,change.rank};
      if(const auto old=s.workers.find(change.id);old!=s.workers.end()){
        next.bodyBound=old->second.bodyBound;next.body=old->second.body;
        if(!next.eligible&&!next.actionActive&&!next.bodyBound&&!next.body&&next.x==old->second.x&&next.z==old->second.z&&next.center==old->second.center){
          next.inactiveSequence=old->second.inactiveSequence;next.refuge=old->second.refuge;
        }}
      s.workers.insert_or_assign(change.id,next);
    }else if(change.kind==2){
      auto found=s.targets.find(change.id);
      if(found==s.targets.end()){
        auto inserted=s.targets.insert_or_assign(change.id,
          Target{change.id,change.x,change.z,change.flag,
            int(change.center),change.created,change.rank});
        if(int(change.center)==3)
          inserted.first->second.wallDepthScale=change.target?
            double(change.target)/100:1;
        if(change.center==0&&change.rank==1){
          inserted.first->second.crateKnown=true;
          inserted.first->second.crateSourcePlant=change.target;
        }
        addCropCell(s,inserted.first->second);
      }else{
        Target& target=found->second;
        removeDamage(s,target);removeCropCell(s,target);
        target.x=change.x;target.z=change.z;target.active=change.flag;
        target.kind=int(change.center);target.yaw=change.created;target.shape=change.rank;
        target.crateKnown=target.kind==0&&change.rank==1;
        target.crateSourcePlant=target.crateKnown?change.target:0;
        if(target.kind==3)target.wallDepthScale=change.target?
          double(change.target)/100:1;
        addDamage(s,target);addCropCell(s,target);
      }
    }else if(change.kind==4){
      const auto found=s.targets.find(change.id);
      if(found==s.targets.end()||found->second.kind!=int(change.center))continue;
      Target& target=found->second;
      removeDamage(s,target);
      target.hp=change.x;target.maxHp=change.z;target.status=int(change.assigned);
      target.material=int(change.target);target.damageKnown=true;
      addDamage(s,target);
    }else if(change.kind==5){
      const auto found=s.targets.find(change.id);
      if(found==s.targets.end()||found->second.kind>2)continue;
      found->second.cropSpecies=int(change.center);
      found->second.cropValue=change.x;
    }else if(change.kind==6){
      const auto found=s.targets.find(change.id);
      if(found==s.targets.end()||found->second.kind!=4)continue;
      found->second.serviceX=change.x;
      found->second.serviceZ=change.z;
      found->second.serviceKnown=true;
    }else{
      s.tasks.insert_or_assign(change.id,Task{change.id,change.center,
        change.target,change.assigned,change.created,change.rank,int(change.x)});
    }
  }
  if(batchStops){
    s.drainingStops=false;
    drainStoppedReservations(s);
  }
  s.sequence++;
  if(damageChange)s.damageRevision++;
  if(cropChange){s.cropRevision++;s.cropGroupsDirty=true;}
  if(!invalidPlantCenters.empty()){
    for(auto it=s.plantLeases.begin();it!=s.plantLeases.end();)
      if(invalidPlantCenters.count(it->second.center))it=s.plantLeases.erase(it);
      else ++it;
    centerChange=true;
  }
  if(cropRemoved||centerChange){s.plantSearches.clear();s.centerRevision++;}
  if(planningChange){s.entityRevision++;clearProposal(s);}
  if(shelteredCropTasks)shield->cropTaskBatches++;
  return 1;
}
double nav_intent_last_sequence(){return double(state().sequence);}
double nav_intent_entity_revision(){return double(state().entityRevision);}
double nav_intent_damage_revision(){return double(state().damageRevision);}
double nav_intent_crop_revision(){return double(state().cropRevision);}
double nav_intent_topology_revision(){return double(lazy_route_revision());}
int nav_intent_worker_count(){return int(state().workers.size());}
int nav_intent_target_count(){return int(state().targets.size());}
int nav_intent_task_count(){return int(state().tasks.size());}
// Reconstruct only logical assignments after a saved game has projected its
// confirmed workers, targets and tasks. Route handles belong to the new
// session and are generated afterwards from current physical positions.
int nav_intent_restore_assigned_tasks(){
  IntentState& s=state();
  if(!s.reservedBodies.empty())return -3;
  if(!s.activeIntents.empty()||s.proposalOpen)return -1;
  std::vector<const Task*> assigned;
  assigned.reserve(s.tasks.size());
  std::unordered_set<uint64_t> actors;
  for(const auto& item:s.tasks){
    const Task& task=item.second;
    if(!task.assigned)continue;
    const auto worker=s.workers.find(task.assigned);
    const auto target=s.targets.find(task.target);
    if(worker==s.workers.end()||target==s.targets.end()||
       !target->second.active||worker->second.center!=task.center||
       !actors.insert(task.assigned).second)return -2;
    assigned.push_back(&task);
  }
  std::sort(assigned.begin(),assigned.end(),[](const Task* a,const Task* b){
    return a->id<b->id;
  });
  for(const Task* task:assigned){
    const Worker& worker=s.workers.at(task->assigned);
    const PlanningState mode=worker.actionActive?
      PlanningState::ActionActive:PlanningState::NeedsPlan;
    ActiveIntent intent{worker.id,task->id,task->target,mode,0,0,
      lazy_route_revision()};
    intent.profile=lazy_selected_context();
    s.activeIntents.insert_or_assign(worker.id,intent);
    s.byTarget[task->target].insert(worker.id);
    s.byTask[task->id].insert(worker.id);
  }
  return int(assigned.size());
}
// Sorted incrementally as structure HP events arrive. Queries copy only the
// requested result rows; they never rescan live crops, walls or navigation.
int nav_intent_damaged_structures(int kind){
  IntentState& s=state();s.damagedResults.clear();
  if(kind!=3&&kind!=4)return -1;
  const auto& index=kind==3?s.damagedWalls:s.damagedCenters;
  s.damagedResults.reserve(index.size()*8);
  for(const DamageKey& key:index){
    const auto found=s.targets.find(key.id);
    if(found==s.targets.end())continue;
    const Target& target=found->second;
    s.damagedResults.insert(s.damagedResults.end(),{
      double(target.id),target.hp,target.maxHp,key.ratio,double(target.status),
      double(target.material),double(s.damageRevision),target.active?1.0:0.0});
  }
  return int(s.damagedResults.size()/8);
}
const double* nav_intent_damaged_ptr(){return state().damagedResults.data();}
// The selected Wild Engine animal profile owns the protection verdict. Clients
// combine verdicts across relevant species; -1 is never certified protected.
int nav_intent_crop_groups(float radius){
  IntentState& s=state();rebuildCropGroups(s);
  s.cropGroupRows.clear();s.cropGroupMembers.clear();
  s.cropGroupRows.reserve(s.cropGroups.size()*12);
  const int profile=lazy_selected_context();
  if(profile<0||profile>=6)return -1;
  const uint32_t revision=lazy_route_revision();
  for(CropGroup& group:s.cropGroups){
    auto status=group.protection.find(profile);
    if(status==group.protection.end()||!status->second.valid||
       status->second.topology!=revision||status->second.radius!=radius){
      bool open=false,unknown=false;
      for(uint64_t id:group.crops){
        CropProtectionStatus& crop=s.cropProtection[id][profile];
        if(!crop.valid||crop.topology!=revision||crop.radius!=radius){
          crop={revision,radius,cropProtection(s.targets.at(id),radius),true};
        }
        open|=crop.result==0;unknown|=crop.result<0;
      }
      const int result=open?0:unknown?-1:1;
      status=group.protection.insert_or_assign(profile,
        CropProtectionStatus{revision,radius,result,true}).first;
    }
    const size_t offset=s.cropGroupMembers.size();
    for(uint64_t id:group.crops)s.cropGroupMembers.push_back(double(id));
    s.cropGroupRows.insert(s.cropGroupRows.end(),{double(group.id),group.value,
      group.x,group.z,group.minX,group.minZ,group.maxX,group.maxZ,
      double(status->second.result),double(offset),double(group.crops.size()),
      double(s.cropRevision)});
  }
  return int(s.cropGroups.size());
}
const double* nav_intent_crop_groups_ptr(){return state().cropGroupRows.data();}
const double* nav_intent_crop_members_ptr(){return state().cropGroupMembers.data();}

// A nearest-first lattice search over the currently resident farm window.
// The heap and visited cells persist across bounded calls. All geometry and
// bidirectional routes are checked by the authoritative native world.
int nav_intent_find_planting_site(double centerId,double minX,double minZ,
    double maxX,double maxZ,int budget,int reserve){
  IntentState& s=state();s.plantResult.fill(0);
  if(!integer(centerId)||!coordinate(minX)||!coordinate(minZ)||
     !coordinate(maxX)||!coordinate(maxZ)||minX>maxX||minZ>maxZ||
     budget<1||budget>4096||(reserve!=0&&reserve!=1))return -2;
  const uint64_t id=uint64_t(centerId);
  const auto found=s.targets.find(id);
  if(found==s.targets.end()||found->second.kind!=4||
     !found->second.active||!found->second.serviceKnown||
     !found->second.damageKnown||found->second.status!=0)return -2;
  const Target& center=found->second;
  const uint32_t revision=lazy_route_revision();
  for(auto it=s.plantLeases.begin();it!=s.plantLeases.end();)
    if(it->second.topology!=revision)it=s.plantLeases.erase(it);
    else ++it;
  PlantSearch& search=s.plantSearches[id];
  if(search.visited.empty()||search.topology!=revision||
     search.centerRevision!=s.centerRevision||
     search.minX!=minX||search.minZ!=minZ||
     search.maxX!=maxX||search.maxZ!=maxZ){
    search=PlantSearch{};
    search.minX=minX;search.minZ=minZ;search.maxX=maxX;search.maxZ=maxZ;
    search.topology=revision;search.centerRevision=s.centerRevision;
    const int loX=int(std::ceil(minX/1.5)),hiX=int(std::floor(maxX/1.5));
    const int loZ=int(std::ceil(minZ/1.5)),hiZ=int(std::floor(maxZ/1.5));
    if(loX>hiX||loZ>hiZ){s.plantResult[0]=0;return 0;}
    // Workers enter and leave through the service point. Ordering sites from
    // the building centroid can seed the far side first despite valid routes.
    const int sx=std::clamp(int(std::round(center.serviceX/1.5)),loX,hiX);
    const int sz=std::clamp(int(std::round(center.serviceZ/1.5)),loZ,hiZ);
    const double dx=sx*1.5-center.serviceX,dz=sz*1.5-center.serviceZ;
    search.pending.push({sx,sz,dx*dx+dz*dz});
    search.visited.insert(cropCell(sx,sz));
  }
  const int loX=int(std::ceil(minX/1.5)),hiX=int(std::floor(maxX/1.5));
  const int loZ=int(std::ceil(minZ/1.5)),hiZ=int(std::floor(maxZ/1.5));
  int examined=0;
  auto enqueue=[&](int x,int z){
    if(x<loX||x>hiX||z<loZ||z>hiZ)return;
    if(!search.visited.insert(cropCell(x,z)).second)return;
    const double dx=x*1.5-center.serviceX,dz=z*1.5-center.serviceZ;
    search.pending.push({x,z,dx*dx+dz*dz});
  };
  while(examined<budget&&!search.pending.empty()){
    const PlantCandidate candidate=search.pending.top();search.pending.pop();
    enqueue(candidate.x-1,candidate.z);enqueue(candidate.x+1,candidate.z);
    enqueue(candidate.x,candidate.z-1);enqueue(candidate.x,candidate.z+1);
    examined++;
    const double x=candidate.x*1.5,z=candidate.z*1.5;
    if(cropOccupied(s,x,z))continue;
    const int placement=spatial_crop_placement_valid(float(x),float(z));
    if(placement<0){
      search.pending.push(candidate);
      s.plantResult={-1,x,z,0,double(examined),double(s.cropRevision),
        double(revision),1};
      return -1;
    }
    if(!placement)continue;
    search.validTerrain++;
    const int outward=spatial_world_route_cached(float(center.serviceX),
      float(center.serviceZ),float(x),float(z));
    if(outward<0){
      search.pending.push(candidate);
      s.plantResult={-1,x,z,0,double(examined),double(s.cropRevision),
        double(revision),2};
      return -1;
    }
    if(!outward){search.blockedPaths++;continue;}
    const int returning=spatial_world_route_cached(float(x),float(z),
      float(center.serviceX),float(center.serviceZ));
    if(returning<0){
      search.pending.push(candidate);
      s.plantResult={-1,x,z,0,double(examined),double(s.cropRevision),
        double(revision),3};
      return -1;
    }
    if(!returning){search.blockedPaths++;continue;}
    uint64_t lease=0;
    if(reserve){
      lease=s.nextPlantLease++;
      s.plantLeases.emplace(lease,PlantLease{id,x,z,revision});
    }else search.pending.push(candidate);
    s.plantResult={1,x,z,double(lease),double(examined),double(s.cropRevision),
      double(revision),0};
    return 1;
  }
  const int status=search.pending.empty()?(search.validTerrain&&search.blockedPaths?3:0):2;
  s.plantResult={double(status),0,0,0,double(examined),double(s.cropRevision),
    double(revision),double(search.blockedPaths)};
  return status;
}
const double* nav_intent_planting_site_ptr(){return state().plantResult.data();}
int nav_intent_release_planting_site(double reservationId,int committed){
  if(!integer(reservationId)||(committed!=0&&committed!=1))return 0;
  IntentState& s=state();
  const auto found=s.plantLeases.find(uint64_t(reservationId));
  if(found==s.plantLeases.end())return 0;
  const uint64_t center=found->second.center;
  s.plantLeases.erase(found);
  if(!committed)s.plantSearches.erase(center);
  return 1;
}

// All eligible direct tasks are planned together in global FIFO order. Rows:
// task ID, worker ID, status (0 no candidate, 1 found, 2 blocked, 3 unknown),
// point offset, point count, unknown cause, approach X/Z. No lease changes until commit.
static int planTasks(const std::unordered_map<uint64_t,uint64_t>& owners,
                     const std::vector<wild::spatial::WorkerGate>& gates={},double radius=0){
  IntentState& s=state();
  s.results.clear();s.routes.clear();s.proposals.clear();
  s.routeQueries=0;s.candidates=0;s.proposalOpen=true;
  s.plannedEntityRevision=s.entityRevision;
  s.plannedProfile=lazy_selected_context();
  std::vector<const Task*> tasks;
  tasks.reserve(s.tasks.size());
  for(const auto& item:s.tasks)if(!item.second.assigned)tasks.push_back(&item.second);
  std::sort(tasks.begin(),tasks.end(),[](const Task* a,const Task* b){
    if(a->created!=b->created)return a->created<b->created;
    if(a->rank!=b->rank)return a->rank<b->rank;
    return a->id<b->id;
  });
  std::unordered_set<uint64_t> reserved;
  std::unordered_set<uint64_t> committed;
  for(const auto& item:owners)if(!committed.insert(item.second).second){clearProposal(s);return -2;}
  std::vector<const Worker*> workers;
  for(const Task* task:tasks){
    const auto targetIt=s.targets.find(task->target);
    if(targetIt==s.targets.end()||!targetIt->second.active)continue;
    const Target& target=targetIt->second;
    if(task->kind==1&&(target.kind!=1&&target.kind!=2)||
       task->kind==2&&(target.kind!=3&&target.kind!=4)){
      s.results.clear();s.routes.clear();clearProposal(s);return -2;
    }
    const size_t at=s.results.size();
    s.results.insert(s.results.end(),{double(task->id),0,0,0,0,0,0,0});
    workers.clear();
    const auto owner=owners.find(task->id);
    for(const auto& item:s.workers){
      const Worker& worker=item.second;
      if(!owners.empty()&&(owner!=owners.end()?worker.id!=owner->second:committed.count(worker.id)!=0))continue;
      if(worker.eligible&&worker.center==task->center&&!reserved.count(worker.id))
        workers.push_back(&worker);
    }
    std::sort(workers.begin(),workers.end(),[&](const Worker* a,const Worker* b){
      const double da=std::hypot(a->x-target.x,a->z-target.z);
      const double db=std::hypot(b->x-target.x,b->z-target.z);
      if(da!=db)return da<db;
      if(a->rank!=b->rank)return a->rank<b->rank;
      return a->id<b->id;
    });
    bool unknown=false;int unknownReason=0;
    for(const Worker* worker:workers){
      s.candidates++;s.planningCallsByActor[worker->id]++;
      const ServiceRoute route=findServiceRoute(*worker,target,task->kind,gates,radius);
      s.routeQueries+=route.queries;
      unknown|=route.unknown;
      if(route.unknown)unknownReason=route.unknownReason;
      if(!route.points.empty()){
        s.results[at+1]=double(worker->id);s.results[at+2]=1;
        s.results[at+3]=double(s.routes.size()/2);
        s.results[at+4]=double(route.points.size()/2);
        s.results[at+6]=route.approach.x;s.results[at+7]=route.approach.z;
        s.routes.insert(s.routes.end(),route.points.begin(),route.points.end());
        s.proposals.push_back({task->id,worker->id});reserved.insert(worker->id);
      }
      if(s.results[at+2]==1)break;
    }
    if(s.results[at+2]!=1){
      s.results[at+2]=unknown?3:workers.empty()?0:2;
      s.results[at+5]=unknown?unknownReason:0;
    }
  }
  // Route queries may materialize sectors. Bind the proposal to the resulting
  // graph revision, so only subsequent topology changes invalidate its lease.
  s.plannedGraphRevision=lazy_route_revision();
  return int(s.results.size()/resultWidth);
}
int nav_intent_plan_tasks(){return planTasks({});}
const double* nav_intent_results_ptr(){return state().results.data();}
const float* nav_intent_routes_ptr(){return state().routes.data();}
int nav_intent_route_point_count(){return int(state().routes.size()/2);}
double nav_intent_route_queries(){return double(state().routeQueries);}
double nav_intent_candidate_count(){return double(state().candidates);}
int nav_intent_discard(){clearProposal(state());return 1;}
// A proposal is stale after any entity delta, topology/portal/sector mutation
// or movement-profile change. JS commits the same assignments only on success.
static int commitTaskProposal(bool pendingResources){
  IntentState& s=state();
  if(!s.proposalOpen||s.plannedEntityRevision!=s.entityRevision||
    s.plannedGraphRevision!=lazy_route_revision()||
    s.plannedProfile!=lazy_selected_context()){clearProposal(s);return 0;}
  for(const auto& [taskId,workerId]:s.proposals){
    const auto task=s.tasks.find(taskId);
    const auto worker=s.workers.find(workerId);
    if(task==s.tasks.end()||worker==s.workers.end()||task->second.assigned||
      !worker->second.eligible){clearProposal(s);return 0;}
    const auto old=s.activeIntents.find(workerId);if(old!=s.activeIntents.end()&&old->second.farmArrivalRequest&&(!pendingResources||!nativeFarmArrivalRequestCurrent(s,old->second))){clearProposal(s);return 0;}if(old!=s.activeIntents.end()&&old->second.strollRequest&&(!pendingResources||!nativeIdleStrollRequestCurrent(s,old->second))){clearProposal(s);return 0;}if(old!=s.activeIntents.end()&&old->second.settlementBinding&&(!pendingResources||!nativeSettlementBodyCurrent(s,old->second))){clearProposal(s);return 0;}
    if(old!=s.activeIntents.end()&&old->second.initialIdleRequest&&(!pendingResources||!nativeInitialIdleRequestCurrent(s,old->second))){clearProposal(s);return 0;}
    if(old!=s.activeIntents.end()&&old->second.initialIdleBodyBinding&&(!pendingResources||!nativeInitialIdleBodyCurrent(s,old->second))){clearProposal(s);return 0;}
    const auto* ownedRoute=old!=s.activeIntents.end()&&old->second.slot<s.routeSlots.size()&&s.routeSlots[old->second.slot].active&&s.routeSlots[old->second.slot].actor==workerId&&s.routeSlots[old->second.slot].generation==old->second.generation?&s.routeSlots[old->second.slot]:nullptr;
    if(ownedRoute&&ownedRoute->idleStrollBinding&&(!pendingResources||old->second.profile!=lazy_selected_context()||!nativeHeldIdleStrollBodyCurrent(s,old->second,old->second.assignmentSequence,old->second.generation))){clearProposal(s);return 0;}
    // Farm keeps its physical endpoint through the unpublished Task request.
    // A completed23 needs no artificial24 suspension. Geometric arrival alone
    // cannot end a remaining native turn: require the actual terminal boundary.
    if(ownedRoute&&ownedRoute->farmArrivalBinding){
      const bool arrived=nativeCompletedFarmArrivalBodyCurrent(s,old->second);
      if(!pendingResources||old->second.profile!=lazy_selected_context()||!nativeHeldFarmArrivalBodyCurrent(s,old->second)&&!arrived){clearProposal(s);return 0;}
    }
    // A moved stationary body retains its actual cycle through the pending
    // task request. Only prepared TaskStart may acquire its next trajectory.
    if(old!=s.activeIntents.end()&&old->second.idleCycle&&(!pendingResources||!nativeIdleCycleCurrent(s,old->second))){clearProposal(s);return 0;}
  }
  for(const auto& [taskId,workerId]:s.proposals){
    s.tasks.at(taskId).assigned=workerId;s.workers.at(workerId).eligible=false;
    size_t at=0;
    while(at<s.results.size()&&s.results[at]!=double(taskId))at+=resultWidth;
    if(at==s.results.size())continue;
    if(at+4>=s.results.size()||s.results[at+2]!=1)continue;
    const size_t offset=size_t(s.results[at+3])*2;
    const size_t count=size_t(s.results[at+4])*2;
    if(offset+count>s.routes.size())continue;
    const auto existing=s.activeIntents.find(workerId);
    // The same pose-only transfer also retains a pending farm arrival. No
    // Idle/route history is fabricated; only prepared TaskStart may move it.
    const auto* ownedRoute=existing!=s.activeIntents.end()&&existing->second.slot<s.routeSlots.size()&&s.routeSlots[existing->second.slot].active&&s.routeSlots[existing->second.slot].actor==workerId&&s.routeSlots[existing->second.slot].generation==existing->second.generation?&s.routeSlots[existing->second.slot]:nullptr;
    const auto heldIdle=existing!=s.activeIntents.end()&&existing->second.farmArrivalRequest?std::static_pointer_cast<const NativeWorkerPoseResourceRequest>(existing->second.farmArrivalRequest):existing!=s.activeIntents.end()&&existing->second.strollRequest?std::static_pointer_cast<const NativeWorkerPoseResourceRequest>(existing->second.strollRequest):ownedRoute&&(ownedRoute->idleStrollBinding||ownedRoute->farmArrivalBinding)?captureHeldWorkerTaskSource(s,existing->second):nullptr;
    const auto stationary=existing!=s.activeIntents.end()?existing->second.settlementBinding:nullptr;
    const auto initialIdleBody=existing!=s.activeIntents.end()?existing->second.initialIdleBodyBinding:nullptr;
    const auto cycle=existing!=s.activeIntents.end()?existing->second.idleCycle:nullptr;
    if(existing!=s.activeIntents.end()){
      if(heldIdle)releaseIntent(s,workerId,PlanningState::Cancelled,false);
      else if(!stationary&&!initialIdleBody&&!cycle)releaseIntent(s,workerId,PlanningState::Cancelled);
      else {auto owners=s.byTarget.find(existing->second.target);if(owners!=s.byTarget.end()){owners->second.erase(workerId);if(owners->second.empty())s.byTarget.erase(owners);}clearRouteDependencies(s,existing->second);}
    }
    uint32_t slot=uint32_t(s.routeSlots.size());
    for(uint32_t i=0;i<s.routeSlots.size();i++)if(!s.routeSlots[i].active){slot=i;break;}
    if(slot==s.routeSlots.size())s.routeSlots.emplace_back();
    RouteSlot& route=s.routeSlots[slot];
    route.points.assign(s.routes.begin()+offset,s.routes.begin()+offset+count);
    route.actor=workerId;route.originX=s.workers.at(workerId).x;route.originZ=s.workers.at(workerId).z;
    route.active=true;route.pendingResources=pendingResources;route.generation++;
    if(!route.generation)route.generation=1;
    ActiveIntent intent{workerId,taskId,s.tasks.at(taskId).target,
      pendingResources?PlanningState::AwaitingResources:PlanningState::RouteActive,slot,route.generation,lazy_route_revision()};
    intent.requiresResources=pendingResources;intent.profile=lazy_selected_context();intent.settlementBinding=stationary;intent.initialIdleBodyBinding=initialIdleBody;intent.idleCycle=cycle;intent.heldIdleTaskSource=heldIdle;
    // The completed moving source still needs its exact revocation in this
    // same request event; a previously suspended source was already revoked.
    if(heldIdle&&existing!=s.activeIntents.end()){intent.revokedSlot=existing->second.revokedSlot;intent.revokedGeneration=existing->second.revokedGeneration;}
    s.activeIntents.insert_or_assign(workerId,intent);
    s.byTarget[intent.target].insert(workerId);
    s.byTask[intent.task].insert(workerId);
    emitIntentChange(s,s.activeIntents.at(workerId));
  }
  if(!s.proposals.empty())s.entityRevision++;
  const int committed=int(s.proposals.size());clearProposal(s);return committed;
}
int nav_intent_commit(){return commitTaskProposal(false);}
// Claim the SAME global task batch without issuing an executable route.
// The allocated slot is the sole native draft; no second route registry.
EMSCRIPTEN_KEEPALIVE int nav_intent_commit_resource_requests(){return commitTaskProposal(true);}
#include "spatial-task-resource-requests.inc"
// Drain only changes caused by confirmed events or a committed task batch.
// Ordinary movement and ticks do not invoke the planner or emit rows.
EMSCRIPTEN_KEEPALIVE int nav_intent_protocol_version(){return intentProtocolVersion;}
int nav_intent_route_points(double,double,double);
int nav_intent_route_timing(double,double,double);
#include "spatial-gate-api.inc"
EMSCRIPTEN_KEEPALIVE int nav_intent_change_width(){return intentChangeWidth;}
EMSCRIPTEN_KEEPALIVE uint32_t nav_intent_session(){return state().session;}
EMSCRIPTEN_KEEPALIVE double nav_intent_transition_sequence(){return double(state().intentSequence);}
EMSCRIPTEN_KEEPALIVE double nav_intent_effective_time(){return state().effectiveTime;}
#include "spatial-causal-clock-api.inc"
// A structural bootstrap/recovery read, not another route registry or planner.
// Rows: actor, session, slot, generation, original assignment sequence/time.
// Reading this does not drain the ordered changes needed by the legacy mover.
EMSCRIPTEN_KEEPALIVE int nav_intent_control_snapshot(){
  IntentState& s=state();s.controlSnapshot.clear();
  std::vector<uint64_t> actors;
  for(const auto& [actor,intent]:s.activeIntents){
    if(intent.state!=PlanningState::RouteActive)continue;
    if(!intent.generation||intent.slot>=s.routeSlots.size()||
       !s.routeSlots[intent.slot].active||
       s.routeSlots[intent.slot].generation!=intent.generation||
       !intent.assignmentSequence)return -1;
    actors.push_back(actor);
  }
  std::sort(actors.begin(),actors.end());
  for(uint64_t actor:actors){
    const ActiveIntent& intent=s.activeIntents.at(actor);
    s.controlSnapshot.insert(s.controlSnapshot.end(),{double(actor),double(s.session),
      double(intent.slot),double(intent.generation),double(intent.assignmentSequence),
      intent.assignedAt});
  }
  return int(actors.size());
}
EMSCRIPTEN_KEEPALIVE const double* nav_intent_control_snapshot_ptr(){return state().controlSnapshot.data();}
EMSCRIPTEN_KEEPALIVE double nav_intent_route_validation_count(){return double(state().routeValidations);}
EMSCRIPTEN_KEEPALIVE double nav_intent_route_validation_segments(){return double(state().routeValidationSegments);}
EMSCRIPTEN_KEEPALIVE double nav_intent_reconcile_candidate_count(){return double(state().reconcileCandidates);}
// The simulation supplies its clock at the command/event boundary, never at
// graphical preparation/drain time. A restore starts a new native session.
EMSCRIPTEN_KEEPALIVE int nav_intent_set_time(double elapsed){
  IntentState& s=state();
  if(!std::isfinite(elapsed)||elapsed<s.effectiveTime)return 0;
  if(elapsed!=s.effectiveTime&&(s.causalClock||s.executionEnabled||!s.coldAnimalBodies.empty()))return 0;
  if(elapsed!=s.effectiveTime&&!gateStaticProofCurrent(s))return 0;
  s.effectiveTime=elapsed;return 1;
}
int nav_intent_change_count(){return int(state().intentChanges.size()/intentChangeWidth);}
const double* nav_intent_change_ptr(){return state().intentChanges.data();}
void nav_intent_clear_changes(){state().intentChanges.clear();}
double nav_intent_invalidation_count(){return double(state().invalidations);}
double nav_intent_actor_planning_calls(double actorId){
  if(!integer(actorId))return 0;
  const auto found=state().planningCallsByActor.find(uint64_t(actorId));
  return found==state().planningCallsByActor.end()?0:double(found->second);
}
int nav_intent_retire_actor(double actorId){
  if(!integer(actorId))return 0;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
#ifdef WILD_DECLARATIVE_ATTACK
  clearAttackDeadline(s,actor);s.attackDeclarations.erase(actor);
#endif
  const auto active=s.activeIntents.find(actor);
  if(active!=s.activeIntents.end()){
    // The caller has already removed this actor from the confirmed game.
    // Retirement must revoke a published route; a late graphical load may
    // retain this actor's handle. Keep this transition in the same ordered log.
    releaseIntent(s,actor,PlanningState::Cancelled);
    s.activeIntents.erase(actor);
  }
  s.planningCallsByActor.erase(actor);
  return 1;
}
// A read-only fingerprint of the route just stopped on the existing slot.
// No event-history lookup or retained registry of old assignments is needed.
EMSCRIPTEN_KEEPALIVE int nav_intent_stopped_route_matches(double actor,double session,double slot,double generation,double assignment,double body,double expectedState,double at){
  const auto& s=state();if(!integer(actor)||!integer(session)||!integer(slot,true)||slot>double(UINT32_MAX)||!integer(generation)||generation>double(UINT32_MAX)||!integer(assignment)||!integer(body)||!std::isfinite(at)||at<0||session!=double(s.session)||slot>=s.routeSlots.size()||(expectedState!=0&&expectedState!=4))return 0;
  const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return 0;const auto& intent=found->second;const auto& route=s.routeSlots[size_t(slot)];
  if(double(intent.state)!=expectedState||double(intent.assignmentSequence)!=assignment||route.actor!=uint64_t(actor)||route.reservationBody!=uint64_t(body))return 0;
  if(expectedState==4){uint32_t next=uint32_t(generation)+1;if(!next)next=1;return intentHasSuspendedRoute(s,intent)&&intent.slot==uint32_t(slot)&&route.generation==next&&route.suspendedAt==at;}
  return !route.active&&!route.suspended&&!intent.generation&&route.generation==uint32_t(uint32_t(generation)+1);
}
int nav_intent_actor(double actorId){
  IntentState& s=state();s.intentResult.fill(0);
  if(!integer(actorId))return 0;
  const auto found=s.activeIntents.find(uint64_t(actorId));
  if(found==s.activeIntents.end())return 0;
  const ActiveIntent& intent=found->second;
  s.intentResult={double(intent.actor),double(int(intent.state)),
    double(intent.task),double(intent.target),double(s.session),
    intent.state==PlanningState::RouteActive?double(intent.slot):0,
    intent.state==PlanningState::RouteActive?double(intent.generation):0,double(intent.topology),
    double(s.entityRevision),double(lazy_route_revision())};
  return 1;
}
const double* nav_intent_actor_ptr(){return state().intentResult.data();}
int nav_intent_route_points(double session,double slot,double generation){
  const IntentState& s=state();
  if(!integer(session)||!integer(slot,true)||!integer(generation)||
    session!=double(s.session)||slot>=s.routeSlots.size()||
    generation>double(UINT32_MAX))return -1;
  const RouteSlot& route=s.routeSlots[size_t(slot)];
  return route.active&&!route.suspended&&!route.pendingResources&&route.generation==uint32_t(generation)?
    int(route.points.size()/2):-1;
}
const float* nav_intent_route_ptr(double session,double slot,double generation){
  const IntentState& s=state();
  if(!integer(session)||session!=double(s.session)||!integer(slot,true)||
     slot>=s.routeSlots.size()||!integer(generation)||
     generation>double(UINT32_MAX))return nullptr;
  const RouteSlot& route=s.routeSlots[size_t(slot)];
  return route.active&&!route.suspended&&!route.pendingResources&&route.generation==uint32_t(generation)?
    route.points.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_timing(double session,double slot,double generation){
  IntentState& s=state();s.timingResult.fill(0);
  if(nav_intent_route_points(session,slot,generation)<0)return -1;
  const RouteSlot& route=s.routeSlots[size_t(slot)];
  if(!route.timingMode)return 0;
  const auto intent=s.activeIntents.find(route.actor);
  if(intent==s.activeIntents.end()||intent->second.slot!=uint32_t(slot)||
     intent->second.generation!=uint32_t(generation))return -1;
  const double distance=route.distances.empty()?0:route.distances.back();
  s.timingResult={1,double(route.actor),route.startTime,routeTimeAtDistance(route,distance),
    route.speed,route.radius,route.originX,route.originZ,distance,double(route.distances.size()),
    double(route.timingMode),double(intent->second.assignmentSequence),double(route.profile),session,slot,generation,
    route.runDistance,route.runSpeed,route.runBudget,double(route.motionFlags)};
  return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_intent_route_timing_ptr(){return state().timingResult.data();}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_hold_version(){return 1;}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_initial_hold(double session,double slot,double generation){
  auto& s=state();s.holdResult.fill(0);if(nav_intent_route_points(session,slot,generation)<0)return -1;
  const auto& route=s.routeSlots[size_t(slot)];if(!route.timingMode||!route.waitGate)return 0;
  s.holdResult={double(route.waitGate),route.startTime,route.departureTime};return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_intent_route_initial_hold_ptr(){return state().holdResult.data();}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_holds_version(){return 1;}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_gate_candidate(double session,double slot,double generation){
  if(nav_intent_route_points(session,slot,generation)<0)return -1;
  return state().routeSlots[size_t(slot)].gateCandidate?1:0;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_holds(double session,double slot,double generation){
  auto& s=state();s.routeHoldResult.clear();if(nav_intent_route_points(session,slot,generation)<0)return -1;
  const auto& route=s.routeSlots[size_t(slot)];if(!route.timingMode)return -1;
  for(const auto& hold:route.holds)s.routeHoldResult.insert(s.routeHoldResult.end(),{double(hold.gate),hold.distance,hold.from,hold.until});
  return int(route.holds.size());
}
EMSCRIPTEN_KEEPALIVE const double* nav_intent_route_holds_ptr(){return state().routeHoldResult.data();}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_time_knots(double session,double slot,double generation){
  auto& s=state();s.routeKnotResult.clear();if(nav_intent_route_points(session,slot,generation)<0)return -1;
  const auto& route=s.routeSlots[size_t(slot)];if(!route.timingMode)return -1;
  s.routeKnotResult.push_back(route.startTime);reservationKnots({&route},route.startTime,s.routeKnotResult);
  std::sort(s.routeKnotResult.begin(),s.routeKnotResult.end());
  s.routeKnotResult.erase(std::unique(s.routeKnotResult.begin(),s.routeKnotResult.end()),s.routeKnotResult.end());
  return int(s.routeKnotResult.size());
}
EMSCRIPTEN_KEEPALIVE const double* nav_intent_route_time_knots_ptr(){return state().routeKnotResult.data();}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_timing_width(){return 20;}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_sample_width(){return 18;}
EMSCRIPTEN_KEEPALIVE const double* nav_intent_route_distances_ptr(double session,double slot,double generation){
  const IntentState& s=state();
  if(nav_intent_route_points(session,slot,generation)<0)return nullptr;
  const RouteSlot& route=s.routeSlots[size_t(slot)];return route.timingMode?route.distances.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_sample(double session,double slot,double generation,double at){
  IntentState& s=state();s.sampleResult.fill(0);
  if(!std::isfinite(at)||at<0)return -3;
  if(nav_intent_route_points(session,slot,generation)<0)return -1;
  const RouteSlot& route=s.routeSlots[size_t(slot)];if(!route.timingMode)return 0;
  s.sampleResult=sampleRouteTiming(route,at);s.routeTimeSamples++;return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_intent_route_sample_ptr(){return state().sampleResult.data();}
EMSCRIPTEN_KEEPALIVE double nav_intent_route_time_samples(){return double(state().routeTimeSamples);}
EMSCRIPTEN_KEEPALIVE int nav_intent_timing_rejection(){return state().timingRejection;}

// Prepare the route already selected by any worker intention, not another route
// request. Policy facts are supplied only at this boundary; speed/phase rules
// and the entire timetable are native. A successful change revokes the old
// generation atomically; a failed proof leaves it untouched.
static int prepareActiveMotion(double session,double slot,
    double generation,double radius,int flags,double runBudget,bool inland){
  IntentState& s=state();s.timingRejection=0;
  if(nav_intent_route_points(session,slot,generation)<0)return -1;
  auto& old=s.routeSlots[size_t(slot)];
  const auto intent=s.activeIntents.find(old.actor);
  if(intent==s.activeIntents.end()||intent->second.slot!=uint32_t(slot)||
     intent->second.generation!=uint32_t(generation)||intent->second.state!=PlanningState::RouteActive||
     old.reserved||intent->second.routeCursor||old.points.empty()||
     s.effectiveTime!=intent->second.assignedAt)return -2;
  // Before native logical execution owns current position/budget, a late
  // upgrade must not restart an old route from its original position.
  const int mode=intent->second.animal?1:2;
  // Entering/retreat speed transitions are not yet represented by mode 1.
  if(mode==1&&old.timingMode!=1)return -2;
  double x=old.originX,z=old.originZ;
  const int previous=lazy_selected_context();
  if(previous!=intent->second.profile)spatial_select_nav_profile_index(intent->second.profile);
  RouteSlot candidate;candidate.points=old.points;
  const int result=prepareRouteTiming(candidate,intent->first,x,z,s.effectiveTime,radius,mode,flags,runBudget,false,false,inland&&mode==2);
  const uint32_t topology=lazy_route_revision();
  if(previous!=intent->second.profile)spatial_select_nav_profile_index(previous);
  recordTimingResult(s,result);if(result!=1)return -7;
  releaseRoute(s,intent->second);
  candidate.active=true;candidate.generation=old.generation+1;
  if(!candidate.generation)candidate.generation=1;
  old=std::move(candidate);
  auto& active=intent->second;active.slot=uint32_t(slot);active.generation=old.generation;
  active.routeStartX=float(x);active.routeStartZ=float(z);active.routeCursor=0;active.topology=topology;
  active.timingMode=mode;active.timingRadius=radius;active.motionFlags=flags;active.runBudget=runBudget;
  emitIntentChange(s,active);
  nav_intent_route_timing(session,slot,double(old.generation));return 1;
}

EMSCRIPTEN_KEEPALIVE int nav_intent_route_prepare_motion(double session,double slot,
    double generation,double radius,int flags,double runBudget){
  return prepareActiveMotion(session,slot,generation,radius,flags,runBudget,false);
}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_reserve(double session,double slot,double generation,double body){
  IntentState& s=state();s.reservationResult.fill(0);
  if(!integer(body,true)||nav_intent_route_points(session,slot,generation)<0)return -1;
  auto& route=s.routeSlots[size_t(slot)];
  const auto found=s.activeIntents.find(route.actor);
  if(!route.timingMode||route.gateCandidate||found==s.activeIntents.end()||found->second.state!=PlanningState::RouteActive||
     found->second.slot!=uint32_t(slot)||found->second.generation!=uint32_t(generation))return -2;
  if(route.reserved)return route.reservationBody==uint64_t(body)?1:-3;
  if(s.executionEnabled&&s.executionWorldStamp!=executionWorldStamp())return -2;
  if(route.startTime!=s.effectiveTime||route.points.empty()||found->second.routeCursor)return -2;
  const int previous=lazy_selected_context();
  if(previous!=route.profile)spatial_select_nav_profile_index(route.profile);
  const bool topology=found->second.topology==lazy_route_revision();
  if(previous!=route.profile)spatial_select_nav_profile_index(previous);
  if(!topology||route.staticProofStamp!=executionWorldStamp())return -2;
  SpatialBodyView physical;
  if(!spatialReadBody(uint64_t(body),physical)||physical.kind!=(found->second.animal?1:0)||!(physical.flags&1)||
     (found->second.animal&&(physical.flags&6))||
     (!found->second.animal&&bool(physical.flags&2)!=bool(route.motionFlags&32))||
     physical.x!=route.originX||physical.z!=route.originZ||
     physical.r!=route.radius||s.reservedBodies.count(uint64_t(body)))return -3;
  s.reservationChecks++;
  if(!reserveRouteClear(s,found->second,route,uint64_t(body),physical))return 0;
  route.reserved=true;route.reservationBody=uint64_t(body);
  s.reservedBodies.emplace(uint64_t(body),uint32_t(slot));
  s.residencyPinRevision++;
  if(s.executionEnabled){s.executionEvaluations++;projectExecutedPose(s,route,sampleRouteTiming(route,s.effectiveTime));}
  return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_intent_route_reservation_result_ptr(){return state().reservationResult.data();}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_reservation_count(){return int(state().reservedBodies.size());}
EMSCRIPTEN_KEEPALIVE double nav_intent_route_reservation_checks(){return double(state().reservationChecks);}
EMSCRIPTEN_KEEPALIVE double nav_intent_route_reservation_pairs(){return double(state().reservationPairs);}
EMSCRIPTEN_KEEPALIVE double nav_intent_route_reservation_body_checks(){return double(state().reservationBodyChecks);}
EMSCRIPTEN_KEEPALIVE double nav_intent_route_reservation_mutation_candidates(){return double(state().reservationMutationCandidates);}

EMSCRIPTEN_KEEPALIVE int nav_intent_execution_begin(){return beginRouteExecution(state());}
EMSCRIPTEN_KEEPALIVE int nav_intent_execution_advance(double at){return advanceRouteExecution(state(),at);}
EMSCRIPTEN_KEEPALIVE int nav_intent_execution_stop(){
  auto& s=state();const int count=int(s.reservedBodies.size());
  for(const auto& [body,slot]:s.reservedBodies)if(!executionBindingCoherent(s,body,slot))return -3;
  while(!s.reservedBodies.empty()){
    const auto actor=s.routeSlots[s.reservedBodies.begin()->second].actor;
    auto& intent=s.activeIntents.at(actor);releaseRoute(s,intent);
    intent.state=PlanningState::NeedsPlan;emitIntentChange(s,intent);s.invalidations++;
  }
  s.executionEnabled=false;return count;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_route_execution(double session,double slot,double generation){
  auto& s=state();s.executionResult.fill(0);
  if(nav_intent_route_points(session,slot,generation)<0)return -1;
  const auto& route=s.routeSlots[size_t(slot)];
  if(!s.executionEnabled||!route.reserved||!route.hasExecution)return 0;
  s.executionResult=route.executionPose;return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_intent_route_execution_ptr(){return state().executionResult.data();}
#include "spatial-task-cancellation-source.inc"
#include "spatial-task-execution.inc"
#include "spatial-task-action-proposal.inc"
#include "spatial-task-consequence-proposal.inc"
#include "spatial-task-settlement-proposal.inc"
#include "spatial-home-resource-request.inc"
#include "spatial-initial-idle-resource-request.inc"
#include "spatial-farm-arrival-resource-request.inc"
#include "spatial-initial-idle-body-proposal.inc"
#include "spatial-idle-cycle-proposal.inc"
#include "spatial-idle-stroll-resource-request.inc"
#include "spatial-idle-stroll-proposal.inc"
#include "spatial-home-route-proposal.inc"
#include "spatial-farm-arrival-route-proposal.inc"
#include "spatial-home-arrival-proposal.inc"
static bool restoredAnimalStrikeCurrent(const IntentState&,const ActiveIntent&,bool);
// Pair the imported intents and bodies before any member declares resources.
// The initial clock commit consumes this scope once every member is pending.
static uint64_t holdAnimalBody(IntentState& s,uint64_t actor,uint64_t body,double phase,double radius,
                                bool entering,std::optional<std::array<double,2>> exit){
 ActiveIntent restored{};restored.actor=actor;restored.animal=true;restored.state=PlanningState::Cancelled;
 const auto sequence=emitIntentChange(s,restored);
 s.guardianInterrupts.emplace(actor,GuardianApproachInterrupt{actor,body,sequence,phase,radius,entering,exit});
 return sequence;
}
// A saved fall has already spent the hit. Register its resting body directly
// with the same owner used while the animal gets back up during live play.
EMSCRIPTEN_KEEPALIVE double nav_animal_restore_guardian_body(double session,double actor,double body,double phase,
    int entering,int retreat,double x,double z){
 auto& s=state();SpatialBodyView disc;
 if(session!=double(s.session)||!integer(actor)||!integer(body)||!std::isfinite(phase)||phase<0||
    (entering!=0&&entering!=1)||(retreat!=0&&retreat!=1)||!coordinate(x)||!coordinate(z)||
    s.causalClock||s.executionEnabled||s.proposalOpen||s.barrierProposal.pending||s.worldMutationPreview||
    !s.animalBirthBodies.empty()||!s.coldAnimalBodies.empty()||!s.liveAnimalWaveBodies.empty()||
    s.activeIntents.count(uint64_t(actor))||s.animalWaveWaits.count(uint64_t(actor))||s.guardianSource(uint64_t(actor))||
    !spatialReadBody(uint64_t(body),disc)||disc.kind!=1||disc.flags!=1||!(disc.r>0&&disc.r<=2))return 0;
 std::optional<std::array<double,2>> exit;
 if(retreat)exit=std::array<double,2>{x,z};
 return double(holdAnimalBody(s,uint64_t(actor),uint64_t(body),phase,disc.r,entering==1,exit));
}
EMSCRIPTEN_KEEPALIVE double* nav_animal_cold_cohort_input(){return state().coldAnimalBodyInput.data();}
EMSCRIPTEN_KEEPALIVE int nav_animal_cold_cohort_declare(double session,int count,double birth){
 auto& s=state();
 if(session!=double(s.session)||count<1||count>int(s.coldAnimalBodyInput.size()/2)||!integer(birth,true))return -1;
 if(s.causalClock||s.executionEnabled||s.proposalOpen||s.barrierProposal.pending||
    s.worldMutationPreview||!staticWaveDefenses(s)||!s.finishedAnimalStrikes.empty()||!s.coldAnimalBodies.empty()||!s.liveAnimalWaveBodies.empty()||
    !s.reservedBodies.empty()||!s.suspendedBodies.empty()||count>spatial_body_count())return -2;
 std::map<uint64_t,uint64_t> owners;
 std::set<uint64_t> bodies,targets;
 std::vector<const ActiveIntent*> sites;
 for(int i=0;i<count;i++){
  const double actor=s.coldAnimalBodyInput[2*i],id=s.coldAnimalBodyInput[2*i+1];
  if(!integer(actor)||!integer(id))return -1;
  if(!owners.emplace(uint64_t(actor),uint64_t(id)).second||!bodies.insert(uint64_t(id)).second)return -2;
  const auto found=s.activeIntents.find(uint64_t(actor));
  if(const auto* grounded=s.guardianSource(uint64_t(actor))){
   if(found!=s.activeIntents.end()||grounded->body!=id)return -2;
   continue;
  }
  const auto wait=s.animalWaveWaits.find(uint64_t(actor));
  if(wait!=s.animalWaveWaits.end()){
   if(found!=s.activeIntents.end()||wait->second.body!=id||wait->second.event!=birth||
      !animalWaveWaitBodyCurrent(s,wait->second))return -2;
   continue;
  }
  SpatialBodyView body;
  if(found==s.activeIntents.end()||!spatialReadBody(uint64_t(id),body)||body.kind!=1||body.flags!=1||
     !(body.r>0&&body.r<=2))return -2;
  const auto& intent=found->second;
  const auto target=s.targets.find(intent.target);
  const bool atCenter=target!=s.targets.end()&&intactAttackCenter(target->second);
  // Only identify the lease here. The restore request below must prove
  // the exact proxy or mechanism before coldAnimalCohortReady can commit.
  const bool defense=target!=s.targets.end()&&target->second.kind==3&&
    (!s.gates.count(intent.target)||waveGateMechanism(s,intent.target))&&
    target->second.damageKnown&&target->second.status==0;
  if(!intent.animal||intent.home||intent.task||intent.requiresResources||!intent.approachKnown||
     (intent.retreat?intent.lease||intent.target:!intent.lease||target==s.targets.end()||
      !target->second.active||(!atCenter&&((!defense&&target->second.kind>=3)||!targets.insert(intent.target).second))))return -2;
  if(!intent.retreat){
   for(const auto* site:sites){
    if(!atCenter&&s.targets.at(site->target).kind!=4)continue;
    if(std::hypot(double(site->approachX)-intent.approachX,double(site->approachZ)-intent.approachZ)<
       double(site->approachRadius)+intent.approachRadius+.1)return -2;
   }
   sites.push_back(&intent);
  }
  if(intent.state==PlanningState::ActionActive){
   if(intent.retreat||intent.generation||body.x!=intent.approachX||body.z!=intent.approachZ||
      float(body.r)!=intent.approachRadius)return -2;
   continue;
  }
  if(intent.state!=PlanningState::RouteActive||intent.slot>=s.routeSlots.size())return -2;
  const auto& route=s.routeSlots[intent.slot];
  if(!route.active||route.actor!=intent.actor||route.generation!=intent.generation||
     route.pendingResources||route.suspended||route.reserved||route.originX!=body.x||route.originZ!=body.z)return -2;
 }
 if((!birth&&count!=spatial_body_count())||!homeReturnCensus(s,uint64_t(birth),0,&owners))return -2;
 for(const auto& [id,wait]:s.animalWaveWaits)if(!owners.count(id))return -2;
 for(const auto& [id,hit]:s.guardianInterrupts)if(!owners.count(id))return -2;
 s.coldAnimalBodies=std::move(owners);
 s.liveAnimalWaveEvent=uint64_t(birth);
 return 1;
}
#include "spatial-animal-route-proposal.inc"
// Game owns the fall and rise. Navigation only needs to know the return speed.
extern "C" EMSCRIPTEN_KEEPALIVE int nav_home_incapacitate(double session,double actor){
 auto& s=state();
 if(session!=double(s.session)||!integer(actor)||s.barrierProposal.pending)return -1;
 const auto it=s.activeIntents.find(uint64_t(actor));
 if(it==s.activeIntents.end())return -2;
 auto& intent=it->second;const auto& source=intent.homeRequest;
 if(!source||!source->independentFlight||!nativeHomeRequestBodyCurrent(s,intent))return -2;
 auto next=std::make_shared<NativeHomeResourceRequest>(*source);
 next->incapacitated=true;next->sequence=s.intentSequence+1;
 intent.homeRequest=std::move(next);emitIntentChange(s,intent);s.entityRevision++;return 1;
}

// Give the existing body to the normal retreat planner before the tick commits.
extern "C" EMSCRIPTEN_KEEPALIVE int nav_animal_encounter_wave_wait(
 double session,double actor,double body,double exitX,double exitZ){
 auto& s=state();
 if(session!=double(s.session)||!integer(actor)||!integer(body)||!coordinate(exitX)||!coordinate(exitZ))return -1;
 if(!s.liveAnimalWaveEvent||s.proposalOpen||s.barrierProposal.pending||s.worldMutationPreview||s.guardianSource(uint64_t(actor)))return -2;
 if(!liveAnimalWaveBody(s,uint64_t(actor),uint64_t(body))&&
    !(coldAnimalBodyMatches(s,uint64_t(actor),uint64_t(body))&&coldAnimalCohortReady(s)))return -2;
 const auto it=s.activeIntents.find(uint64_t(actor));if(it==s.activeIntents.end())return -2;
 const auto& intent=it->second;SpatialBodyView physical;
 if(!intent.animal||intent.retreat||!intent.lease||intent.slot>=s.routeSlots.size()||!spatialReadBody(uint64_t(body),physical))return -2;
 const auto& route=s.routeSlots[intent.slot];double yaw,phase;
 if(intent.state==PlanningState::AwaitingResources){
  const auto& request=intent.animalRouteRequest;
  if(!request||request->body!=body||!animalRouteRequestCurrent(s,intent,true))return -2;
  yaw=request->heading;phase=request->phase;
 }else{
  if(intent.state!=PlanningState::RouteActive||!route.animalRouteBinding||!route.hasExecution||
     !executionBindingCoherent(s,uint64_t(body),intent.slot))return -2;
  yaw=route.executionPose[4];phase=route.executionPose[3];
 }
 const IntentState::AnimalWaveWait wait{uint64_t(body),s.liveAnimalWaveEvent,s.effectiveTime,physical.x,physical.z,physical.r,yaw,phase,exitX,exitZ};
 if(!retainAnimalWait(s,uint64_t(actor),wait))return -2;
 releaseIntent(s,uint64_t(actor),PlanningState::Cancelled);s.activeIntents.erase(uint64_t(actor));s.entityRevision++;return 1;
}

#include "spatial-animal-strike-proposal.inc"
EMSCRIPTEN_KEEPALIVE int nav_animal_restore_sheltered_wall_strike(double actor,double session,double body,double center,
 double attack,double clip,double duration,double remaining,double phase,double yaw,int barrier){
 if(barrier<=0)return -1;
 return requestRestoredAnimalStrike(actor,session,body,center,attack,clip,duration,remaining,phase,yaw,0,nullptr,false,barrier);
}
EMSCRIPTEN_KEEPALIVE double nav_intent_execution_advances(){return double(state().executionAdvances);}
EMSCRIPTEN_KEEPALIVE double nav_intent_execution_evaluations(){return double(state().executionEvaluations);}
EMSCRIPTEN_KEEPALIVE double nav_intent_execution_body_updates(){return double(state().executionBodyUpdates);}
EMSCRIPTEN_KEEPALIVE double nav_intent_execution_stop_invalidations(){return double(state().executionStopInvalidations);}
EMSCRIPTEN_KEEPALIVE double nav_intent_static_mutation_candidates(){return double(state().staticMutationCandidates);}
EMSCRIPTEN_KEEPALIVE double nav_intent_static_mutation_segments(){return double(state().staticMutationSegments);}
EMSCRIPTEN_KEEPALIVE double nav_intent_static_mutation_body_checks(){return double(state().staticMutationBodyChecks);}
EMSCRIPTEN_KEEPALIVE double nav_intent_static_mutation_revocations(){return double(state().staticMutationRevocations);}
EMSCRIPTEN_KEEPALIVE double nav_intent_static_mutation_rejected(){return double(state().staticMutationRejected);}
EMSCRIPTEN_KEEPALIVE double nav_intent_static_mutation_commits(){return double(state().staticMutationCommits);}
EMSCRIPTEN_KEEPALIVE double nav_intent_residency_candidates(){return double(state().residencyCandidates);}
EMSCRIPTEN_KEEPALIVE double nav_intent_residency_segments(){return double(state().residencySegments);}
EMSCRIPTEN_KEEPALIVE double nav_intent_residency_body_checks(){return double(state().residencyBodyChecks);}
EMSCRIPTEN_KEEPALIVE double nav_intent_residency_revocations(){return double(state().residencyRevocations);}
EMSCRIPTEN_KEEPALIVE double nav_intent_residency_rejected(){return double(state().residencyRejected);}
EMSCRIPTEN_KEEPALIVE double nav_intent_residency_commits(){return double(state().residencyCommits);}
EMSCRIPTEN_KEEPALIVE double nav_intent_residency_pin_revision(){return double(state().residencyPinRevision);}
EMSCRIPTEN_KEEPALIVE int nav_intent_props_mutation_version(){return 1;}
EMSCRIPTEN_KEEPALIVE int nav_intent_terrain_mutation_version(){return 1;}
EMSCRIPTEN_KEEPALIVE double nav_intent_terrain_candidates(){return double(state().terrainCandidates);}
EMSCRIPTEN_KEEPALIVE double nav_intent_terrain_segments(){return double(state().terrainSegments);}
EMSCRIPTEN_KEEPALIVE double nav_intent_terrain_body_checks(){return double(state().terrainBodyChecks);}
EMSCRIPTEN_KEEPALIVE double nav_intent_terrain_revocations(){return double(state().terrainRevocations);}
EMSCRIPTEN_KEEPALIVE double nav_intent_terrain_rejected(){return double(state().terrainRejected);}
EMSCRIPTEN_KEEPALIVE double nav_intent_terrain_commits(){return double(state().terrainCommits);}
EMSCRIPTEN_KEEPALIVE double nav_intent_terrain_recipe_chunks(){return double(state().terrainRecipeChunks);}
EMSCRIPTEN_KEEPALIVE double nav_intent_props_mutation_candidates(){return double(state().propMutationCandidates);}
EMSCRIPTEN_KEEPALIVE double nav_intent_props_mutation_segments(){return double(state().propMutationSegments);}
EMSCRIPTEN_KEEPALIVE double nav_intent_props_mutation_body_checks(){return double(state().propMutationBodyChecks);}
EMSCRIPTEN_KEEPALIVE double nav_intent_props_mutation_revocations(){return double(state().propMutationRevocations);}
EMSCRIPTEN_KEEPALIVE double nav_intent_props_mutation_rejected(){return double(state().propMutationRejected);}
EMSCRIPTEN_KEEPALIVE double nav_intent_props_mutation_commits(){return double(state().propMutationCommits);}
EMSCRIPTEN_KEEPALIVE double nav_intent_props_mutation_recipe_chunks(){return double(state().propMutationRecipeChunks);}

// A topological event may be unrelated to an active worker path. Validate the
// pinned polyline against the updated native collision map at this boundary,
// rather than discarding every route merely because the global revision moved.
// The continuous mover still performs its ordinary local collision checks.
bool activeRouteClear(IntentState& s,const ActiveIntent& intent){
  s.routeValidations++;
  if(intent.slot>=s.routeSlots.size())return false;
  const RouteSlot& route=s.routeSlots[intent.slot];
  if(!route.active||route.generation!=intent.generation||
     route.points.size()%2||(!route.animalAttackSweep&&route.points.empty()))return false;
  const auto worker=s.workers.find(intent.actor);
  if(!intent.animal&&worker==s.workers.end())return false;
  double x=intent.animal?intent.routeStartX:worker->second.x;
  double z=intent.animal?intent.routeStartZ:worker->second.z;
  if(route.reserved&&route.hasExecution){x=route.executionPose[0];z=route.executionPose[1];}
  const size_t cursor=intent.routeCursor;
  if(cursor>route.points.size()/2)return false;
  if(route.animalAttackSweep){
    if(timedRouteSegmentClear(route,x,z,x,z,false)!=1)return false;
  }else if(!spatial_local_clear(x,z,x,z))return false;
  for(size_t i=cursor*2;i<route.points.size();i+=2){
    s.routeValidationSegments++;
    const float nextX=route.points[i],nextZ=route.points[i+1];
    // The local predicate accepts only short connector segments. World routes
    // may contain validated shortcuts spanning several cells.
    if(route.timingMode){
      if(timedRouteSegmentClear(route,x,z,nextX,nextZ,route.gateAdmitted)!=1)return false;
    }else if(!spatial_world_segment_clear(x,z,nextX,nextZ))return false;
    x=nextX;z=nextZ;
  }
  return true;
}
#ifdef WILD_SECTOR_CHANGE_TRACE
// Diagnostic only: inspect the real pinned route/cursor without mutating it.
int nav_intent_debug_route_clear(double actorId){
  if(!integer(actorId))return -1;
  IntentState& s=state();const auto found=s.activeIntents.find(uint64_t(actorId));
  if(found==s.activeIntents.end()||found->second.state!=PlanningState::RouteActive)return -1;
  const int previous=lazy_selected_context();
  if(previous!=found->second.profile)spatial_select_nav_profile_index(found->second.profile);
  const bool clear=activeRouteClear(s,found->second);
  if(previous!=found->second.profile)spatial_select_nav_profile_index(previous);
  return clear?1:0;
}
#endif
// JS movement consumes a suffix of the pinned native route. At a topology
// event, accept that progress only when every remaining point exactly matches
// the native suffix. An unmatched JS path forces a conservative reroute at
// this event boundary; ordinary movement ticks never call this entry point.
float* nav_intent_route_progress_input_ptr(int count){
  if(count<0||count>4096)return nullptr;
  IntentState& s=state();s.routeProgressInput.resize(size_t(count)*2);
  return s.routeProgressInput.data();
}
int nav_intent_route_progress(double actorId,double x,double z,int count){
  if(!integer(actorId)||!coordinate(x)||!coordinate(z)||
     count<0||count>4096)return -1;
  IntentState& s=state();const auto found=s.activeIntents.find(uint64_t(actorId));
  if(found==s.activeIntents.end()||
     found->second.state!=PlanningState::RouteActive)return 0;
  ActiveIntent& intent=found->second;
  if(intent.slot>=s.routeSlots.size())return 0;
  const RouteSlot& route=s.routeSlots[intent.slot];
  if(!route.active||route.generation!=intent.generation)return 0;
  // A reservation must not silently adopt a JS detour/cursor. Logical native
  // execution will advance it; until connected, release explicitly first.
  if(route.reserved)return 0;
  cancelGateMotionProposal(s);
  const auto reject=[&](){
    intent.routeCursor=uint32_t(route.points.size()/2+1);
    s.changedRouteActors.insert(intent.actor);
    return 0;
  };
  if(route.points.size()%2||size_t(count)*2>route.points.size()||
     s.routeProgressInput.size()!=size_t(count)*2)return reject();
  const size_t cursor=route.points.size()/2-size_t(count);
  if(cursor<intent.routeCursor)return reject();
  for(size_t i=0;i<size_t(count)*2;i++)
    if(route.points[cursor*2+i]!=s.routeProgressInput[i])return reject();
  if(!count&&route.points.size()>=2&&
     std::hypot(double(x)-route.points[route.points.size()-2],
                double(z)-route.points.back())>.1)return reject();
  intent.routeCursor=uint32_t(cursor);
  // Transitional JS motion can arrive from a local detour rather than from the
  // original route corridor. At this event boundary add its current connector
  // and validate it even if the changed sector had no old subscriber there.
  if(count){
    const size_t before=intent.routeSectors.size();
    const int original=lazy_selected_context();
    if(original!=intent.profile)spatial_select_nav_profile_index(intent.profile);
    subscribeRouteSegment(s,intent,x,z,route.points[cursor*2],route.points[cursor*2+1]);
    if(original!=intent.profile)spatial_select_nav_profile_index(original);
    if(intent.routeSectors.size()!=before)s.changedRouteActors.insert(intent.actor);
  }
  if(intent.animal){intent.routeStartX=float(x);intent.routeStartZ=float(z);}
  return 1;
}
// Replan the assigned task once the mutation owning this Stop25 settles.
// Keep the executed disc while there is no route and transfer only its final
// pose to the ordinary Task14 request when a replacement corridor is found.
EMSCRIPTEN_KEEPALIVE int nav_intent_replan_stopped_task(double actor,double session,double assignment,double generation){
  auto& s=state();
  if(!integer(actor)||!integer(session)||!integer(assignment)||!integer(generation)||
     generation>=double(UINT32_MAX))return -1;
  if(session!=double(s.session))return -2;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  const auto found=s.activeIntents.find(uint64_t(actor));
  if(found==s.activeIntents.end())return -2;
  auto& intent=found->second;
  NativeTaskCancellationSource source;
  if(!captureTaskCancellationSource(s,intent,source)||source.values[1]!=25||
     source.values[6]!=assignment||source.values[8]!=generation)return -2;
  const auto worker=s.workers.find(intent.actor);
  const auto task=s.tasks.find(intent.task);
  const auto target=s.targets.find(intent.target);
  if(worker==s.workers.end()||worker->second.eligible||task==s.tasks.end()||
     target==s.targets.end()||!target->second.active)return -2;
  const auto originalProfile=lazy_selected_context();
  if(originalProfile!=intent.profile)spatial_select_nav_profile_index(intent.profile);
  s.planningCallsByActor[intent.actor]++;
  auto corridor=findServiceRoute(worker->second,target->second,task->second.kind);
  s.routeQueries+=corridor.queries;
  const auto revision=lazy_route_revision();
  if(originalProfile!=intent.profile)spatial_select_nav_profile_index(originalProfile);
  if(corridor.points.empty()){
    s.routeSlots[intent.slot].stoppedTaskReplanWaiting=true;
    intent.topology=revision;
    return corridor.unknown?3:2;
  }

  const auto& row=source.values;
  auto pose=std::make_shared<NativeWorkerPoseResourceRequest>();
  pose->actor=intent.actor;pose->session=s.session;pose->sequence=uint64_t(row[6]);
  pose->body=uint64_t(row[9]);pose->at=row[10];pose->profile=intent.profile;
  pose->x=row[11];pose->z=row[12];pose->yaw=row[13];pose->radius=row[14];
  pose->runPhase=row[15];pose->walkPhase=row[16];pose->carryPhase=row[17];
  pose->runRemaining=row[18];pose->bodyFlags=int(row[19]);
  const auto slot=intent.slot;
  releaseRoute(s,intent);
  auto& route=s.routeSlots[slot];
  const auto nextGeneration=route.generation?route.generation:1;
  route=RouteSlot{};
  route.generation=nextGeneration;
  route.actor=intent.actor;
  route.originX=pose->x;route.originZ=pose->z;
  route.points=std::move(corridor.points);
  route.active=true;route.pendingResources=true;
  intent.slot=slot;intent.generation=route.generation;
  intent.routeCursor=0;intent.timingMode=0;
  intent.state=PlanningState::AwaitingResources;intent.topology=revision;
  intent.heldIdleTaskSource=std::move(pose);
  emitIntentChange(s,intent);
  s.entityRevision++;
  return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_stopped_task_replan_waiting(double actor){
  if(!integer(actor))return 0;
  const auto& s=state();
  const auto found=s.activeIntents.find(uint64_t(actor));
  if(found==s.activeIntents.end()||!intentHasSuspendedRoute(s,found->second))return 0;
  return s.routeSlots[found->second.slot].stoppedTaskReplanWaiting?1:0;
}
int nav_intent_reconcile_topology(){
  IntentState& s=state();const int originalProfile=lazy_selected_context();
  // Synchronize each participating native profile once. Sector commits enqueue
  // only subscribers, so an unrelated wall no longer walks all live polylines.
  for(int profile=0;profile<6;profile++)
    if(!s.profileParticipants[profile].empty()&&lazy_selected_context()!=profile)
      spatial_select_nav_profile_index(profile);
  std::set<uint64_t> candidates;
  candidates.swap(s.changedRouteActors);
  s.reconcileCandidates+=candidates.size();
  std::vector<std::pair<uint64_t,uint32_t>> affected;
  std::vector<uint64_t> stoppedTasks;
  for(uint64_t actor:candidates){
    const auto found=s.activeIntents.find(actor);
    if(found==s.activeIntents.end())continue;
    ActiveIntent& intent=found->second;
    // Retained suffixes are re-proved by an explicit native resume event, not
    // converted into generic planner requests by an unrelated sector update.
    if(intentHasSuspendedRoute(s,intent)){
      if(s.routeSlots[intent.slot].stoppedTaskReplanWaiting)stoppedTasks.push_back(actor);
      continue;
    }
    if(lazy_selected_context()!=intent.profile)
      spatial_select_nav_profile_index(intent.profile);
    const uint32_t revision=lazy_route_revision();
    if(intent.topology==revision)continue;
    // A pending animal owns a stationary body and a destination, not a
    // traversable corridor. Admission sweeps the candidate against the live
    // world (and replans if necessary). The generic graph test would revoke
    // the request before that sweep, leaving its actor without an owner.
    if(intent.animalRouteRequest&&animalRouteRequestCurrent(s,intent)){
      intent.topology=revision;
      continue;
    }
    if((intent.state==PlanningState::RouteActive||intent.state==PlanningState::AwaitingResources)&&activeRouteClear(s,intent)){
      intent.topology=revision;
      continue;
    }
    if(intent.state==PlanningState::RouteActive||intent.state==PlanningState::AwaitingResources||
       intent.state==PlanningState::WaitingUnknown||
       intent.state==PlanningState::WaitingBlocked)
      affected.emplace_back(actor,revision);
  }
  if(lazy_selected_context()!=originalProfile)
    spatial_select_nav_profile_index(originalProfile);
  std::sort(affected.begin(),affected.end());
  for(const auto& [actor,revision]:affected){
    ActiveIntent& intent=s.activeIntents.at(actor);
    if(intent.animal){
#ifdef WILD_DECLARATIVE_ATTACK
      const auto declaration=s.attackDeclarations.find(actor);
      if(declaration!=s.attackDeclarations.end())declaration->second.dirty=true;
#endif
      // A wall can invalidate the travel route without invalidating the
      // target or its exclusive lease. The caller supplies the animal's live
      // position at this event boundary for a same-target native reroute.
      releaseRoute(s,intent);intent.state=PlanningState::NeedsPlan;
      intent.topology=revision;emitIntentChange(s,intent);s.invalidations++;
      continue;
    }
    stopRouteForEvent(s,intent);
    intent.topology=revision;emitIntentChange(s,intent);s.invalidations++;
  }
  int replanned=0;
  for(uint64_t actor:stoppedTasks){
    const auto found=s.activeIntents.find(actor);
    if(found==s.activeIntents.end())continue;
    const auto& intent=found->second;
    if(lazy_selected_context()!=intent.profile)spatial_select_nav_profile_index(intent.profile);
    if(intent.topology==lazy_route_revision())continue;
    const int result=nav_intent_replan_stopped_task(double(actor),double(s.session),double(intent.assignmentSequence),double(intent.generation));
    if(result==1)replanned++;
    if(result==-4)s.changedRouteActors.insert(actor);
  }
  if(lazy_selected_context()!=originalProfile)spatial_select_nav_profile_index(originalProfile);
  return int(affected.size())+replanned;
}
// Replan an invalidated animal route from its confirmed continuous position.
// A failed route to one interaction point cannot certify the target blocked:
// another side may remain reachable, so keep the lease and report unknown.
int nav_intent_replan_attack_route(double actorId,double startX,double startZ,
                                   double approachX,double approachZ){
  if(!integer(actorId)||!coordinate(startX)||!coordinate(startZ)||
     !coordinate(approachX)||!coordinate(approachZ))return -1;
  IntentState& s=state();s.timingRejection=0;const uint64_t actor=uint64_t(actorId);
  const auto found=s.activeIntents.find(actor);
  if(found==s.activeIntents.end()||!found->second.animal||
     found->second.state!=PlanningState::NeedsPlan)return -2;
  ActiveIntent& intent=found->second;
  const auto target=s.targets.find(intent.target);
  if(target==s.targets.end()||!target->second.active){
    releaseIntent(s,actor,PlanningState::Cancelled);
    s.activeIntents.erase(actor);return -3;
  }
  s.planningCallsByActor[actor]++;
  const int count=spatial_world_route_cached(float(startX),float(startZ),
    float(approachX),float(approachZ));
  if(count<=0){
    intent.state=PlanningState::WaitingUnknown;
    intent.topology=lazy_route_revision();
    emitIntentChange(s,intent);
    return 3;
  }
  const float* points=spatial_world_route_ptr();
  RouteSlot candidate;
  if(intent.timingMode){
    candidate.points.assign(points,points+size_t(count)*2);
    const int timing=prepareRouteTiming(candidate,actor,startX,startZ,s.effectiveTime,
      intent.timingRadius,intent.timingMode);
    recordTimingResult(s,timing);
    if(timing!=1){
      intent.state=PlanningState::WaitingUnknown;intent.topology=lazy_route_revision();
      emitIntentChange(s,intent);return 3;
    }
  }
  uint32_t slot=uint32_t(s.routeSlots.size());
  for(uint32_t i=0;i<s.routeSlots.size();i++)
    if(!s.routeSlots[i].active){slot=i;break;}
  if(slot==s.routeSlots.size())s.routeSlots.emplace_back();
  RouteSlot& route=s.routeSlots[slot];
  if(intent.timingMode){candidate.generation=route.generation;route=std::move(candidate);}
  else route.points.assign(points,points+size_t(count)*2);
  route.actor=actor;route.originX=startX;route.originZ=startZ;
  route.active=true;route.generation++;
  if(!route.generation)route.generation=1;
  intent.slot=slot;intent.generation=route.generation;
  intent.state=PlanningState::RouteActive;
  intent.topology=lazy_route_revision();
  intent.routeStartX=float(startX);intent.routeStartZ=float(startZ);
  intent.routeCursor=0;
  emitIntentChange(s,intent);
  return 1;
}
// Called at an event boundary after the JS authority projects current actor
// positions. The target and reservation survive a route-only invalidation.
int nav_intent_replan_pending_routes(){
  IntentState& s=state();std::vector<uint64_t> actors;
  for(const auto& item:s.activeIntents)
    if(!item.second.animal&&!item.second.home&&
       item.second.state==PlanningState::NeedsPlan)
      actors.push_back(item.first);
  std::sort(actors.begin(),actors.end());
  int planned=0;
  for(uint64_t actor:actors){
    ActiveIntent& intent=s.activeIntents.at(actor);
    const auto worker=s.workers.find(actor);
    const auto task=s.tasks.find(intent.task);
    const auto target=s.targets.find(intent.target);
    if(worker==s.workers.end()||task==s.tasks.end()||
       target==s.targets.end()||!target->second.active||
       task->second.assigned!=actor){
      releaseIntent(s,actor,PlanningState::Cancelled);continue;
    }
    const ServiceRoute service=findServiceRoute(worker->second,target->second,
      task->second.kind);
    s.routeQueries+=service.queries;
    if(!service.points.empty()){
      uint32_t slot=uint32_t(s.routeSlots.size());
      for(uint32_t j=0;j<s.routeSlots.size();j++)if(!s.routeSlots[j].active){slot=j;break;}
      if(slot==s.routeSlots.size())s.routeSlots.emplace_back();
      RouteSlot& route=s.routeSlots[slot];
      route.points=service.points;route.actor=actor;
      route.originX=worker->second.x;route.originZ=worker->second.z;
      // Replanning must not silently reuse a possibly spent worker run budget.
      // The next motion-preparation event supplies current policy facts again.
      route.timingMode=0;intent.timingMode=0;
      route.active=true;route.pendingResources=intent.requiresResources;route.generation++;
      if(!route.generation)route.generation=1;
      intent.slot=slot;intent.generation=route.generation;
      intent.routeCursor=0;
      intent.state=intent.requiresResources?PlanningState::AwaitingResources:PlanningState::RouteActive;intent.topology=lazy_route_revision();
      planned++;
    }
    if(intent.state!=PlanningState::RouteActive&&intent.state!=PlanningState::AwaitingResources){
      intent.state=service.unknown?PlanningState::WaitingUnknown:PlanningState::WaitingBlocked;
      intent.topology=lazy_route_revision();
    }
  }
  // One actor may materialize a sector used by a later query in this same
  // deterministic batch. Bind all surviving proposals to the final graph
  // revision; otherwise the next event boundary would replan an older actor
  // merely because another actor loaded a sector afterwards.
  const uint32_t finalRevision=lazy_route_revision();
  for(uint64_t actor:actors){
    const auto found=s.activeIntents.find(actor);
    if(found!=s.activeIntents.end()&&
       (found->second.state==PlanningState::RouteActive||
        found->second.state==PlanningState::AwaitingResources||
        found->second.state==PlanningState::WaitingUnknown||
        found->second.state==PlanningState::WaitingBlocked)){
      found->second.topology=finalRevision;
      emitIntentChange(s,found->second);
    }
  }
  return planned;
}
// An exceptional movement failure is an explicit event, not a tick poll.
// Keep the task and target; the caller projects the actor's current position
// before requesting this same-intention route replacement.
int nav_intent_request_reroute(double actorId){
  if(!integer(actorId))return 0;
  IntentState& s=state();
  const auto found=s.activeIntents.find(uint64_t(actorId));
  if(found==s.activeIntents.end()||
     (found->second.state!=PlanningState::RouteActive&&
      found->second.state!=PlanningState::AwaitingResources&&
      found->second.state!=PlanningState::WaitingUnknown&&
      found->second.state!=PlanningState::WaitingBlocked))return 0;
  ActiveIntent& intent=found->second;
#ifdef WILD_DECLARATIVE_ATTACK
  const auto declaration=s.attackDeclarations.find(uint64_t(actorId));
  if(declaration!=s.attackDeclarations.end())declaration->second.dirty=true;
#endif
  releaseRoute(s,intent);intent.state=PlanningState::NeedsPlan;
  intent.topology=lazy_route_revision();
  emitIntentChange(s,intent);s.invalidations++;
  return 1;
}
// Transitional animal-intent lease. The JS raid selector still supplies its
// confirmed physical route; no native attack policy is inferred from it.
float* nav_intent_attack_route_input_ptr(int count){
  if(count<0||count>4096)return nullptr;
  IntentState& s=state();s.attackRouteInput.resize(size_t(count)*2);
  return s.attackRouteInput.data();
}
static int registerAttackRoute(double actorId,double targetId,
                               double startX,double startZ,int count,int timingMode,
                               double timingRadius,bool publish){
  if(!integer(actorId)||!integer(targetId)||!coordinate(startX)||
     !coordinate(startZ)||count<0||count>4096||(timingMode!=0&&timingMode!=1)||
     timingMode==1&&(!std::isfinite(timingRadius)||timingRadius<=0||timingRadius>2))return -1;
  IntentState& s=state();s.timingRejection=0;
  if(s.attackRouteInput.size()<size_t(count)*2)return -1;
  const uint64_t actor=uint64_t(actorId),targetIdValue=uint64_t(targetId);
  const auto target=s.targets.find(targetIdValue);
  if(target==s.targets.end()||!target->second.active||
     target->second.kind>=3&&target->second.damageKnown&&
     target->second.status!=0)return -2;
  float x=float(startX),z=float(startZ);
  for(int i=0;i<count;i++){
    const float nextX=s.attackRouteInput[size_t(i)*2],
      nextZ=s.attackRouteInput[size_t(i)*2+1];
    if(!std::isfinite(nextX)||!std::isfinite(nextZ)||
       !coordinate(nextX)||!coordinate(nextZ))return -1;
    if(!spatial_world_segment_clear(x,z,nextX,nextZ))return -5;
    x=nextX;z=nextZ;
  }
  const auto owners=s.byTarget.find(targetIdValue);
  if(target->second.kind!=4&&owners!=s.byTarget.end())
    for(uint64_t owner:owners->second){
      const auto old=s.activeIntents.find(owner);
      if(owner!=actor&&old!=s.activeIntents.end()&&old->second.animal&&
         old->second.lease)
        return -3;
    }
  const auto prior=s.activeIntents.find(actor);
  if(prior!=s.activeIntents.end()){
    if(!prior->second.animal||prior->second.requiresResources||prior->second.state==PlanningState::ActionActive)
      return -4;
  }
  RouteSlot candidate;
  if(timingMode){
    candidate.points.assign(s.attackRouteInput.begin(),s.attackRouteInput.begin()+size_t(count)*2);
    const int timing=prepareRouteTiming(candidate,actor,startX,startZ,s.effectiveTime,timingRadius,timingMode);
    recordTimingResult(s,timing);if(timing!=1)return -7;
  }
  if(prior!=s.activeIntents.end()){
    releaseIntent(s,actor,PlanningState::Cancelled);
    s.activeIntents.erase(actor);
  }
  uint32_t slot=uint32_t(s.routeSlots.size());
  for(uint32_t i=0;i<s.routeSlots.size();i++)if(!s.routeSlots[i].active){slot=i;break;}
  if(slot==s.routeSlots.size())s.routeSlots.emplace_back();
  RouteSlot& route=s.routeSlots[slot];
  if(timingMode){candidate.generation=route.generation;route=std::move(candidate);}
  else route.points.assign(s.attackRouteInput.begin(),
    s.attackRouteInput.begin()+size_t(count)*2);
  route.actor=actor;route.originX=startX;route.originZ=startZ;
  route.active=true;route.generation++;
  if(!route.generation)route.generation=1;
  ActiveIntent intent{actor,0,targetIdValue,PlanningState::RouteActive,
    slot,route.generation,lazy_route_revision(),true,false};
  intent.profile=lazy_selected_context();
  intent.routeStartX=float(startX);intent.routeStartZ=float(startZ);
  intent.timingMode=timingMode;intent.timingRadius=timingMode?timingRadius:0;
  s.activeIntents.insert_or_assign(actor,intent);
  s.byTarget[targetIdValue].insert(actor);
  if(publish)emitIntentChange(s,s.activeIntents.at(actor));
  return 1;
}
int nav_intent_register_attack(double actorId,double targetId,
                               double startX,double startZ,int count,int timingMode=0,
                               double timingRadius=0){
  return registerAttackRoute(actorId,targetId,startX,startZ,count,timingMode,timingRadius,true);
}
// The raid controller has already committed the retreat transition. Pin a
// physical route to its confirmed exit without acquiring an attack lease.
// A missing or unresolved route leaves JS's existing exit recovery available.
static int validateNativeRetreatPath(const NativeAnimalRouteRequest& request,const float* points,int count){
  if(count<=0||count>4096||points[count*2-2]!=float(request.targetX)||points[count*2-1]!=float(request.targetZ))return 0;
  double x=request.x,z=request.z;
  for(int i=0;i<count;i++){
    const double nx=points[i*2],nz=points[i*2+1];
    const int clear=request.attackGateMechanism?
      attackGateSegmentClear(request.attackGate,request.attackGateMechanism,x,z,nx,nz,request.radius):
      spatial_animal_attack_segment_clear(x,z,nx,nz,request.radius);
    if(clear!=1)return clear==-1?3:0;
    x=nx;z=nz;
  }
  return 1;
}
static void declareNativeRetreat(IntentState& s,ActiveIntent& intent,RouteSlot& route,
                                 const std::shared_ptr<NativeAnimalRouteRequest>& request){
  intent.requiresResources=true;route.pendingResources=true;
  intent.state=PlanningState::AwaitingResources;intent.animalRouteRequest=request;
  request->sequence=emitIntentChange(s,intent);
}
static uint32_t nextPendingRetreatGeneration(uint32_t generation){
 return ++generation?generation:1;
}
static int installAnimalRetreat(IntentState& s,const std::shared_ptr<NativeAnimalRouteRequest>& request,
    uint64_t actor,double startX,double startZ,double exitX,double exitZ,std::vector<float> points){
  uint32_t slot=uint32_t(s.routeSlots.size());
  for(uint32_t i=0;i<s.routeSlots.size();i++)
    if(!s.routeSlots[i].active){slot=i;break;}
  if(slot==s.routeSlots.size())s.routeSlots.emplace_back();
  RouteSlot& route=s.routeSlots[slot];
  route.points=std::move(points);
  route.actor=actor;route.originX=startX;route.originZ=startZ;
  route.active=true;route.generation=nextPendingRetreatGeneration(route.generation);
  ActiveIntent intent{actor,0,0,PlanningState::RouteActive,
    slot,route.generation,lazy_route_revision(),true,false};
  intent.retreat=true;intent.lease=false;
  intent.profile=lazy_selected_context();
  intent.routeStartX=float(startX);intent.routeStartZ=float(startZ);
  intent.approachX=float(exitX);intent.approachZ=float(exitZ);
  intent.approachKnown=true;
  auto& installed=s.activeIntents.insert_or_assign(actor,intent).first->second;
  if(request)declareNativeRetreat(s,installed,route,request);
  else emitIntentChange(s,installed);
  return 1;
}

static int planAnimalRetreat(const std::shared_ptr<NativeAnimalRouteRequest>& request,double actorId,double startX,double startZ,
                            double exitX,double exitZ){
  if(!integer(actorId)||!coordinate(startX)||!coordinate(startZ)||
     !coordinate(exitX)||!coordinate(exitZ))return -1;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  if(!request&&(s.finishedAnimalStrikes.count(actor)||s.animalWaveWaits.count(actor)))return -2;
  const auto prior=s.activeIntents.find(actor);
  if(prior!=s.activeIntents.end()){
    if(request||prior->second.requiresResources||!prior->second.animal||prior->second.state==PlanningState::ActionActive)
      return -2;
    releaseIntent(s,actor,PlanningState::Cancelled);
    s.activeIntents.erase(actor);
  }
  s.planningCallsByActor[actor]++;
  int count=spatial_world_route_cached(float(startX),float(startZ),
    float(exitX),float(exitZ));
  if(count<=0)return count<0?3:0;
  const float* points=spatial_world_route_ptr();
  if(request){
    int result=validateNativeRetreatPath(*request,points,count);
    if(result==0){
      if(request->attackGateMechanism){
        const auto clear=[&](double x,double z,double nx,double nz,double radius){
          return attackGateSegmentClear(request->attackGate,request->attackGateMechanism,x,z,nx,nz,radius)==1;
        };
        count=spatialWorldGateSuccessorRoute(float(startX),float(startZ),float(exitX),float(exitZ),request->radius,clear);
      }else{
        count=spatial_world_animal_retreat_route(float(startX),float(startZ),float(exitX),float(exitZ),request->radius);
      }
      if(count<=0)return count<0?3:0;
      points=spatial_world_route_ptr();result=validateNativeRetreatPath(*request,points,count);
    }
    if(result!=1)return result;
  }
  return installAnimalRetreat(s,request,actor,startX,startZ,exitX,exitZ,
    std::vector<float>(points,points+size_t(count)*2));
}


EMSCRIPTEN_KEEPALIVE int nav_encounter_retreat_draft(double session,double actor,double spawn,double end){
 auto& s=state();auto& c=s.encounterRetreat;
 if(!c||c->hit||session!=double(s.session)||actor!=double(c->animal)||spawn!=double(c->spawn)||end!=c->at||
    s.effectiveTime!=c->from||s.clockThrough!=c->from||c->bodies!=spatialBodiesMutationRevision()||
    c->world!=executionWorldStamp()||!encounterRetreatCutCurrent(s,*c))return -2;
 if(c->graphicalDraft||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 if(s.intentSequence>uint64_t(maxId)-3)return -5;
 SpatialBodyView body;if(!spatialReadBody(c->animalBody,body))return -2;
 uint32_t slot=0;
 while(slot<c->slot&&s.routeSlots[slot].active)slot++;
 const uint32_t released=s.routeSlots[slot].generation+(slot==c->slot?1u:0u);
 const uint32_t generation=nextPendingRetreatGeneration(released);
 auto q=std::make_shared<NativeAnimalRouteRequest>();
 q->actor=c->animal;q->body=c->animalBody;q->sequence=s.intentSequence+2;q->at=c->at;
 q->x=c->first[0];q->z=c->first[1];q->phase=c->first[3];q->heading=c->first[4];q->radius=body.r;
 q->targetX=c->exitX;q->targetZ=c->exitZ;
 ActiveIntent request{q->actor,0,0,PlanningState::AwaitingResources,slot,generation,lazy_route_revision(),true,false};
 request.retreat=true;request.profile=c->profile;
 PendingNativeMotionDraft d;d.route.points=c->remaining;
 const int motion=prepareAnimalRouteDraft(s,request,q,d,c->from);if(motion!=1)return motion;
 const int result=stageWorldMutationBoundary(nullptr,0);if(result!=1)return result;
 auto& p=s.barrierProposal;
 c->graphicalBoundary={double(p.session),double(p.ticket),double(p.intents),p.at,double(p.clock),c->at};
 captureAnimalRouteDraft(d,q->sequence);c->graphicalDraft=std::move(d);
 clearWorldMutationProposal(p);return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_encounter_retreat_draft_boundary(){
 const auto& c=state().encounterRetreat;return c&&c->graphicalDraft&&!c->hit?c->graphicalBoundary.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE const double* nav_encounter_retreat_draft_header(){
 const auto& c=state().encounterRetreat;return c&&c->graphicalDraft&&!c->hit?c->graphicalDraft->header.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE const double* nav_encounter_retreat_draft_rows(){
 const auto& c=state().encounterRetreat;return c&&c->graphicalDraft&&!c->hit?c->graphicalDraft->rows.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_encounter_retreat_match_draft(double session,double actual,double prepared,double actor,double hit){
 auto& s=state();auto& c=s.encounterRetreat;auto& p=s.barrierProposal;
 if(!c||!c->graphicalDraft||!c->hit||!c->retreatRequest||c->departed||session!=double(s.session)||
    prepared!=c->graphicalBoundary[1]||actor!=double(c->animal)||hit!=double(c->hit)||p.kind!=26||!p.pending||!p.animalRoute||
    p.at!=c->at||actual!=double(p.ticket)||actual<=prepared||c->world!=executionWorldStamp()||
    s.intentSequence!=uint64_t(c->graphicalBoundary[2])+2||s.clockThrough!=c->at||
    s.clockSequence!=uint64_t(c->graphicalBoundary[4])+1)return -2;
 auto& next=*p.animalRoute;const auto& old=*c->graphicalDraft;
 if(!next.animalRouteSource||next.animalRouteSource->sequence!=c->retreatRequest||
    old.animalRouteSource->sequence!=c->retreatRequest||old.animalRouteSource->x!=next.animalRouteSource->x||
    old.animalRouteSource->z!=next.animalRouteSource->z||old.animalRouteSource->heading!=next.animalRouteSource->heading||
    old.animalRouteSource->phase!=next.animalRouteSource->phase||!sameNativeMotionDraft(old,next,true))return 0;
 // Checking equality grants no graphical authorization and leaves the actual
 // draft untouched. The later holder must still supply a genuine READY.
 return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_encounter_retreat_commit_draft(
 double session,double actual,double prepared,double actor,double hit){
 auto& s=state();auto& p=s.barrierProposal;auto& cut=s.encounterRetreat;
 const int match=nav_encounter_retreat_match_draft(session,actual,prepared,actor,hit);
 if(match!=1)return match;
 auto& next=*p.animalRoute;const auto& old=*cut->graphicalDraft;
 next.previousAnimal=NativeAnimalRouteOrigin{old.header,uint64_t(prepared)};
 next.timeTranslation={2,prepared,actual,old.header[10],old.header[11],next.header[10],next.header[11],
   sameNativeMotionDraft(old,next)?1.:0.,1,1,1};
 const int result=nav_animal_route_proposal_commit_bound(session,actual,double(p.intents),p.at,double(p.clock),prepared);
 if(result==1)cut->graphicalDraft.reset();
 return result;
}
EMSCRIPTEN_KEEPALIVE int nav_encounter_retreat_request(double session,double actor,double hit,double exitX,double exitZ){
 auto& s=state();auto& cut=s.encounterRetreat;
 if(session!=double(s.session)||!cut||!cut->hit||cut->departed||cut->retreatRequest||
    actor!=double(cut->animal)||hit!=double(cut->hit)||exitX!=cut->exitX||exitZ!=cut->exitZ||
    s.effectiveTime<cut->at||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||
    !encounterRetreatWorkerCurrent(s,*cut))return -2;
 SpatialBodyView body;
 if(!spatialReadBody(cut->animalBody,body)||body.kind!=1||body.flags!=1||body.x!=cut->first[0]||body.z!=cut->first[1]||
    s.activeIntents.count(cut->animal)||s.suspendedBodies.count(cut->animalBody)||s.reservedBodies.count(cut->animalBody))return -2;
 const auto request=std::make_shared<NativeAnimalRouteRequest>();
 request->actor=cut->animal;request->body=cut->animalBody;request->at=s.effectiveTime;
 request->x=body.x;request->z=body.z;request->heading=cut->first[4];request->phase=cut->first[3];request->radius=body.r;
 request->targetX=exitX;request->targetZ=exitZ;

 const int previous=lazy_selected_context();
 if(previous!=cut->profile)spatial_select_nav_profile_index(cut->profile);
 const int clear=validateNativeRetreatPath(*request,cut->remaining.data(),int(cut->remaining.size()/2));
 const int result=clear==1?installAnimalRetreat(s,request,cut->animal,body.x,body.z,exitX,exitZ,cut->remaining):clear;
 if(previous!=cut->profile)spatial_select_nav_profile_index(previous);
 if(result==1)cut->retreatRequest=request->sequence;
 return result;
}
EMSCRIPTEN_KEEPALIVE int nav_encounter_retreat_proposal(double session,double ticket,double actor,double hit){
 const auto& s=state();const auto& p=s.barrierProposal;const auto& cut=s.encounterRetreat;
 if(!cut||!cut->retreatRequest||cut->departed||hit!=double(cut->hit)||actor!=double(cut->animal)||
    !p.pending||p.kind!=26||session!=double(p.session)||ticket!=double(p.ticket)||!p.animalRoute||!p.animalRoute->animalRouteSource)return 0;
 const auto& q=*p.animalRoute->animalRouteSource;
 return q.sequence==cut->retreatRequest&&q.actor==cut->animal&&q.body==cut->animalBody&&!q.target&&!q.center&&
   q.x==cut->first[0]&&q.z==cut->first[1]&&q.heading==cut->first[4]&&q.phase==cut->first[3]&&
   q.targetX==cut->exitX&&q.targetZ==cut->exitZ?1:0;
}
int nav_intent_plan_retreat(double actor,double x,double z,double exitX,double exitZ){
  return planAnimalRetreat(nullptr,actor,x,z,exitX,exitZ);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_finished_retreat(double actor,double attack,double exitX,double exitZ){
  auto& s=state();
  if(s.proposalOpen||s.barrierProposal.pending||s.worldMutationPreview||
     nav_animal_finished_strike_snapshot(actor)!=1)return -2;
  const auto& source=s.finishedAnimalStrikes.at(uint64_t(actor));
  if(source.attack!=attack)return -2;
  const auto request=std::make_shared<NativeAnimalRouteRequest>();
  request->actor=source.actor;request->body=source.body;request->at=s.effectiveTime;
  request->x=source.x;request->z=source.z;request->heading=source.yaw;
  request->phase=source.phase;request->radius=source.radius;
  request->targetX=exitX;request->targetZ=exitZ;
  if(source.gateSource){
    if(!gateFlightHomeRetired(s,*source.gateSource)&&!finishedGateFlightHomeCurrent(s,source,*source.gateSource))return -2;
    request->attackGate=source.gateSource->attackGate;
    request->attackGateMechanism=source.gateSource->attackGateMechanism;
    request->gateFlightHome=source.gateSource->gateFlightHome;
    request->restoredGateWorker=source.gateSource->restoredGateWorker;
    request->restoredGateCenter=source.gateSource->center;
  }
  auto& birth=s.farmBirthContact;
  if(birth&&birth->flightHome&&source.actor==birth->animal){
    const auto [attack,ticket]=farmBirthHomeStrikeIdentity(*birth);
    const auto* home=farmBirthRetreatHome(s,*birth);
    if(birth->retreat||!attack||!home||source.body!=birth->animalBody||source.attack!=attack||
       source.ticket!=ticket||source.at!=s.effectiveTime||!source.target||source.target!=source.center||
       source.covered||source.gateSource||source.flightHome)return -2;
    const std::array<float,2> direct={float(exitX),float(exitZ)};
    const int clear=validateNativeRetreatPath(*request,direct.data(),1);
    if(clear!=1)return clear;
    const auto homeBinding=home->homeBinding;
    const int result=installAnimalRetreat(s,request,source.actor,source.x,source.z,exitX,exitZ,
      std::vector<float>(direct.begin(),direct.end()));
    if(result==1){
      birth->retreat=request;
      birth->retreatHome=homeBinding;
    }
    return result;
  }
  return planAnimalRetreat(request,actor,source.x,source.z,exitX,exitZ);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_restore_retreat_request(double actor,double session,double bodyId,
                                                           double exitX,double exitZ,double phase,double yaw){
  auto& s=state();SpatialBodyView body;
  if(!integer(actor)||session!=double(s.session)||!integer(bodyId)||!coordinate(exitX)||!coordinate(exitZ)||
     !std::isfinite(phase)||phase<0||!std::isfinite(yaw))return -1;
  const bool coldCohort=coldAnimalBodyMatches(s,uint64_t(actor),uint64_t(bodyId))||
     (spatial_body_count()>1&&homeReturnCensus(s,0,uint64_t(actor)));
  const auto& encounter=s.restoredEncounterWorker;
  const bool encounterWorker=encounter&&
     nav_restored_encounter_worker_current(double(encounter->actor),double(encounter->hit))==1;
  std::shared_ptr<const NativeHomeResourceRequest> restoredHome;
  if(!encounterWorker&&s.activeIntents.size()==2&&spatial_body_count()==2){
    for(const auto& [peer,intent]:s.activeIntents)if(peer!=uint64_t(actor)&&intent.homeRequest&&
       !intent.homeRequest->restoredHomePath.empty()&&movingHomeFlightSource(*intent.homeRequest)&&
       intent.homeRequest->body!=uint64_t(bodyId)&&nativeHomeRequestBodyCurrent(s,intent))restoredHome=intent.homeRequest;
  }
  if(s.proposalOpen||s.barrierProposal.pending||s.worldMutationPreview||s.executionEnabled||
     !s.finishedAnimalStrikes.empty()||!s.reservedBodies.empty()||!s.suspendedBodies.empty()||
     (!coldCohort&&spatial_body_count()!=(encounterWorker||restoredHome?2:1))||
     !spatialReadBody(uint64_t(bodyId),body)||body.kind!=1||body.flags!=1||
     !(body.r>0&&body.r<=2))return -2;
  const auto request=std::make_shared<NativeAnimalRouteRequest>();
  request->actor=uint64_t(actor);request->body=uint64_t(bodyId);request->at=s.effectiveTime;
  request->x=body.x;request->z=body.z;request->heading=yaw;request->phase=phase;request->radius=body.r;
  request->targetX=exitX;request->targetZ=exitZ;
  request->restoredFlightHome=restoredHome;
  // A restored remaining path has passed the ordinary route importer. It
  // still needs this body's continuous sweep before it may request resources.
  if(s.activeIntents.empty())return planAnimalRetreat(request,actor,body.x,body.z,exitX,exitZ);
  const auto found=s.activeIntents.find(request->actor);
  if((!coldCohort&&s.activeIntents.size()!=(restoredHome?2:1))||found==s.activeIntents.end())return -2;
  auto& intent=found->second;
  if(!intent.animal||!intent.retreat||intent.lease||intent.target||intent.requiresResources||
     intent.state!=PlanningState::RouteActive||intent.slot>=s.routeSlots.size()||!intent.approachKnown||
     intent.approachX!=float(exitX)||intent.approachZ!=float(exitZ)||intent.profile!=lazy_selected_context())return -2;
  auto& route=s.routeSlots[intent.slot];
  if(!route.active||route.actor!=request->actor||route.generation!=intent.generation||route.originX!=body.x||route.originZ!=body.z||
     route.pendingResources||route.suspended||route.reserved)return -2;
  const int result=validateNativeRetreatPath(*request,route.points.data(),int(route.points.size()/2));
  if(result!=1)return result;
  declareNativeRetreat(s,intent,route,request);
  return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_restore_gate_retreat(double session,double actor,double bodyId,double gateId,
    double mechanism,double centerId,double worker,int count,double exitX,double exitZ,double yaw,double phase){
  auto& s=state();SpatialBodyView body;
  if(session!=double(s.session)||!integer(actor)||!integer(bodyId)||!integer(gateId)||!integer(mechanism)||
     !integer(centerId)||!integer(worker)||actor==worker||count<1||count>4096||
     !coordinate(exitX)||!coordinate(exitZ)||!std::isfinite(yaw)||!std::isfinite(phase)||phase<0)return -1;
  if(s.proposalOpen||s.barrierProposal.pending||s.worldMutationPreview)return -4;
  const auto gate=s.targets.find(uint64_t(gateId)),center=s.targets.find(uint64_t(centerId));
  const bool palisade=shelteredAttackPalisade(s,uint64_t(gateId),uint64_t(mechanism));
  const bool collapsingPalisade=palisade&&gate!=s.targets.end()&&gate->second.active&&gate->second.kind==3&&
    gate->second.damageKnown&&gate->second.status==1&&gate->second.hp>=0&&gate->second.hp<=gate->second.maxHp*.2+1e-9;
  if(s.causalClock||s.executionEnabled||!s.activeIntents.empty()||
     !restoredGateHomeCurrent(s,uint64_t(worker),uint64_t(centerId))||
     (!collapsingPalisade&&(gate==s.targets.end()||!intactAttackGate(s,gate->second,uint64_t(mechanism))))||
     center==s.targets.end()||!intactAttackCenter(center->second)||
     !spatialReadBody(uint64_t(bodyId),body)||body.kind!=1||body.flags!=1||!(body.r>0&&body.r<=2)||
     s.attackRouteInput.size()!=size_t(count)*2)return -2;
  const auto request=std::make_shared<NativeAnimalRouteRequest>();
  request->actor=uint64_t(actor);request->body=uint64_t(bodyId);request->at=s.effectiveTime;
  request->x=body.x;request->z=body.z;request->heading=yaw;request->phase=phase;request->radius=body.r;
  request->targetX=exitX;request->targetZ=exitZ;
  request->attackGate=uint64_t(gateId);request->attackGateMechanism=uint64_t(mechanism);
  request->restoredGateWorker=uint64_t(worker);request->restoredGateCenter=uint64_t(centerId);
  const int valid=validateNativeRetreatPath(*request,s.attackRouteInput.data(),count);
  if(valid!=1)return valid;
  return installAnimalRetreat(s,request,uint64_t(actor),body.x,body.z,exitX,exitZ,s.attackRouteInput);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_finish_retreat(double actor,double assignment){
  if(nav_animal_crop_state(actor)!=2)return 0;
  auto& s=state();const auto& intent=s.activeIntents.at(uint64_t(actor));
  const auto& route=s.routeSlots[intent.slot];const auto& binding=route.animalRouteBinding;
  if(!intent.retreat||!binding||binding->assignmentSequence!=assignment||route.executionPose[6]!=1||
     route.executionPose[0]!=float(binding->source->targetX)||route.executionPose[1]!=float(binding->source->targetZ))return 0;

  if(auto& cut=s.encounterRetreat;cut&&cut->animal==intent.actor&&cut->animalBody==route.reservationBody&&
     cut->retreatRequest==binding->source->sequence)cut->departed=true;
  releaseIntent(s,intent.actor,PlanningState::Cancelled);s.activeIntents.erase(uint64_t(actor));
  return 1;
}
// Restore a saved continuous route verbatim when its remaining points are
// still physically valid. Handles from the previous session are never reused.
int nav_intent_restore_retreat(double actorId,double startX,double startZ,
                               double exitX,double exitZ,int count){
  if(!integer(actorId)||!coordinate(startX)||!coordinate(startZ)||
     !coordinate(exitX)||!coordinate(exitZ)||count<=0||count>4096)return -1;
  IntentState& s=state();
  if(s.finishedAnimalStrikes.count(uint64_t(actorId)))return -2;
  if(s.attackRouteInput.size()<size_t(count)*2)return -1;
  float x=float(startX),z=float(startZ);
  for(int i=0;i<count;i++){
    const float nextX=s.attackRouteInput[size_t(i)*2],
      nextZ=s.attackRouteInput[size_t(i)*2+1];
    if(!coordinate(nextX)||!coordinate(nextZ)||
       !spatial_world_segment_clear(x,z,nextX,nextZ))return 0;
    x=nextX;z=nextZ;
  }
  if(std::hypot(double(x)-exitX,double(z)-exitZ)>.1)return 0;
  const uint64_t actor=uint64_t(actorId);
  const auto prior=s.activeIntents.find(actor);
  if(prior!=s.activeIntents.end()){
    if(prior->second.requiresResources||!prior->second.animal||prior->second.state==PlanningState::ActionActive)
      return -2;
    releaseIntent(s,actor,PlanningState::Cancelled);
    s.activeIntents.erase(actor);
  }
  uint32_t slot=uint32_t(s.routeSlots.size());
  for(uint32_t i=0;i<s.routeSlots.size();i++)
    if(!s.routeSlots[i].active){slot=i;break;}
  if(slot==s.routeSlots.size())s.routeSlots.emplace_back();
  RouteSlot& route=s.routeSlots[slot];
  route.points.assign(s.attackRouteInput.begin(),
    s.attackRouteInput.begin()+size_t(count)*2);
  route.actor=actor;route.originX=startX;route.originZ=startZ;
  route.active=true;route.generation++;
  if(!route.generation)route.generation=1;
  ActiveIntent intent{actor,0,0,PlanningState::RouteActive,
    slot,route.generation,lazy_route_revision(),true,false};
  intent.retreat=true;intent.lease=false;
  intent.profile=lazy_selected_context();
  intent.routeStartX=float(startX);intent.routeStartZ=float(startZ);
  intent.approachX=float(exitX);intent.approachZ=float(exitZ);
  intent.approachKnown=true;
  s.activeIntents.insert_or_assign(actor,intent);
  emitIntentChange(s,s.activeIntents.at(actor));
  return 1;
}
// A walk to a meeting point and the return to a village both use a
// route without claiming a task. Only the return is a home intention.
// The caller may supply a saved remaining suffix, which is accepted only
// after every segment passes the current native static collision check.
static int workerPointRoute(double actorId,double startX,double startZ,
                    double goalX,double goalZ,int savedCount,bool home,double range=0,double anchorX=0,double anchorZ=0){
  if(!integer(actorId)||!coordinate(startX)||!coordinate(startZ)||
     !coordinate(goalX)||!coordinate(goalZ)||savedCount<0||savedCount>4096)
    return -1;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  if(s.workers.find(actor)==s.workers.end())return -2;
  if(savedCount){
    if(s.attackRouteInput.size()<size_t(savedCount)*2)return -1;
    float x=float(startX),z=float(startZ);
    for(int i=0;i<savedCount;i++){
      const float nextX=s.attackRouteInput[size_t(i)*2],
        nextZ=s.attackRouteInput[size_t(i)*2+1];
      if(!coordinate(nextX)||!coordinate(nextZ)||
         !spatial_world_segment_clear(x,z,nextX,nextZ))return 0;
      x=nextX;z=nextZ;
    }
    if(std::hypot(double(x)-goalX,double(z)-goalZ)>.1)return 0;
  }
  const auto prior=s.activeIntents.find(actor);
  if(prior!=s.activeIntents.end()){
    if(prior->second.requiresResources||prior->second.animal||prior->second.state==PlanningState::ActionActive)
      return -2;
    releaseIntent(s,actor,PlanningState::Cancelled);
    s.activeIntents.erase(actor);
  }
  if(!savedCount)s.planningCallsByActor[actor]++;
  // A stroll is one swept segment. A route made of short connectors
  // can be straight too, so validate the geometry, not the point count.
  const float destination[]={float(goalX),float(goalZ)};
  if(range>0 && (std::hypot(goalX-anchorX,goalZ-anchorZ)>range+1e-5||
                 !wild::spatial::directWalk(startX,startZ,goalX,goalZ)))return 0;
  const int count=range>0?1:savedCount?savedCount:spatial_world_route_cached(
    float(startX),float(startZ),float(goalX),float(goalZ));
  if(count<=0)return count<0?3:0;
  uint32_t slot=uint32_t(s.routeSlots.size());
  for(uint32_t i=0;i<s.routeSlots.size();i++)
    if(!s.routeSlots[i].active){slot=i;break;}
  if(slot==s.routeSlots.size())s.routeSlots.emplace_back();
  RouteSlot& route=s.routeSlots[slot];
  const float* points=range>0?destination:savedCount?s.attackRouteInput.data():
    spatial_world_route_ptr();
  route.points.assign(points,points+size_t(count)*2);
  route.actor=actor;route.originX=startX;route.originZ=startZ;
  route.active=true;route.generation++;
  if(!route.generation)route.generation=1;
  ActiveIntent intent{actor,0,0,PlanningState::RouteActive,
    slot,route.generation,lazy_route_revision(),false,false};
  intent.home=home;intent.lease=false;
  intent.profile=lazy_selected_context();
  intent.routeStartX=float(startX);intent.routeStartZ=float(startZ);
  intent.approachX=float(goalX);intent.approachZ=float(goalZ);
  intent.approachKnown=true;
  s.activeIntents.insert_or_assign(actor,intent);
  emitIntentChange(s,s.activeIntents.at(actor));
  return 1;
}
extern "C++" bool wild::spatial::directWalk(double x,double z,double toX,double toZ){
  return spatial_world_segment_clear(float(x),float(z),float(toX),float(toZ))==1;
}

// A free worker may walk to the farm while waiting for work. Never replace
// a task, a prior motion or a reservation to make room for this walk.
extern "C++" bool wild::spatial::proposeFarmWalk(uint64_t actor,double x,double z,
                                                double doorX,double doorZ,double radius,double range){
  auto& s=state();const auto worker=s.workers.find(actor);
  if(worker==s.workers.end()||!worker->second.eligible||s.activeIntents.count(actor)||s.proposalOpen)return false;
  NativeFarmArrivalResourceRequest goal{};
  goal.targetX=doorX;goal.targetZ=doorZ;goal.radius=radius;
  if(range>0){
    if(std::hypot(worker->second.x-doorX,worker->second.z-doorZ)>range+1e-5)return false;
  }else if(!farmArrivalApproachClear(goal,x,z,usesInlandWorkerProof()))return false;
  if(workerPointRoute(double(actor),worker->second.x,worker->second.z,x,z,0,false,range,doorX,doorZ)!=1)return false;
  worker->second.eligible=false;s.entityRevision++;return true;
}

extern "C++" bool wild::spatial::bendWorkerReturn(uint64_t actor,double lateral){
  auto& s=state();
  const auto current=s.activeIntents.find(actor);
  if(current==s.activeIntents.end()||!current->second.home||!s.coordinatedFlights.count(actor)||
     current->second.slot>=s.routeSlots.size()||!std::isfinite(lateral)||std::abs(lateral)>2.5)return false;
  auto& route=s.routeSlots[current->second.slot];
  auto& path=route.points;
  if(route.reserved||!route.active||path.empty()||path.size()>8176)return false;
  const double x=route.originX,z=route.originZ;
  const double dx=path[path.size()-2]-x,dz=path.back()-z,len=std::hypot(dx,dz);
  if(len<3.)return false;
  // A short wrong turn, then a hook back onto the original corridor.
  // Never replace a corner, or bend the path through a static obstacle.
  std::array<float,16> arc{};
  float px=float(x),pz=float(z);
  size_t n=0;
  for(const auto& [forward,side]:std::array<std::pair<double,double>,8>{{
      {-1.25,.1},{-1.65,.55},{-1.05,.94},{-.1,1.},{.6,.65},{.85,.22},{.55,-.15},{.1,-.12}}}){
    const float nx=float(x+(forward*dx-side*lateral*dz)/len);
    const float nz=float(z+(forward*dz+side*lateral*dx)/len);
    if(!spatial_world_segment_clear(px,pz,nx,nz))return false;
    arc[n++]=px=nx;
    arc[n++]=pz=nz;
  }
  if(!spatial_world_segment_clear(px,pz,path[0],path[1]))return false;
  path.insert(path.begin(),arc.begin(),arc.end());
  return true;
}

// A blocked first lane need not make someone stand in the field. Try the
// opposite side of the obstruction. Both halves must be navigable and
// the complete path is still subject to the normal timed reservation.
extern "C++" bool wild::spatial::divertWorkerReturn(uint64_t actor,double lateral){
  auto& s=state();
  const auto current=s.activeIntents.find(actor);
  if(current==s.activeIntents.end()||!current->second.home||!s.coordinatedFlights.count(actor)||
     current->second.slot>=s.routeSlots.size()||!std::isfinite(lateral)||std::abs(lateral)>9.)return false;
  auto& route=s.routeSlots[current->second.slot];
  auto& path=route.points;
  if(route.reserved||!route.active||path.empty())return false;
  const double x=route.originX,z=route.originZ;
  const double dx=path[path.size()-2]-x,dz=path.back()-z,len=std::hypot(dx,dz);
  if(len<9.)return false;
  const float viaX=float(x+(5.*dx-lateral*dz)/len),viaZ=float(z+(5.*dz+lateral*dx)/len);
  const int first=spatial_world_route_cached(float(x),float(z),viaX,viaZ);
  if(first<=0||first>=4096)return false;
  auto points=spatial_world_route_ptr();
  std::vector<float> alternate(points,points+first*2);
  const int last=spatial_world_route_cached(alternate[alternate.size()-2],alternate.back(),path[path.size()-2],path.back());
  if(last<=0||last>4096-first)return false;
  points=spatial_world_route_ptr();
  alternate.insert(alternate.end(),points,points+last*2);
  if(alternate[alternate.size()-2]!=path[path.size()-2]||alternate.back()!=path.back())return false;
  path.swap(alternate);
  return true;
}

extern "C++" bool wild::spatial::proposeDelivery(uint64_t actor,double x,double z){
  auto& s=state();const auto worker=s.workers.find(actor);
  if(worker==s.workers.end()||worker->second.eligible||s.activeIntents.count(actor)||s.proposalOpen)return false;
  return workerPointRoute(double(actor),worker->second.x,worker->second.z,x,z,0,false)==1;
}

// Direct C++ users can obtain the current generation in constant time.
// The WASM caller retains its existing batched control snapshot.
extern "C++" wild::spatial::Reservation wild::spatial::reserveWorkerRoute(
    uint64_t actor,uint64_t body,double radius,bool recovering,bool carrying,double remaining,WorkerRoute& result,uint64_t& blockingBody,WorkerPace pace,const std::vector<WorkerGate>& gates,bool allowDetour){
  blockingBody=0;
  auto& s=state();
  const auto current=s.activeIntents.find(actor);
  if(current==s.activeIntents.end()||current->second.animal||current->second.requiresResources||
     current->second.state!=PlanningState::RouteActive)return Reservation::invalid;
  if(pace==WorkerPace::flight&&(!current->second.home||carrying))return Reservation::invalid;
  if(pace==WorkerPace::commute&&(recovering||carrying))return Reservation::invalid;
  // Bit 2 in route timing means full-distance running without spending
  // the urgent-work budget. Only flight requires an evacuation intent.
  const bool fullRun=pace==WorkerPace::flight||pace==WorkerPace::commute;
  const auto slot=current->second.slot;
  const auto prepare=[&](){
    return prepareActiveMotion(double(s.session),slot,s.activeIntents.at(actor).generation,
        radius,(recovering?16:0)|(carrying?8:0)|(fullRun?2:pace==WorkerPace::urgent?1:0),remaining,usesInlandWorkerProof());
  };
  const auto reserve=[&](){
    if(!prepareWorkerPassages(s,s.routeSlots[slot],gates))return -1;
    s.routeSlots[slot].coordinatedWorker=true;
    s.routeSlots[slot].retireOnArrival=s.activeIntents.at(actor).home;
    return nav_intent_route_reserve(double(s.session),slot,s.activeIntents.at(actor).generation,double(body));
  };
  const int prepared=prepare();
  if(prepared==-7){
    if(s.timingRejection==1)return Reservation::obstructed;
    if(s.timingRejection==2)return Reservation::unavailable;
  }
  if(prepared!=1)return Reservation::invalid;
  int reserved=reserve();
  if(allowDetour && !reserved && s.reservationResult[0]==1){
    // Include idle farm arrivals. A path around a stationary colleague is
    // only a proposal: certify it again against terrain and timed traffic.
    auto& route=s.routeSlots[slot];
    auto& path=route.points;
    const auto count=spatialBodyDetourFrom(body,route.originX,route.originZ,
        path[path.size()-2],path.back(),-1,path.data(),int(path.size()/2));
    if(count>0 && count<=4096){
      const auto* points=spatial_bodies_result_ptr();
      path.assign(points,points+size_t(count)*2);
      if(prepare()==1)reserved=reserve();
    }
  }
  const auto generation=s.activeIntents.at(actor).generation;
  if(reserved<0)return Reservation::invalid;
  if(!reserved){
    // A stationary disc may itself be granted a route later in this
    // batch. Its body, unlike a slot or an assignment, remains the same.
    if(s.reservationResult[0]==1||s.reservationResult[0]==2)
      blockingBody=uint64_t(s.reservationResult[1]);
    return Reservation::obstructed;
  }
  result={double(s.session),double(slot),double(generation)};
  return Reservation::ready;
}
int nav_intent_plan_home(double actorId,double startX,double startZ,
                         double homeX,double homeZ){
  return workerPointRoute(actorId,startX,startZ,homeX,homeZ,0,true);
}
int nav_intent_restore_home(double actorId,double startX,double startZ,
                            double homeX,double homeZ,int count){
  if(count<=0)return -1;
  return workerPointRoute(actorId,startX,startZ,homeX,homeZ,count,true);
}
int nav_intent_cancel_home(double actorId){
  if(!integer(actorId))return 0;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  const auto found=s.activeIntents.find(actor);
  if(found==s.activeIntents.end()||!found->second.home||found->second.requiresResources)return 0;
  releaseIntent(s,actor,PlanningState::Cancelled);
  s.activeIntents.erase(actor);
  return 1;
}
// An attack site is a dynamic lease, separate from the reusable geometric
// route. Reject overlapping sites before replacing an existing intention.
static int registerAttackSite(double actorId,double targetId,
                                    double startX,double startZ,int count,
                                    double approachX,double approachZ,
                                    double radius,int timingMode,bool publish){
  if(!integer(actorId)||!coordinate(approachX)||!coordinate(approachZ)||
      !std::isfinite(radius)||radius<=0||radius>2||(timingMode!=0&&timingMode!=1))return -1;
  IntentState& s=state();
  for(const auto& [owner,intent]:s.activeIntents){
    // A retreat route records its exit as an approach coordinate, but has no
    // attack-site lease. Only committed attack leases exclude another site.
    if(owner==uint64_t(actorId)||!intent.animal||!intent.lease||
       !intent.approachKnown||
       intent.state==PlanningState::Cancelled)continue;
    const double distance=std::hypot(double(intent.approachX)-approachX,
                                     double(intent.approachZ)-approachZ);
    if(distance<double(intent.approachRadius)+radius+wild::spatial::attackSiteMargin)return -6;
  }
  const int result=registerAttackRoute(actorId,targetId,startX,startZ,count,timingMode,radius,publish);
  if(result!=1)return result;
  ActiveIntent& intent=s.activeIntents.at(uint64_t(actorId));
  intent.approachX=float(approachX);intent.approachZ=float(approachZ);
  intent.approachRadius=float(radius);intent.approachKnown=true;
  return result;
}
int nav_intent_register_attack_site(double actorId,double targetId,
                                    double startX,double startZ,int count,
                                    double approachX,double approachZ,
                                    double radius,int timingMode=0){
  return registerAttackSite(actorId,targetId,startX,startZ,count,approachX,approachZ,radius,timingMode,true);
}
static int requestAnimalAttackRoute(double actor,double target,double center,const SpatialBodyView& origin,
                                   double body,int count,double approachX,double approachZ,
                                   double entering,double yaw,double phase,bool deferRequest=false,uint64_t attackGateMechanism=0,
                                   std::shared_ptr<const NativeHomeResourceRequest> gateFlightHome=nullptr,uint64_t restoredGateWorker=0,int wallBarrier=0){
  const int site=registerAttackSite(actor,target,origin.x,origin.z,count,
    approachX,approachZ,origin.r,0,false);
  if(site!=1)return site;
  const int request=requestAnimalRoute(actor,body,center,entering,yaw,phase,deferRequest,attackGateMechanism,std::move(gateFlightHome),restoredGateWorker,nullptr,wallBarrier);
  if(request!=1){
    auto& s=state();
    releaseIntent(s,uint64_t(actor),PlanningState::Cancelled,false);
    s.activeIntents.erase(uint64_t(actor));
  }
  return request;
}

EMSCRIPTEN_KEEPALIVE int nav_farm_birth_contact_approach(double session,double hit,double actor,double body,double center,
    double goalX,double goalZ,double fall,double firstX,double firstZ,double yaw,double phase,double getUp){
  auto& s=state();auto& contact=s.farmBirthContact;
  if(!contact||!contact->hit||contact->approach||hit!=double(contact->hit)||session!=double(s.session)||
     actor!=double(contact->animal)||body!=double(contact->animalBody)||s.effectiveTime!=contact->at||s.clockThrough!=contact->from||
     !integer(center)||!coordinate(goalX)||!coordinate(goalZ)||!std::isfinite(fall)||fall<.5||fall>8||
     !std::isfinite(getUp)||getUp<.5||getUp>5||
     !std::isfinite(yaw)||!std::isfinite(phase)||s.activeIntents.count(contact->animal)||spatial_body_count()!=2||
     executionWorldStamp()!=contact->world||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||
     nav_farm_birth_contact_current(double(contact->home->actor),double(contact->home->body),hit)!=1)return -2;
  const auto target=s.targets.find(uint64_t(center));
  SpatialBodyView animal;
  if(target==s.targets.end()||!intactAttackCenter(target->second)||!spatialReadBody(contact->animalBody,animal)||
     animal.kind!=1||animal.flags!=1||animal.x!=contact->animalX||animal.z!=contact->animalZ||animal.r!=contact->animalRadius)return -2;

  const double dt=contact->at-contact->from,length=std::hypot(goalX-animal.x,goalZ-animal.z),metres=3.8*dt;
  if(!(length>metres)||!std::isfinite(firstX)||!std::isfinite(firstZ)||
     std::abs(firstX-(animal.x+(goalX-animal.x)*metres/length))>1e-10||
     std::abs(firstZ-(animal.z+(goalZ-animal.z)*metres/length))>1e-10||
     std::abs(yaw-std::atan2(firstX-animal.x,firstZ-animal.z))>1e-10||std::abs(phase-dt)>1e-10||
     spatial_animal_attack_segment_clear(animal.x,animal.z,goalX,goalZ,animal.r)!=1||
     spatial_body_segment_clear(body,animal.x,animal.z,firstX,firstZ,-1)!=1)return -3;

  const auto before=animal;
  if(!spatialMoveBodyFromIntent(contact->animalBody,firstX,firstZ))return -2;
  animal.x=firstX;animal.z=firstZ;
  s.attackRouteInput={float(goalX),float(goalZ)};
  const int result=requestAnimalAttackRoute(actor,center,center,animal,body,1,goalX,goalZ,0,yaw,phase);
  if(result!=1){
    spatialMoveBodyFromIntent(contact->animalBody,before.x,before.z);
    return result;
  }
  contact->approach=s.activeIntents.at(contact->animal).animalRouteRequest;
  contact->approachGoal={float(goalX),float(goalZ)};
  // The Fall clock starts in the same substep as the hit.
  contact->fallEnd=contact->from+fall;
  contact->getUpEnd=contact->fallEnd+getUp;
  updateResidencyPinRevision(s,&before,&animal);s.entityRevision++;
  return 1;
}
static bool guardianInterruptBoundary(const IntentState& s,double session,double actor,double body){
  // The acquired route or strike proves terrain support. Only its current
  // owner may revoke it at the committed clock boundary.
  return session==double(s.session)&&
    !s.guardianSource(actor)&&!s.proposalOpen&&!s.barrierProposal.pending&&!s.worldMutationPreview&&
    s.causalClock&&s.clockThrough==s.effectiveTime&&s.clockIntentSequence==s.intentSequence&&
    (liveAnimalWaveBody(s,uint64_t(actor),uint64_t(body))||homeReturnCensus(s,0,uint64_t(actor)));
}
static double retainGuardianInterruption(IntentState& s,uint64_t actor,uint64_t body,double phase,double radius,bool entering,
                                            double retreat,double exitX,double exitZ){
  if((retreat!=0&&retreat!=1)||(retreat==1&&(!coordinate(exitX)||!coordinate(exitZ))))return 0;
  std::optional<std::array<double,2>> exit;
  if(retreat==1)exit=std::array<double,2>{exitX,exitZ};
  // A new approach can still be waiting for a corridor after a strike.
  // Its interruption transfers this body to physics, retiring the old
  // strike pose just as a revoked approach does in retainAnimalWait.
  const auto* previous=finishedAnimalStrikeFor(s,actor);
  if(previous&&(previous->session!=s.session||previous->body!=body))return 0;
  if(!s.activeIntents.count(actor)&&(s.animalWaveWaits.erase(actor)||previous)){
    // A stationary body has no corridor to release. Publish the end of its
    // stationary intent so physics owns the same disc as any other hit.
    ActiveIntent wait{};wait.actor=actor;wait.animal=true;wait.state=PlanningState::Cancelled;
    emitIntentChange(s,wait);
  }else{
    releaseIntent(s,actor,PlanningState::Cancelled);
    s.activeIntents.erase(actor);
  }
  s.finishedAnimalStrikes.erase(actor);
  s.guardianInterrupts[actor]=GuardianApproachInterrupt{actor,body,s.intentSequence,phase,radius,entering,exit};
  return double(s.intentSequence);
}
EMSCRIPTEN_KEEPALIVE double nav_animal_guardian_interrupt(double session,double actor,double body,double slot,
    double generation,double assignment,double entering,double retreat,double exitX,double exitZ){
  auto& s=state();
  if(!integer(actor)||!integer(body)||!integer(slot,true)||!integer(generation)||!integer(assignment)||
     (entering!=0&&entering!=1)||!guardianInterruptBoundary(s,session,actor,body)||slot>=s.routeSlots.size())return 0;
  const auto found=s.activeIntents.find(uint64_t(actor));
  if(found==s.activeIntents.end())return 0;
  const auto& intent=found->second;
  const auto& route=s.routeSlots[size_t(slot)];
  const auto& binding=route.animalRouteBinding;
  if(!intent.animal||intent.retreat||intent.state!=PlanningState::RouteActive||intent.slot!=slot||
     intent.generation!=generation||!binding||binding->assignmentSequence!=assignment||
     !route.hasExecution||route.executionPose[15]!=entering||
     (route.executionPose[6]!=0&&(route.executionPose[6]!=1||route.executionPose[7]>s.effectiveTime||nav_animal_crop_state(actor)!=2))||
     !executionBindingCoherent(s,uint64_t(body),uint32_t(slot)))return 0;
  return retainGuardianInterruption(s,uint64_t(actor),uint64_t(body),route.executionPose[3],binding->source->radius,
    entering==1,retreat,exitX,exitZ);
}
// An actor waiting for a clear corridor already owns a physical body.
// Revoke its precise request, without fabricating a route assignment.
EMSCRIPTEN_KEEPALIVE double nav_animal_guardian_interrupt_request(double session,double actor,double body,double sequence,
    double retreat,double exitX,double exitZ,double stoppedPolygon,double waiting){
  auto& s=state();
  if(!integer(actor)||!integer(body)||!integer(sequence)||
     !guardianInterruptBoundary(s,session,actor,body))return 0;
  if(waiting){
    const auto found=s.animalWaveWaits.find(uint64_t(actor));
    if(found==s.animalWaveWaits.end()||s.activeIntents.count(uint64_t(actor))||stoppedPolygon)return 0;
    const auto& wait=found->second;
    if(wait.body!=body||wait.event!=sequence||!animalWaveWaitBodyCurrent(s,wait))return 0;
    return retainGuardianInterruption(s,uint64_t(actor),wait.body,wait.phase,wait.radius,true,retreat,exitX,exitZ);
  }
  const auto found=s.activeIntents.find(uint64_t(actor));
  if(found==s.activeIntents.end()||found->second.retreat)return 0;
  // A stopped approach has a live disc and a retained source but no
  // executable corridor. A stale pre-stop request cannot interrupt it.
  if(stoppedPolygon){
    const auto& intent=found->second;const auto& hold=intent.stoppedShieldCrop;
    if(!hold||hold->polygon!=stoppedPolygon||!stoppedShieldCropCurrent(s,intent,*hold))return 0;
    const auto& q=*hold->routeSource;const auto& p=hold->stop;
    if(q.body!=body||q.sequence!=sequence)return 0;
    return retainGuardianInterruption(s,q.actor,q.body,p.phase,q.radius,p.running,retreat,exitX,exitZ);
  }
  if(!animalRouteRequestCurrent(s,found->second))return 0;
  const auto& q=*found->second.animalRouteRequest;
  // The pending path owns its gait. Game may still display the pre-stop
  // status while this request waits behind another animal.
  if(q.body!=body||q.sequence!=sequence)return 0;
  return retainGuardianInterruption(s,q.actor,q.body,q.phase,q.radius,q.entering,retreat,exitX,exitZ);
}
EMSCRIPTEN_KEEPALIVE double nav_animal_guardian_interrupt_strike(double session,double actor,double body,double ticket,double attack,
    double retreat,double exitX,double exitZ){
  auto& s=state();
  if(!integer(actor)||!integer(body)||!integer(ticket)||!integer(attack)||
     !guardianInterruptBoundary(s,session,actor,body))return 0;
  // Between the hit and its successor the same strike still owns the
  // stationary body. Its damage is final, only the pose transfers.
  if(nav_animal_finished_strike_snapshot(actor)==1){
    const auto& end=*finishedAnimalStrikeFor(s,uint64_t(actor));
    if(end.body!=body||end.ticket!=ticket||end.attack!=attack)return 0;
    return retainGuardianInterruption(s,end.actor,end.body,end.phase,end.radius,false,retreat,exitX,exitZ);
  }
  if(nav_animal_strike_snapshot(actor)!=1)return 0;
  const auto& strike=*s.activeIntents.at(uint64_t(actor)).animalStrike;
  const auto& header=strike.header;
  const auto& source=*strike.source();
  SpatialBodyView held;
  if(source.body!=body||header[17]!=ticket||strike.attackId!=attack||
     s.effectiveTime<header[15]||s.effectiveTime>=header[16]||
     !spatialReadBody(source.body,held)||held.kind!=1||held.flags!=1||
     held.x!=header[11]||held.z!=header[12]||held.r!=source.radius)return 0;
  return retainGuardianInterruption(s,uint64_t(actor),source.body,header[13],source.radius,false,retreat,exitX,exitZ);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_guardian_interrupt_current(double session,double actor,double body,double revocation){
  auto& s=state();
  if(!integer(actor))return 0;
  const auto* source=s.guardianSource(actor);
  SpatialBodyView current;
  return source&&session==double(s.session)&&actor==double(source->actor)&&body==double(source->body)&&
    revocation==double(source->revocation)&&!s.activeIntents.count(source->actor)&&
    (liveAnimalWaveBody(s,source->actor,source->body)||homeReturnCensus(s,0,source->actor))&&
    spatialReadBody(source->body,current)&&current.kind==1&&current.flags==1&&current.r==source->radius;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_guardian_approach(double session,double actor,double body,double revocation,
    double targetId,double centerId,int count,double approachX,double approachZ,double yaw,double phase,int wallBarrier){
  auto& s=state();
  if(s.proposalOpen||s.barrierProposal.pending||s.worldMutationPreview)return -4;
  if(!nav_animal_guardian_interrupt_current(session,actor,body,revocation)||
     s.guardianSource(actor)->exit||
     !integer(targetId)||!integer(centerId)||count<1||count>4096||!coordinate(approachX)||!coordinate(approachZ)||
     !std::isfinite(yaw)||phase!=s.guardianSource(actor)->phase)return -2;
  const auto target=s.targets.find(uint64_t(targetId)),center=s.targets.find(uint64_t(centerId));
  if(target==s.targets.end()||!target->second.active||center==s.targets.end()||!intactAttackCenter(center->second)||
     s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=float(approachZ)||
     s.attackRouteInput[size_t(count)*2-2]!=float(approachX))return -2;
  // The new target may be a defence between the landing and the farm.
  // Use the ordinary route's live gate or wall binding, just as at spawn.
  const auto gate=s.gates.find(target->first);
  const auto mechanism=gate==s.gates.end()?0:gate->second.mechanism;
  if(mechanism?wallBarrier||!intactAttackGate(s,target->second,mechanism):
     wallBarrier?!intactAttackSolidWall(s,target->second,wallBarrier):
     target!=center&&target->second.kind>=3)return -2;
  SpatialBodyView origin;
  if(!spatialReadBody(uint64_t(body),origin))return -2;
  const int status=requestAnimalAttackRoute(actor,targetId,centerId,origin,body,count,approachX,approachZ,
    s.guardianSource(actor)->entering?1:0,yaw,phase,false,mechanism,nullptr,0,wallBarrier);
  if(status==1)s.guardianInterrupts.erase(uint64_t(actor));
  return status;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_guardian_retreat(double session,double actor,double body,double revocation,
    double exitX,double exitZ,double yaw,double phase){
  if(!integer(actor))return -2;
  auto& s=state();const auto* source=s.guardianSource(actor);
  if(s.proposalOpen||s.barrierProposal.pending||s.worldMutationPreview)return -4;
  if(!nav_animal_guardian_interrupt_current(session,actor,body,revocation)||!source->exit||
     exitX!=(*source->exit)[0]||exitZ!=(*source->exit)[1]||!std::isfinite(yaw)||phase!=source->phase)return -2;
  SpatialBodyView origin;
  if(!spatialReadBody(source->body,origin))return -2;
  const auto request=std::make_shared<NativeAnimalRouteRequest>();
  request->actor=source->actor;request->body=source->body;request->at=s.effectiveTime;
  request->x=origin.x;request->z=origin.z;request->heading=yaw;request->phase=phase;request->radius=source->radius;
  request->targetX=exitX;request->targetZ=exitZ;
  const int status=planAnimalRetreat(request,actor,origin.x,origin.z,exitX,exitZ);
  if(status==1)s.guardianInterrupts.erase(uint64_t(actor));
  return status;
}
// Cold admission of the approach retained by a confirmed first worker hit.
EMSCRIPTEN_KEEPALIVE int nav_restore_encounter_approach(double session,double worker,double hit,double spawn,
    double actor,double targetId,double bodyId,int count,double approachX,double approachZ,
    double entering,double yaw,double phase,double gateId,double village,double homeX,double homeZ){
  if((gateId!=0&&!integer(gateId))||!integer(village)||!coordinate(homeX)||!coordinate(homeZ))return -1;
  const RestoredFlightHome home{uint64_t(gateId),uint64_t(village),homeX,homeZ};
  auto& s=state();auto& source=s.restoredEncounterWorker;
  if(session!=double(s.session)||!integer(spawn)||!integer(actor)||!integer(targetId)||!integer(bodyId)||
     count<1||count>4096||!coordinate(approachX)||!coordinate(approachZ)||
     (entering!=0&&entering!=1)||!std::isfinite(yaw)||!std::isfinite(phase)||phase<0)return -1;
  if(s.causalClock||s.executionEnabled||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||
     !s.activeIntents.empty()||!s.finishedAnimalStrikes.empty()||s.encounterRetreat||
     !restoredFlightHomeCurrent(s,home)||
     spatial_body_count()!=2||spatial_execution_profile_kind()!=1)return -4;
  const auto target=s.targets.find(uint64_t(targetId));SpatialBodyView origin;
  if(!source||source->recovered||source->approach||hit!=spawn+1||actor==worker||bodyId==double(source->body)||
     nav_restored_encounter_worker_current(worker,hit)!=1||target==s.targets.end()||
     !intactAttackCenter(target->second)||!spatialReadBody(uint64_t(bodyId),origin)||origin.kind!=1||origin.flags!=1||
     s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=float(approachZ)||
     s.attackRouteInput[size_t(count)*2-2]!=float(approachX))return -2;
  const int status=requestAnimalAttackRoute(actor,targetId,targetId,origin,bodyId,count,approachX,approachZ,entering,yaw,phase);
  if(status==1){
    source->spawn=uint64_t(spawn);
    source->approach=s.activeIntents.at(uint64_t(actor)).animalRouteRequest;
    source->flightHome=home;
  }
  return status;
}
struct FarmBirthSavedStrike {
  double attack,clip,duration,remaining;
  int repeat=0;
};
// Recreate the stopped worker and its peer in a fresh native epoch.
static int restoreFarmBirth(double session,double worker,double hit,double spawn,
    double actor,double targetId,double bodyId,double approachX,double approachZ,double yaw,double phase,
    double fallEnd,double getUpEnd,double village,double homeX,double homeZ,const FarmBirthSavedStrike* strike,const FarmBirthSavedHomeProgram* savedHome=nullptr){
  auto& s=state();const auto& source=s.restoredEncounterWorker;
  const int repeat=strike?strike->repeat:0;
  if(spatial_world_biome()!=1||session!=double(s.session)||!integer(worker)||!integer(hit)||!integer(spawn)||hit!=spawn+1||
     !integer(actor)||actor==worker||!integer(targetId)||!integer(bodyId)||!integer(village)||
     !coordinate(approachX)||!coordinate(approachZ)||!coordinate(homeX)||!coordinate(homeZ)||
     !std::isfinite(yaw)||!std::isfinite(phase)||phase<0||
     !std::isfinite(fallEnd)||!std::isfinite(getUpEnd)||(!repeat&&fallEnd<=s.effectiveTime)||fallEnd-s.effectiveTime>8||
     (!savedHome&&s.effectiveTime>=getUpEnd)||
     getUpEnd-fallEnd<.5||getUpEnd-fallEnd>5)return -1;
  if(s.causalClock||s.executionEnabled||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||
     s.farmBirthContact||!s.activeIntents.empty()||!s.finishedAnimalStrikes.empty()||s.encounterRetreat||
     !s.gates.empty()||spatial_body_count()!=2||spatial_execution_profile_kind()!=1)return -4;
  const auto target=s.targets.find(uint64_t(targetId));
  const auto person=s.workers.find(uint64_t(worker));
  SpatialBodyView origin;
  if(!source||source->recovered||source->approach||nav_restored_encounter_worker_current(worker,hit)!=1||
     bodyId==double(source->body)||person==s.workers.end()||person->second.actionActive||person->second.inactiveSequence||
     person->second.x!=source->x||person->second.z!=source->z||
     target==s.targets.end()||!intactAttackCenter(target->second)||!spatialReadBody(uint64_t(bodyId),origin)||
     origin.kind!=1||origin.flags!=1)return -2;
  const float goalX=float(approachX),goalZ=float(approachZ);
  if(spatial_animal_attack_segment_clear(origin.x,origin.z,goalX,goalZ,origin.r)!=1)return -3;
  if(strike){
    if(origin.x!=goalX||origin.z!=goalZ||
       !farmBirthSavedStrikeWindow(repeat,savedHome!=nullptr,s.effectiveTime,strike->duration,strike->remaining,fallEnd,getUpEnd))return -3;
  }else if(std::hypot(double(goalX)-origin.x,double(goalZ)-origin.z)>3.8*(fallEnd-s.effectiveTime))return -3;
  if(savedHome){
    RouteSlot proof;
    const int proven=proveFarmBirthSavedHome(s,*source,uint64_t(bodyId),homeX,homeZ,getUpEnd,s.effectiveTime+strike->remaining,*savedHome,proof);
    if(proven!=1)return proven;
  }
  if(strike){
    ActiveIntent action{uint64_t(actor),0,uint64_t(targetId),PlanningState::ActionActive,
      0,0,lazy_route_revision(),true,false};
    action.profile=lazy_selected_context();
    action.approachX=goalX;action.approachZ=goalZ;action.approachRadius=float(origin.r);action.approachKnown=true;
    s.activeIntents.emplace(action.actor,action);
    s.byTarget[action.target].insert(action.actor);
  }else s.attackRouteInput={goalX,goalZ};
  const int requested=strike?requestRestoredAnimalStrike(actor,session,bodyId,targetId,strike->attack,strike->clip,
    strike->duration,strike->remaining,phase,yaw,0,nullptr,true):
    requestAnimalAttackRoute(actor,targetId,targetId,origin,bodyId,1,approachX,approachZ,0,yaw,phase);
  if(requested!=1){
    if(strike){
      releaseIntent(s,uint64_t(actor),PlanningState::Cancelled,false);
      s.activeIntents.erase(uint64_t(actor));
    }
    return requested;
  }
  auto home=std::make_shared<NativeHomeResourceRequest>();
  home->actor=source->actor;home->body=source->body;home->session=s.session;home->raidSpawnSequence=uint64_t(spawn);
  home->village=uint64_t(village);home->homeX=homeX;home->homeZ=homeZ;home->profile=1;
  home->yaw=source->yaw;
  home->runPhase=source->runPhase;home->walkPhase=source->walkPhase;home->carryPhase=source->carryPhase;home->runRemaining=source->runRemaining;
  ActiveIntent stopped;
  stopped.actor=source->actor;stopped.profile=home->profile;stopped.state=PlanningState::NeedsPlan;
  s.activeIntents.emplace(stopped.actor,std::move(stopped));
  person->second.eligible=false;
  FarmBirthContact birth{};
  birth.home=home;birth.animal=uint64_t(actor);birth.animalBody=uint64_t(bodyId);birth.hit=uint64_t(hit);
  birth.animalRadius=origin.r;
  birth.at=birth.from=s.effectiveTime;birth.resultX=source->x;birth.resultZ=source->z;birth.world=executionWorldStamp();
  const auto& animalIntent=s.activeIntents.at(birth.animal);
  if(repeat)birth.stationary=animalIntent.restoredAnimalStrike->source;
  else birth.approach=strike?animalIntent.restoredAnimalStrike->source:animalIntent.animalRouteRequest;
  birth.approachGoal={goalX,goalZ};
  if(savedHome)birth.restoredHome=*savedHome;
  birth.fallEnd=fallEnd;birth.getUpEnd=getUpEnd;
  s.farmBirthContact=std::move(birth);
  s.restoredEncounterWorker.reset();
  return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_restore_farm_birth_approach(double session,double worker,double hit,double spawn,
    double actor,double targetId,double bodyId,double approachX,double approachZ,double yaw,double phase,
    double fallEnd,double getUpEnd,double village,double homeX,double homeZ){
  return restoreFarmBirth(session,worker,hit,spawn,actor,targetId,bodyId,approachX,approachZ,yaw,phase,
    fallEnd,getUpEnd,village,homeX,homeZ,nullptr);
}
EMSCRIPTEN_KEEPALIVE double* nav_farm_birth_restored_home_input(int count){
 if(count<11||count>8201||count%2!=1)return nullptr;
 auto& input=state().gateInput;
 input.resize(size_t(count));
 return input.data();
}
EMSCRIPTEN_KEEPALIVE int nav_restore_farm_birth_strike(double session,double worker,double hit,double spawn,
    double actor,double targetId,double bodyId,double approachX,double approachZ,double yaw,double phase,
    double fallEnd,double getUpEnd,double village,double homeX,double homeZ,
    double attack,double clip,double duration,double remaining,double confirmed,double homeValues){
 // The ordinal is logical history. A concurrent Home has its own source,
 // and is proved from its start pose and corridor in restoreFarmBirth.
 if((confirmed!=0&&confirmed!=1&&confirmed!=2)||(homeValues!=0&&confirmed!=2))return -1;
 const FarmBirthSavedStrike strike{attack,clip,duration,remaining,int(confirmed)};
 if(homeValues==0)return restoreFarmBirth(session,worker,hit,spawn,actor,targetId,bodyId,approachX,approachZ,yaw,phase,
   fallEnd,getUpEnd,village,homeX,homeZ,&strike);
 const auto& data=state().gateInput;
 if(homeValues!=double(data.size())||data.size()<11||data.size()>8201||data.size()%2!=1||
    !std::all_of(data.begin()+9,data.end(),[](double n){return coordinate(n)&&n==double(float(n));}))return -1;
 FarmBirthSavedHomeProgram home{data[0],data[1],data[2],data[3],data[4],data[5],data[6],data[7],data[8],{}};
 home.points.assign(data.begin()+9,data.end());
 return restoreFarmBirth(session,worker,hit,spawn,actor,targetId,bodyId,approachX,approachZ,yaw,phase,
   fallEnd,getUpEnd,village,homeX,homeZ,&strike,&home);
}
EMSCRIPTEN_KEEPALIVE int nav_farm_birth_restored_home_request(double session,double worker,double hit,double attack,double strikeTicket,double exitRemaining){
 auto& s=state();auto& birth=s.farmBirthContact;
 if(session!=double(s.session)||!integer(attack)||!integer(strikeTicket)||!std::isfinite(exitRemaining)||exitRemaining<0||exitRemaining>.24||!birth||!birth->restoredHome||birth->flightHome||
    !birth->home||worker!=double(birth->home->actor)||hit!=double(birth->hit)||!s.causalClock||!s.clockPaused||
    s.effectiveTime!=s.clockThrough||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||
    nav_farm_birth_contact_current(worker,double(birth->home->body),hit)!=1)return -2;
 const auto* strike=farmBirthGetUpStrike(s,*birth,uint64_t(attack),uint64_t(strikeTicket),s.effectiveTime);
 if(!strike||strike->header[15]!=s.effectiveTime)return -2;
 const auto& home=*birth->home;
 const RestoredEncounterWorker cut{home.actor,home.body,birth->hit,birth->resultX,birth->resultZ,home.yaw,
  home.runPhase,home.walkPhase,home.carryPhase,home.runRemaining,true};
 RouteSlot verified;
 if(proveFarmBirthSavedHome(s,cut,birth->animalBody,home.homeX,home.homeZ,birth->getUpEnd,strike->header[16],*birth->restoredHome,verified)!=1)return -3;
 const int result=declareEncounterHome(s,cut,home.village,home.homeX,home.homeZ,home.profile,exitRemaining,{},home.raidSpawnSequence);
 if(result==1){
  birth->flightHome=s.activeIntents.at(home.actor).homeRequest;
  birth->restoredHomeStrike={uint64_t(attack),uint64_t(strikeTicket)};
 }
 return result;
}
// A live birth publishes the initial resource request without an executable route.
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_center_birth(double session,double actor,double targetId,double bodyId,
    int count,double approachX,double approachZ,double yaw,double phase){
  auto& s=state();
  if(!integer(session)||!integer(actor)||!integer(targetId)||!integer(bodyId)||
     count<=0||!coordinate(approachX)||!coordinate(approachZ)||
     !std::isfinite(yaw)||!std::isfinite(phase)||phase<0)return -1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  const auto target=s.targets.find(uint64_t(targetId));
  SpatialBodyView origin;
  if(s.session!=session||!homeReturnCensus(s,0,uint64_t(actor))||s.activeIntents.count(uint64_t(actor))||!s.finishedAnimalStrikes.empty()||
     target==s.targets.end()||!intactAttackCenter(target->second)||
     !spatialReadBody(uint64_t(bodyId),origin)||origin.kind!=1||origin.flags!=1)return -2;
  return requestAnimalAttackRoute(actor,targetId,targetId,origin,bodyId,count,approachX,approachZ,1,yaw,phase);
}
// Birth and retargeting both keep the selected service point. Rebuild only
// the corridor when the coarse route crosses the mechanism's swept volume.
static int certifiedGateApproach(IntentState& s,uint64_t target,uint64_t mechanism,
    const SpatialBodyView& origin,int count,float goalX,float goalZ){
  if(!spatialAnimalProfileMatches(origin.r))return 0;
  const auto clear=[&](double x,double z,double nx,double nz,double radius){
    return (mechanism?attackGateSegmentClear(target,mechanism,x,z,nx,nz,radius):
      spatial_animal_attack_segment_clear(x,z,nx,nz,radius))==1;
  };
  if(!clear(goalX,goalZ,goalX,goalZ,origin.r))return 0;
  double x=origin.x,z=origin.z;
  for(int i=0;i<count;i++){
    const double nx=s.attackRouteInput[size_t(i)*2],nz=s.attackRouteInput[size_t(i)*2+1];
    if(!clear(x,z,nx,nz,origin.r)){
      const int alternative=spatialWorldGateSuccessorRoute(float(origin.x),float(origin.z),goalX,goalZ,origin.r,clear);
      const float* points=spatial_world_route_ptr();
      if(alternative<=0||alternative>4096||!points||
         points[alternative*2-2]!=goalX||points[alternative*2-1]!=goalZ)return 0;
      s.attackRouteInput.assign(points,points+size_t(alternative)*2);
      return alternative;
    }
    x=nx;z=nz;
  }
  return count;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_sheltered_gate_birth(double session,double actor,double targetId,double mechanism,
    double centerId,double bodyId,int count,double approachX,double approachZ,double yaw,double phase,double worker){
  auto& s=state();
  if(session!=double(s.session)||!integer(actor)||!integer(targetId)||!integer(mechanism)||!integer(centerId)||
     !integer(bodyId)||!integer(worker)||actor==worker||targetId==centerId||count<1||count>4096||
     !coordinate(approachX)||!coordinate(approachZ)||!std::isfinite(yaw)||!std::isfinite(phase)||phase<0)return -1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  const auto target=s.targets.find(uint64_t(targetId)),center=s.targets.find(uint64_t(centerId));
  SpatialBodyView origin;
  const bool palisade=shelteredAttackPalisade(s,uint64_t(targetId),uint64_t(mechanism));
  const float goalX=float(approachX),goalZ=float(approachZ);
  if(!palisade||!s.causalClock||!s.activeIntents.empty()||!s.finishedAnimalStrikes.empty()||
     !restoredGateHomeCurrent(s,uint64_t(worker),uint64_t(centerId))||
     target==s.targets.end()||!intactAttackGate(s,target->second,uint64_t(mechanism))||
     center==s.targets.end()||!intactAttackCenter(center->second)||
     !spatialReadBody(uint64_t(bodyId),origin)||origin.kind!=1||origin.flags!=1||
     s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=goalZ||
     s.attackRouteInput[size_t(count)*2-2]!=goalX)return -2;
  const int certifiedCount=certifiedGateApproach(s,uint64_t(targetId),uint64_t(mechanism),origin,count,goalX,goalZ);
  if(!certifiedCount)return -6;
  return requestAnimalAttackRoute(actor,targetId,centerId,origin,bodyId,certifiedCount,approachX,approachZ,
    1,yaw,phase,false,uint64_t(mechanism),nullptr,uint64_t(worker));
}
EMSCRIPTEN_KEEPALIVE int nav_animal_restore_solid_wall_retreat(double session,double actor,double body,double entity,int barrier,
    double center,double exitX,double exitZ,double phase,double yaw){
 auto& s=state();
 if(session!=double(s.session)||!integer(actor)||!integer(body)||!integer(entity)||!integer(center)||barrier<=0)return -1;
 const auto wall=s.targets.find(uint64_t(entity));
 if(!shelteredAttackActors(s,uint64_t(center))||wall==s.targets.end()||
    !wall->second.active||!wall->second.damageKnown||wall->second.kind!=3||wall->second.status!=1||
    s.gates.count(uint64_t(entity))||
    !spatialDefenseBarrierMatches(barrier,wall->second.x,wall->second.z,wall->second.shape*1.09,
      .22*wall->second.wallDepthScale,wall->second.yaw))return -2;
 const int restored=nav_animal_restore_retreat_request(actor,session,body,exitX,exitZ,phase,yaw);
 if(restored==1){
   auto& request=s.activeIntents.at(uint64_t(actor)).animalRouteRequest;
   request->sourceCollapseWall=uint64_t(entity);
   request->sourceCollapseBarrier=barrier;
 }
 return restored;
}
static int shelteredWallRoute(double session,double actor,double targetId,int barrier,
    double centerId,double bodyId,int count,double approachX,double approachZ,double yaw,double phase,int entering,bool cold){
 auto& s=state();
 if(session!=double(s.session)||!integer(actor)||!integer(targetId)||!integer(centerId)||
    !integer(bodyId)||targetId==centerId||count<1||count>4096||(entering!=0&&entering!=1)||
    !coordinate(approachX)||!coordinate(approachZ)||!std::isfinite(yaw)||!std::isfinite(phase)||phase<0)return -1;
 if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 const auto wall=s.targets.find(uint64_t(targetId)),center=s.targets.find(uint64_t(centerId));
 SpatialBodyView origin;
 if((cold?s.causalClock||s.executionEnabled:!s.causalClock)||!shelteredAttackActors(s,uint64_t(centerId))||s.workers.count(uint64_t(actor))||
    !s.activeIntents.empty()||!s.finishedAnimalStrikes.empty()||
    wall==s.targets.end()||!intactAttackSolidWall(s,wall->second,barrier)||
    center==s.targets.end()||!intactAttackCenter(center->second)||
    !spatialReadBody(uint64_t(bodyId),origin)||origin.kind!=1||origin.flags!=1||!spatialAnimalProfileMatches(origin.r)||
    s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=float(approachZ)||
    s.attackRouteInput[size_t(count)*2-2]!=float(approachX))return -2;
 return requestAnimalAttackRoute(actor,targetId,centerId,origin,bodyId,count,approachX,approachZ,entering,yaw,phase,
   false,0,nullptr,0,barrier);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_sheltered_wall_birth(double session,double actor,double targetId,int barrier,
    double centerId,double bodyId,int count,double approachX,double approachZ,double yaw,double phase){
 return shelteredWallRoute(session,actor,targetId,barrier,centerId,bodyId,count,approachX,approachZ,yaw,phase,1,false);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_restore_sheltered_wall_route(double session,double actor,double targetId,int barrier,
    double centerId,double bodyId,int count,double approachX,double approachZ,double yaw,double phase,int entering){
 return shelteredWallRoute(session,actor,targetId,barrier,centerId,bodyId,count,approachX,approachZ,yaw,phase,entering,true);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_finished_wall(double actor,double attack,double targetId){
 auto& s=state();
 if(!integer(actor)||!integer(attack)||!integer(targetId))return -1;
 if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 if(nav_animal_finished_strike_snapshot(actor)!=1)return -2;
 const auto& finished=s.finishedAnimalStrikes.at(uint64_t(actor));
 const auto wall=s.targets.find(finished.target),center=s.targets.find(finished.center);
 SpatialBodyView origin;
 if(!s.causalClock||!shelteredWallOwner(s,uint64_t(actor),finished.body,finished.center)||
    finished.attack!=attack||finished.target!=targetId||
    wall==s.targets.end()||!intactAttackSolidWall(s,wall->second,finished.wallBarrier)||
    center==s.targets.end()||!intactAttackCenter(center->second)||!spatialReadBody(finished.body,origin))return -2;
 return requestAnimalAttackRoute(actor,targetId,double(finished.center),origin,double(finished.body),0,finished.x,finished.z,
   0,finished.yaw,finished.phase,false,0,nullptr,0,finished.wallBarrier);
}

EMSCRIPTEN_KEEPALIVE int nav_animal_plan_crop_birth(double session,double actor,double targetId,double centerId,
    double bodyId,int count,double approachX,double approachZ,double yaw,double phase){
  auto& s=state();
  if(!integer(session)||!integer(actor)||!integer(targetId)||!integer(centerId)||!integer(bodyId)||
     count<1||count>4096||!coordinate(approachX)||!coordinate(approachZ)||
     !std::isfinite(yaw)||!std::isfinite(phase)||phase<0)return -1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  const auto target=s.targets.find(uint64_t(targetId)),center=s.targets.find(uint64_t(centerId));
  SpatialBodyView origin;
  // Terrain variants share the crop contract. The execution sweep checks
  // the actual support, water, barriers and bodies along the route.
  if(s.session!=session||!s.causalClock||!homeReturnCensus(s,0,uint64_t(actor))||s.activeIntents.count(uint64_t(actor))||
     !s.finishedAnimalStrikes.empty()||target==s.targets.end()||!target->second.active||target->second.kind>=3||
     center==s.targets.end()||!intactAttackCenter(center->second)||
     !spatialReadBody(uint64_t(bodyId),origin)||origin.kind!=1||origin.flags!=1||
     s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=float(approachZ)||
     s.attackRouteInput[size_t(count)*2-2]!=float(approachX))return -2;
  return requestAnimalAttackRoute(actor,targetId,centerId,origin,bodyId,count,approachX,approachZ,1,yaw,phase);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_flight_center(double session,double actor,double targetId,double bodyId,
    int count,double approachX,double approachZ,double yaw,double phase,double worker,double sourceSequence){
  auto& s=state();
  if(!integer(session)||!integer(actor)||!integer(targetId)||!integer(bodyId)||actor==worker||
     count<=0||!coordinate(approachX)||!coordinate(approachZ)||
     !std::isfinite(yaw)||!std::isfinite(phase)||phase<0)return -1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  const auto target=s.targets.find(uint64_t(targetId));
  SpatialBodyView origin;
  const int biome=spatial_world_biome();
  if((biome!=0&&biome!=1&&!separatedCenterFlightBiome(biome))||s.activeIntents.size()!=1||!s.finishedAnimalStrikes.empty()||
     target==s.targets.end()||!intactAttackCenter(target->second)||
     !spatialReadBody(uint64_t(bodyId),origin)||origin.kind!=1||origin.flags!=1||
     flightCropOriginClear(session,worker,sourceSequence,origin.x,origin.z,origin.r,2,biome)!=1)return -2;
  if(biome==1&&!s.gates.empty()&&s.attackRouteInput.size()==size_t(count)*2){
    // The coarse path can cut a moving gate envelope when it approaches
    // the center from the other side. Keep the chosen service point and
    // use the existing swept search before publishing the pending corridor.
    double x=origin.x,z=origin.z;
    for(int i=0;i<count;i++){
      const float nx=s.attackRouteInput[i*2],nz=s.attackRouteInput[i*2+1];
      if(spatial_animal_attack_segment_clear(x,z,nx,nz,origin.r)!=1){
        const int swept=spatial_world_animal_retreat_route(float(origin.x),float(origin.z),float(approachX),float(approachZ),origin.r);
        if(swept<=0||swept>4096)break;
        const float* points=spatial_world_route_ptr();
        if(points[swept*2-2]!=float(approachX)||points[swept*2-1]!=float(approachZ))break;
        s.attackRouteInput.assign(points,points+size_t(swept)*2);count=swept;
        break;
      }
      x=nx;z=nz;
    }
  }
  return requestAnimalAttackRoute(actor,targetId,targetId,origin,bodyId,count,approachX,approachZ,1,yaw,phase);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_flight_gate(double session,double actor,double targetId,double mechanism,
    double centerId,double bodyId,int count,double approachX,double approachZ,double yaw,double phase,
    double worker,double sourceSequence){
  auto& s=state();
  if(!integer(session)||!integer(actor)||!integer(targetId)||!integer(mechanism)||!integer(centerId)||
     !integer(bodyId)||!integer(worker)||!integer(sourceSequence)||actor==worker||targetId==centerId||
     count<1||count>4096||!coordinate(approachX)||!coordinate(approachZ)||
     !std::isfinite(yaw)||!std::isfinite(phase)||phase<0)return -1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  const auto target=s.targets.find(uint64_t(targetId)),center=s.targets.find(uint64_t(centerId));
  const auto civil=s.activeIntents.find(uint64_t(worker));
  SpatialBodyView origin;
  const int biome=spatial_world_biome();
  if((biome!=1&&!separatedCenterFlightBiome(biome))||!s.causalClock||s.activeIntents.size()!=1||!s.finishedAnimalStrikes.empty()||
     civil==s.activeIntents.end()||!civil->second.homeRequest||!civil->second.homeRequest->homeFlightSourceSequence||
     target==s.targets.end()||!intactAttackGate(s,target->second,uint64_t(mechanism))||
     center==s.targets.end()||!intactAttackCenter(center->second)||
     !spatialReadBody(uint64_t(bodyId),origin)||origin.kind!=1||origin.flags!=1||
     s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=float(approachZ)||
     s.attackRouteInput[size_t(count)*2-2]!=float(approachX)||
     flightCropOriginClear(session,worker,sourceSequence,origin.x,origin.z,origin.r,2,biome)!=1)return -2;
  const int certified=certifiedGateApproach(s,uint64_t(targetId),uint64_t(mechanism),origin,count,float(approachX),float(approachZ));
  if(!certified)return -6;
  return requestAnimalAttackRoute(actor,targetId,centerId,origin,bodyId,certified,approachX,approachZ,
    1,yaw,phase,false,uint64_t(mechanism),civil->second.homeRequest);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_restore_gate_route(double session,double actor,double targetId,double mechanism,
    double centerId,double bodyId,int count,double approachX,double approachZ,double yaw,double phase,
    double worker,double entering){
  auto& s=state();
  if(session!=double(s.session)||!integer(actor)||!integer(targetId)||!integer(mechanism)||!integer(centerId)||
     !integer(bodyId)||!integer(worker)||actor==worker||targetId==centerId||(entering!=0&&entering!=1)||
     count<1||count>4096||!coordinate(approachX)||!coordinate(approachZ)||
     !std::isfinite(yaw)||!std::isfinite(phase)||phase<0)return -1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  const auto target=s.targets.find(uint64_t(targetId)),center=s.targets.find(uint64_t(centerId));
  SpatialBodyView origin;
  if(s.causalClock||s.executionEnabled||!s.activeIntents.empty()||
     !restoredGateHomeCurrent(s,uint64_t(worker),uint64_t(centerId))||
     target==s.targets.end()||!intactAttackGate(s,target->second,uint64_t(mechanism))||
     center==s.targets.end()||!intactAttackCenter(center->second)||
     !spatialReadBody(uint64_t(bodyId),origin)||origin.kind!=1||origin.flags!=1||
     s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=float(approachZ)||
     s.attackRouteInput[size_t(count)*2-2]!=float(approachX))return -2;
  return requestAnimalAttackRoute(actor,targetId,centerId,origin,bodyId,count,approachX,approachZ,
    entering,yaw,phase,false,uint64_t(mechanism),nullptr,uint64_t(worker));
}
EMSCRIPTEN_KEEPALIVE int nav_animal_bind_restored_palisade_after_wall(double session,double actor,double entity,int barrier){
   auto& s=state();
   if(session!=double(s.session)||!integer(actor)||!integer(entity)||barrier<=0)return -1;
   if(s.causalClock||s.executionEnabled||s.proposalOpen||s.barrierProposal.pending||s.worldMutationPreview)return -4;
   const auto intent=s.activeIntents.find(uint64_t(actor));
   const auto wall=s.targets.find(uint64_t(entity));
   if(intent==s.activeIntents.end()||s.activeIntents.size()!=1||
      wall==s.targets.end()||!wall->second.active||!wall->second.damageKnown||wall->second.kind!=3||wall->second.status!=1||
      s.gates.count(uint64_t(entity))||!spatialDefenseBarrierMatches(barrier,wall->second.x,wall->second.z,wall->second.shape*1.09,
        .22*wall->second.wallDepthScale,wall->second.yaw))return -2;
   auto& owner=intent->second;
   const auto& strike=owner.restoredAnimalStrike;
   if(strike?!restoredAnimalStrikeCurrent(s,owner,false):!animalRouteRequestCurrent(s,owner))return -2;
   const auto& source=strike?strike->source:owner.animalRouteRequest;
   const auto target=s.targets.find(source->target);
   const bool neighbor=source->target!=uint64_t(entity)&&source->wallBarrier!=barrier&&target!=s.targets.end()&&
     intactAttackSolidWall(s,target->second,source->wallBarrier);
   const bool gate=!strike&&source->restoredGateWorker&&shelteredAttackPalisade(s,source->attackGate,source->attackGateMechanism);
   if(source->entering||source->sourceCollapseWall||!shelteredAttackActors(s,source->center)||!(neighbor||gate))return -2;
   auto request=strike?std::make_shared<NativeAnimalRouteRequest>(*source):owner.animalRouteRequest;
   request->sourceCollapseWall=uint64_t(entity);
   request->sourceCollapseBarrier=barrier;
   if(strike){
     auto restored=std::make_shared<RestoredAnimalStrike>(*strike);
     restored->source=std::move(request);
     owner.restoredAnimalStrike=std::move(restored);
   }
   return 1;
 }
 EMSCRIPTEN_KEEPALIVE int nav_animal_bind_restored_gate_collapse(double session,double actor,double gateId,double mechanism,double worker){
 auto& s=state();
 if(session!=double(s.session)||!integer(actor)||!integer(gateId)||!integer(mechanism)||!integer(worker)||actor==worker)return -1;
 if(s.causalClock||s.executionEnabled||s.proposalOpen||s.barrierProposal.pending||s.worldMutationPreview)return -4;
 const auto intent=s.activeIntents.find(uint64_t(actor));
 const auto gate=s.gates.find(uint64_t(gateId));
 const auto wall=s.targets.find(uint64_t(gateId));
 const bool palisade=shelteredAttackPalisade(s,uint64_t(gateId),uint64_t(mechanism));
 const auto home=intent!=s.activeIntents.end()&&intent->second.animalRouteRequest?
   restoredCarryFlightHome(s,uint64_t(actor),intent->second.animalRouteRequest->body):nullptr;
 const bool pairedHome=home&&home->actor==uint64_t(worker);
 if(intent==s.activeIntents.end()||gate==s.gates.end()||
    gate->second.mechanism!=uint64_t(mechanism)||gate->second.status!=0||
    gate->second.from!=gate->second.target||!gate->second.crossings.empty()||
    wall==s.targets.end()||!wall->second.active||!wall->second.damageKnown||
    wall->second.kind!=3||wall->second.status!=1||
    (palisade?wall->second.hp<0||wall->second.hp>wall->second.maxHp*.2+1e-9:wall->second.hp!=0))return -2;
 for(const auto& [id,peer]:s.gates)if(id!=uint64_t(gateId)){
   const auto target=s.targets.find(id);
   if(peer.status!=0||peer.from!=peer.target||(!pairedHome&&peer.target!=0&&peer.target!=1)||!peer.crossings.empty()||
      target==s.targets.end()||!target->second.active||!target->second.damageKnown||
      target->second.kind!=3||target->second.status!=0||target->second.hp<=0)return -2;
 }
 auto& current=intent->second;
 auto& request=current.animalRouteRequest;
 const auto civil=s.workers.find(uint64_t(worker));
 const bool paired=request&&pairedHome&&civil!=s.workers.end()&&civil->second.center==request->center;
 if(!request||request->collapsingGateSource||current.retreat||!(request->attackCenter||palisade&&request->wallBarrier)||
    current.slot>=s.routeSlots.size()||(!paired&&(s.activeIntents.size()!=1||
      !restoredGateHomeCurrent(s,uint64_t(worker),request->center))))return -2;
 const auto& route=s.routeSlots[current.slot];
 double x=request->x,z=request->z;
 for(size_t i=0;i<route.points.size();i+=2){
   const double nx=route.points[i],nz=route.points[i+1];
   if(attackGateSegmentClear(uint64_t(gateId),uint64_t(mechanism),x,z,nx,nz,request->radius)!=1)return -5;
   x=nx;z=nz;
 }
 auto dependency=std::make_shared<NativeAnimalRouteRequest>();
 dependency->actor=request->actor;dependency->body=request->body;dependency->center=request->center;
 dependency->attackGate=uint64_t(gateId);dependency->attackGateMechanism=uint64_t(mechanism);
 if(paired){
   dependency->gateFlightHome=home;
   request->gateFlightHome=home;
 }else dependency->restoredGateWorker=uint64_t(worker);
 request->collapsingGateSource=std::move(dependency);
 request->restoredCollapsingGate=true;
 return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_moving_home_crop(double session,double actor,double targetId,double centerId,
    double bodyId,int count,double approachX,double approachZ,double yaw,double phase,double worker,double sourceSequence){
  auto& s=state();
  if(!integer(session)||!integer(actor)||!integer(targetId)||!integer(centerId)||!integer(bodyId)||
     !integer(worker)||!integer(sourceSequence)||actor==worker||
     count<1||count>4096||!coordinate(approachX)||!coordinate(approachZ)||
     !std::isfinite(yaw)||!std::isfinite(phase)||phase<0)return -1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  const auto target=s.targets.find(uint64_t(targetId)),center=s.targets.find(uint64_t(centerId));
  SpatialBodyView origin;
 const int biome=spatial_world_biome();
 const auto carryHome=currentCarryFlightHome(s,uint64_t(worker),uint64_t(sourceSequence));
  if((biome!=5&&!carryHome)||!s.causalClock||s.activeIntents.size()!=1||!s.finishedAnimalStrikes.empty()||
     target==s.targets.end()||!target->second.active||target->second.kind>=3||center==s.targets.end()||!intactAttackCenter(center->second)||
     !spatialReadBody(uint64_t(bodyId),origin)||origin.kind!=1||origin.flags!=1||
     flightCropOriginClear(session,worker,sourceSequence,origin.x,origin.z,origin.r,2,biome)!=1||
     s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=float(approachZ)||
     s.attackRouteInput[size_t(count)*2-2]!=float(approachX))return -2;
  const int status=requestAnimalAttackRoute(actor,targetId,centerId,origin,bodyId,count,approachX,approachZ,1,yaw,phase);
 if(status==1&&carryHome)s.activeIntents.at(uint64_t(actor)).animalRouteRequest->carryFlightHome=carryHome;
 return status;
}
// A target can survive a direct strike (including a shielded crop).
// Keep the exported ABI and re-certify the same standing site and body.
// A strike at a shield boundary has its own contact and expiry contract.
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_finished_center(double actorId,double attackId,double targetId,double approachX,double approachZ){
  auto& s=state();
  if(!integer(actorId)||!integer(attackId)||!integer(targetId)||
     !coordinate(approachX)||!coordinate(approachZ))return -1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  if(nav_animal_finished_strike_snapshot(actorId)!=1)return 0;
  const auto& finished=s.finishedAnimalStrikes.at(uint64_t(actorId));
  const auto target=s.targets.find(finished.target);
  if(finished.attack!=attackId||finished.target!=targetId||finished.covered||
     target==s.targets.end()||!target->second.active||
     (finished.target==finished.center?!intactAttackCenter(target->second):
       target->second.kind!=1&&target->second.kind!=2)||
     finished.x!=float(approachX)||finished.z!=float(approachZ))return -2;
  SpatialBodyView origin;
  if(!spatialReadBody(finished.body,origin))return -2;
  auto& birth=s.farmBirthContact;
  const bool birthRepeat=birth&&birth->animal==uint64_t(actorId);
  if(birthRepeat){
    const auto& predecessor=birth->stationary?birth->stationary:birth->approach;
    if(!predecessor||finished.attack!=birth->acquiredAttack||finished.ticket!=birth->acquiredTicket||
       finished.body!=birth->animalBody||finished.target!=predecessor->target||finished.flightHome||finished.covered||
       finished.x!=birth->approachGoal[0]||finished.z!=birth->approachGoal[1]||s.clockThrough!=finished.at||
       s.effectiveTime<=finished.at||s.effectiveTime-finished.at>.021||s.effectiveTime>=birth->getUpEnd||
       birth->rootExit||birth->flightHome||executionWorldStamp()!=birth->world||spatial_body_count()!=2||
       nav_farm_birth_contact_current(double(birth->home->actor),double(birth->home->body),double(birth->hit))!=1)return -2;
  }
  const int result=requestAnimalAttackRoute(actorId,targetId,double(finished.center),origin,double(finished.body),0,
    approachX,approachZ,0,finished.yaw,finished.phase);
  if(result==1&&birthRepeat){
    birth->stationary=s.activeIntents.at(birth->animal).animalRouteRequest;
    birth->approach.reset();
    birth->acquiredAttack=birth->acquiredTicket=0;
  }
  return result;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_palisade_after_wall(double actor,double attack,double targetId,double mechanism,
     double worker,int count,double approachX,double approachZ){
   auto& s=state();
   if(!integer(actor)||!integer(attack)||!integer(targetId)||!integer(mechanism)||!integer(worker)||
      count<1||count>4096||!coordinate(approachX)||!coordinate(approachZ))return -1;
   if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
   if(!s.causalClock||!shelteredAttackPalisade(s,uint64_t(targetId),uint64_t(mechanism))||
      nav_animal_finished_strike_snapshot(actor)!=1)return -2;
   const auto& finished=s.finishedAnimalStrikes.at(uint64_t(actor));
   const auto wall=s.targets.find(finished.target),target=s.targets.find(uint64_t(targetId));
   const auto oldWall=finished.target;
   const auto barrier=finished.wallBarrier;
   SpatialBodyView origin;
   if(finished.attack!=attack||!barrier||oldWall==targetId||
      !restoredGateHomeCurrent(s,uint64_t(worker),finished.center)||
      wall==s.targets.end()||!wall->second.active||!wall->second.damageKnown||wall->second.kind!=3||wall->second.status!=1||
      s.gates.count(oldWall)||!spatialDefenseBarrierMatches(barrier,wall->second.x,wall->second.z,wall->second.shape*1.09,
        .22*wall->second.wallDepthScale,wall->second.yaw)||
      target==s.targets.end()||!intactAttackGate(s,target->second,uint64_t(mechanism))||
      !spatialReadBody(finished.body,origin)||origin.kind!=1||origin.flags!=1||
      s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=float(approachZ)||
      s.attackRouteInput[size_t(count)*2-2]!=float(approachX))return -2;
   const int certified=certifiedGateApproach(s,uint64_t(targetId),uint64_t(mechanism),origin,count,float(approachX),float(approachZ));
   if(!certified)return -6;
   const int result=requestAnimalAttackRoute(actor,targetId,double(finished.center),origin,double(finished.body),certified,
     approachX,approachZ,0,finished.yaw,finished.phase,false,uint64_t(mechanism),nullptr,uint64_t(worker));
   if(result==1){
     auto& request=s.activeIntents.at(uint64_t(actor)).animalRouteRequest;
     request->sourceCollapseWall=oldWall;
     request->sourceCollapseBarrier=barrier;
   }
   return result;
 }
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_wall_after_wall(double actor,double attack,double targetId,int targetBarrier,
    int count,double approachX,double approachZ){
  auto& s=state();
  if(!integer(actor)||!integer(attack)||!integer(targetId)||targetBarrier<=0||
     count<1||count>4096||!coordinate(approachX)||!coordinate(approachZ))return -1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  if(!s.causalClock||nav_animal_finished_strike_snapshot(actor)!=1)return -2;
  const auto& finished=s.finishedAnimalStrikes.at(uint64_t(actor));
  const uint64_t oldWall=finished.target;
  const int oldBarrier=finished.wallBarrier;
  const auto wall=s.targets.find(oldWall),target=s.targets.find(uint64_t(targetId));
  const auto& gate=finished.gateSource;
  const bool palisade=gate&&gate->attackGate==oldWall&&shelteredAttackPalisade(s,oldWall,gate->attackGateMechanism)&&
    s.gates.at(oldWall).crossings.empty()&&gateMotionEnd(s.gates.at(oldWall))<=s.clockThrough&&gateFlightHomeRetired(s,*gate);
  const bool fixed=oldBarrier&&oldBarrier!=targetBarrier&&wall!=s.targets.end()&&!s.gates.count(oldWall)&&
    spatialDefenseBarrierMatches(oldBarrier,wall->second.x,wall->second.z,wall->second.shape*1.09,
      .22*wall->second.wallDepthScale,wall->second.yaw);
  SpatialBodyView origin;
  if(finished.attack!=attack||!(fixed||palisade)||oldWall==targetId||
     !shelteredWallOwner(s,finished.actor,finished.body,finished.center)||wall==s.targets.end()||
     !wall->second.active||!wall->second.damageKnown||wall->second.kind!=3||wall->second.status!=1||
     target==s.targets.end()||!intactAttackSolidWall(s,target->second,targetBarrier)||
     !spatialReadBody(finished.body,origin)||origin.kind!=1||origin.flags!=1||!spatialAnimalProfileMatches(origin.r)||
     s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=float(approachZ)||
     s.attackRouteInput[size_t(count)*2-2]!=float(approachX))return -2;
  double x=origin.x,z=origin.z;
  const auto clear=[&](double fromX,double fromZ,double toX,double toZ,double radius){
    return (palisade?attackGateSegmentClear(oldWall,gate->attackGateMechanism,fromX,fromZ,toX,toZ,radius):
      spatial_animal_attack_segment_clear(fromX,fromZ,toX,toZ,radius))==1;
  };
  for(int index=0;index<count;++index){
    const double nx=s.attackRouteInput[size_t(index)*2],nz=s.attackRouteInput[size_t(index)*2+1];
    if(!clear(x,z,nx,nz,origin.r)){
      if(!palisade)return -6;
      const int swept=spatialWorldGateSuccessorRoute(origin.x,origin.z,approachX,approachZ,origin.r,clear);
      const float* points=spatial_world_route_ptr();
      if(swept<=0||swept>4096||!points||points[swept*2-2]!=float(approachX)||points[swept*2-1]!=float(approachZ))return -6;
      s.attackRouteInput.assign(points,points+size_t(swept)*2);count=swept;
      break;
    }
    x=nx;z=nz;
  }
  const int result=requestAnimalAttackRoute(actor,targetId,double(finished.center),origin,double(finished.body),count,
    approachX,approachZ,0,finished.yaw,finished.phase,false,0,nullptr,0,targetBarrier);
  if(result==1){
    auto& request=s.activeIntents.at(uint64_t(actor)).animalRouteRequest;
    if(palisade)request->collapsingGateSource=gate;
    else{request->sourceCollapseWall=oldWall;request->sourceCollapseBarrier=oldBarrier;}
  }
  return result;
}

 EMSCRIPTEN_KEEPALIVE int nav_animal_plan_finished_gate(double actorId,double attackId,double targetId){
  auto& s=state();
  if(!integer(actorId)||!integer(attackId)||!integer(targetId))return -1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  if(nav_animal_finished_strike_snapshot(actorId)!=1)return -2;
  const auto& finished=s.finishedAnimalStrikes.at(uint64_t(actorId));
  const auto& gate=finished.gateSource;
  const auto target=s.targets.find(finished.target),center=s.targets.find(finished.center);
  SpatialBodyView origin;
  if(!gate||finished.attack!=attackId||finished.target!=targetId||
     (!gateFlightHomeRetired(s,*gate)&&!finishedGateFlightHomeCurrent(s,finished,*gate))||
     target==s.targets.end()||!intactAttackGate(s,target->second,gate->attackGateMechanism)||
     center==s.targets.end()||!intactAttackCenter(center->second)||!spatialReadBody(finished.body,origin))return -2;
  return requestAnimalAttackRoute(actorId,targetId,double(finished.center),origin,double(finished.body),0,
    finished.x,finished.z,0,finished.yaw,finished.phase,false,gate->attackGateMechanism,gate->gateFlightHome,gate->restoredGateWorker);
}
// During collapse a center can retain positive HP. After removal only
// the registered wave body may reuse that stationary strike.
static bool lostStrikeCenter(const IntentState& s,const FinishedAnimalStrike& strike){
  if(strike.target!=strike.center)return false;
  const auto site=s.targets.find(strike.target);
  if(site==s.targets.end()||site->second.kind!=4||!site->second.damageKnown)return false;
  const auto& t=site->second;
  return (t.active&&t.status==1)||(t.status==2&&t.hp==0&&liveAnimalWaveBody(s,strike.actor,strike.body));
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_center_after_collapse(double actor,double attack,double targetId,int count,
                                                            double approachX,double approachZ){
  auto& s=state();
  if(!integer(actor)||!integer(attack)||!integer(targetId)||count<1||count>4096||
     !coordinate(approachX)||!coordinate(approachZ))return -1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  if(nav_animal_finished_strike_snapshot(actor)!=1)return 0;
  const auto& finished=s.finishedAnimalStrikes.at(uint64_t(actor));
  const auto previous=s.targets.find(finished.target),target=s.targets.find(uint64_t(targetId));
  SpatialBodyView origin;
  const auto& gateSource=finished.gateSource;
  const auto gate=s.gates.find(finished.target);
  const bool gateSuccessor=gateSource&&finished.center==targetId&&gate!=s.gates.end()&&
    gate->second.mechanism==gateSource->attackGateMechanism&&gate->second.crossings.empty()&&
    gateMotionEnd(gate->second)<=s.clockThrough&&(gateFlightHomeRetired(s,*gateSource)||
      finishedGateFlightHomeCurrent(s,finished,*gateSource));
  const bool gateRetired=gateSource&&finished.retiredGateTicket>finished.ticket&&finished.center==targetId&&
    gate==s.gates.end()&&gateSource->attackGate==finished.target&&gateFlightHomeRetired(s,*gateSource)&&
    (previous==s.targets.end()||(previous->second.kind==3&&previous->second.damageKnown&&previous->second.status==2));
  const bool wallLost=finished.wallBarrier&&previous!=s.targets.end()&&previous->second.kind==3&&
    previous->second.damageKnown&&
    ((previous->second.status==1&&previous->second.active)||
     (previous->second.status==2&&previous->second.hp==0&&liveAnimalWaveBody(s,finished.actor,finished.body)))&&
    !s.gates.count(finished.target)&&shelteredWallOwner(s,finished.actor,finished.body,finished.center);
  const bool previousMatches=wallLost||gateRetired||(gateSuccessor?
    previous!=s.targets.end()&&previous->second.active&&previous->second.damageKnown&&
      previous->second.status==1&&previous->second.kind==3:lostStrikeCenter(s,finished));
  if(finished.attack!=attack||finished.target==targetId||!previousMatches||
     target==s.targets.end()||!intactAttackCenter(target->second)||
     s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=float(approachZ)||
     s.attackRouteInput[size_t(count)*2-2]!=float(approachX)||!spatialReadBody(finished.body,origin))return -2;
  const auto pendingGate=gateSuccessor?finished.gateSource:nullptr;
  if((pendingGate&&s.gates.size()>1)||gateRetired||wallLost){
    count=certifiedGateApproach(s,finished.target,pendingGate?pendingGate->attackGateMechanism:0,
      origin,count,float(approachX),float(approachZ));
    if(!count)return -6;
  }
  const int result=requestAnimalAttackRoute(actor,targetId,targetId,origin,double(finished.body),count,
    approachX,approachZ,0,finished.yaw,finished.phase);
  if(result==1&&pendingGate)s.activeIntents.at(uint64_t(actor)).animalRouteRequest->collapsingGateSource=pendingGate;
  return result;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_center_after_crop(double actor,double attack,double centerId,
    int count,double approachX,double approachZ){
  auto& s=state();
  if(!integer(actor)||!integer(attack)||!integer(centerId)||count<1||count>4096||
     !coordinate(approachX)||!coordinate(approachZ))return -1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  if(nav_animal_finished_strike_snapshot(actor)!=1)return 0;
  const auto& finished=s.finishedAnimalStrikes.at(uint64_t(actor));
  const auto& home=finished.flightHome;
  const bool movingFlight=s.activeIntents.size()==1&&spatial_body_count()==2&&home&&home->requestSource&&
     movingHomeFlightSource(*home->requestSource)&&nativeHomeBodyCurrent(s,s.activeIntents.begin()->second)&&
     s.routeSlots[s.activeIntents.begin()->second.slot].homeBinding==home;
  const bool wave=liveAnimalWaveBody(s,uint64_t(actor),finished.body);
  if((!s.activeIntents.empty()||spatial_body_count()!=1)&&!movingFlight&&!wave)return 0;
  const auto center=s.targets.find(uint64_t(centerId));
  SpatialBodyView origin;
  if(finished.attack!=attack||(!wave&&finished.center!=centerId)||finished.target==finished.center||finished.covered||
     s.targets.count(finished.target)||center==s.targets.end()||!intactAttackCenter(center->second)||
     s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=float(approachZ)||
     s.attackRouteInput[size_t(count)*2-2]!=float(approachX)||!spatialReadBody(finished.body,origin))return -2;
  if(wave&&!s.gates.empty()){
    count=certifiedGateApproach(s,uint64_t(centerId),0,origin,count,float(approachX),float(approachZ));
    if(!count)return -6;
  }
  return requestAnimalAttackRoute(actor,centerId,centerId,origin,double(finished.body),count,
    approachX,approachZ,0,finished.yaw,finished.phase);
}
// Both continuations start from the finished strike's exact body and lease.
// Only an installed matching Shield permits another strike at the old site.
static int continueProtectedCrop(double actor,double attack,double target,double polygon,
                                bool expired,double approachX,double approachZ){
  auto& s=state();
  if(!integer(actor)||!integer(attack)||!integer(target)||!integer(polygon))return -1;
  if(s.proposalOpen||s.barrierProposal.pending||s.worldMutationPreview)return -4;
  if(nav_animal_finished_strike_snapshot(actor)!=1)return 0;
  const auto& h=s.finishedAnimalStrikes.at(uint64_t(actor));
  const auto& q=h.covered;
  const auto t=s.targets.find(h.target),c=s.targets.find(h.center);
  if(!q||h.attack!=attack||h.target!=target||q->shieldPolygon!=polygon||
     t==s.targets.end()||!t->second.active||t->second.kind>=3||t->second.x!=q->targetX||t->second.z!=q->targetZ||
     c==s.targets.end()||!c->second.active||c->second.x!=q->centerX||c->second.z!=q->centerZ)return -2;
  int count=0;
  if(expired){
    if(!spatialShieldPolygonAbsent(q->shieldPolygon)||!coordinate(approachX)||!coordinate(approachZ)||
       std::abs(std::hypot(approachX-q->targetX,approachZ-q->targetZ)-(h.radius+.6))>1e-8)return -2;
    count=spatial_world_route_cached(float(h.x),float(h.z),float(approachX),float(approachZ));
    if(count<=0||count>4096)return count<0?3:0;
    const auto* route=spatial_world_route_ptr();
    if(route[count*2-2]!=float(approachX)||route[count*2-1]!=float(approachZ))return 0;
    double x=h.x,z=h.z;
    for(int k=0;k<count;k++){
      const double nx=route[k*2],nz=route[k*2+1];
      const int clear=spatial_animal_attack_segment_clear(x,z,nx,nz,h.radius);
      if(clear!=1)return clear==-1?3:0;
      x=nx;z=nz;
    }
    s.attackRouteInput.assign(route,route+count*2);
  }else{
    if(!spatialShieldFootprintCurrent(q->shieldPolygon,q->shieldX,q->shieldZ,q->shieldRadius))return -2;
    approachX=h.x;approachZ=h.z;
  }
  const int site=registerAttackSite(actor,target,h.x,h.z,count,approachX,approachZ,h.radius,0,false);
  if(site!=1)return site;
  const int requested=nav_animal_route_request(actor,h.body,h.center,0,h.yaw,h.phase);
  if(requested!=1){releaseIntent(s,h.actor,PlanningState::Cancelled,false);s.activeIntents.erase(h.actor);return requested;}
  if(!expired){
    auto& next=*s.activeIntents.at(h.actor).animalRouteRequest;
    next.shieldPolygon=q->shieldPolygon;next.shieldX=q->shieldX;next.shieldZ=q->shieldZ;next.shieldRadius=q->shieldRadius;
  }
  return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_repeat_protected_strike(double actor,double attack,double target,double polygon){
  return continueProtectedCrop(actor,attack,target,polygon,false,0,0);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_reapproach_expired_crop(double actor,double attack,double target,double polygon,
                                                          double approachX,double approachZ){
  return continueProtectedCrop(actor,attack,target,polygon,true,approachX,approachZ);
}
// Capture only crop groups whose interaction regions were proven unreachable
// when this wall intention began. A later topology event can then ask whether
// the animal gained a new agricultural opportunity without probing crops on
// ordinary ticks or treating unknown sectors as a sealed enclosure.
int nav_intent_track_wall_opportunities(double actorId,double startX,
                                        double startZ,double radius){
  if(!integer(actorId)||!coordinate(startX)||!coordinate(startZ)||
     !std::isfinite(radius)||radius<=0||radius>2)return -1;
  IntentState& s=state();const auto found=s.activeIntents.find(uint64_t(actorId));
  if(found==s.activeIntents.end()||!found->second.animal||
     found->second.profile!=lazy_selected_context())return -2;
  const auto target=s.targets.find(found->second.target);
  if(target==s.targets.end()||target->second.kind!=3)return -2;
  int x=0,z=0;
  if(!attackSourceAnchor(startX,startZ,x,z))return -1;
  rebuildCropGroups(s);
  ActiveIntent& intent=found->second;
  for(uint64_t group:intent.blockedCropGroups){
    auto it=s.byBlockedCropGroup.find(group);
    if(it!=s.byBlockedCropGroup.end()){
      it->second.erase(intent.actor);
      if(it->second.empty())s.byBlockedCropGroup.erase(it);
    }
  }
  intent.blockedCropGroups.clear();
  for(CropGroup& group:s.cropGroups)
    if(attackGroupAccess(s,group,float(radius),x,z)==0){
      intent.blockedCropGroups.push_back(group.id);
      s.byBlockedCropGroup[group.id].insert(intent.actor);
    }
  return int(intent.blockedCropGroups.size());
}
// Return only wall intentions that depended on a proven blocked crop group.
// The caller supplies current continuous positions for this small candidate
// set; no all-animal scan is needed when a barrier changes.
int nav_intent_wall_opportunity_candidates(){
  IntentState& s=state();std::set<uint64_t> actors;
  for(const auto& [group,dependents]:s.byBlockedCropGroup)
    actors.insert(dependents.begin(),dependents.end());
  s.wallOpportunityActors.assign(actors.begin(),actors.end());
  return int(s.wallOpportunityActors.size());
}
const double* nav_intent_wall_opportunity_candidates_ptr(){
  return state().wallOpportunityActors.data();
}
// Called only after a confirmed barrier/topology event. A newly reachable
// group is a reason to reconsider a wall target; this is not a crop route or
// a speculative change to the active reservation.
int nav_intent_reconsider_wall_opportunity(double actorId,double startX,
                                           double startZ,double radius){
  if(!integer(actorId)||!coordinate(startX)||!coordinate(startZ)||
     !std::isfinite(radius)||radius<=0||radius>2)return -1;
  IntentState& s=state();const auto found=s.activeIntents.find(uint64_t(actorId));
  if(found==s.activeIntents.end()||!found->second.animal||
     found->second.profile!=lazy_selected_context())return -2;
  ActiveIntent& intent=found->second;
  if(intent.tacticalPending)return 1;
  if(intent.blockedCropGroups.empty())return 0;
  int x=0,z=0;
  if(!attackSourceAnchor(startX,startZ,x,z))return -1;
  rebuildCropGroups(s);
  for(CropGroup& group:s.cropGroups)
    if(std::find(intent.blockedCropGroups.begin(),
                 intent.blockedCropGroups.end(),group.id)!=
       intent.blockedCropGroups.end()&&
       attackGroupAccess(s,group,float(radius),x,z)==1){
      intent.tacticalPending=true;
      return 1;
    }
  return 0;
}
// One event-triggered crop intention: group value -> reachable interaction
// region -> individual crop -> native route and lease. No tick-time polling or
// per-crop graph searches are needed for a sealed group. Ambiguous geometry
// returns unknown so the established selector can handle it during migration.
const double* nav_intent_attack_result_ptr(){return state().attackResult.data();}
const double* nav_intent_wall_attack_result_ptr(){
  return state().wallAttackResult.data();
}
double* nav_intent_attack_blockers_ptr(int count){
  if(count<0||count>100000)return nullptr;
  IntentState& s=state();s.attackBlockers.resize(size_t(count)*3);
  return s.attackBlockers.data();
}
double* nav_intent_attack_reserved_targets_ptr(int count){
  if(count<0||count>100000)return nullptr;
  IntentState& s=state();s.attackReservedTargets.resize(size_t(count));
  return s.attackReservedTargets.data();
}
struct AnimalCropStart { double body, center, yaw, phase; bool entering; bool deferRequest=false; };
static int planAttackCrop(double actorId,double startX,double startZ,
                                double radius,int cropsEligible,int blockerCount,
                                int reservedTargetCount,int timingMode,const AnimalCropStart* start,bool finishedStrike=false){
  IntentState& s=state();s.attackResult.fill(0);s.timingRejection=0;
  if(!integer(actorId)||!coordinate(startX)||!coordinate(startZ)||
     !std::isfinite(radius)||radius<=0||radius>2||
     (cropsEligible!=0&&cropsEligible!=1)||
     blockerCount<0||blockerCount>100000||
     s.attackBlockers.size()!=size_t(blockerCount)*3||
     reservedTargetCount<0||reservedTargetCount>100000||
     s.attackReservedTargets.size()!=size_t(reservedTargetCount)||
      lazy_selected_context()==1||(timingMode!=0&&timingMode!=1))return -1;
  for(int i=0;i<blockerCount;i++){
    const size_t offset=size_t(i)*3;
    if(!coordinate(s.attackBlockers[offset])||
       !coordinate(s.attackBlockers[offset+1])||
       !std::isfinite(s.attackBlockers[offset+2])||
       s.attackBlockers[offset+2]<=0||s.attackBlockers[offset+2]>2)return -1;
  }
  std::unordered_set<uint64_t> transientLeases;
  transientLeases.reserve(size_t(reservedTargetCount));
  for(int i=0;i<reservedTargetCount;i++){
    const double id=s.attackReservedTargets[size_t(i)];
    if(!integer(id))return -1;
    transientLeases.insert(uint64_t(id));
  }
  const uint64_t actor=uint64_t(actorId);
  if(s.activeIntents.count(actor))return -2;
  // A strike successor cannot declare a route until the other proposal leaves the slot.
  if(finishedStrike&&cropsEligible&&(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)){
    s.attackResult[0]=3;
    return 3;
  }
  s.planningCallsByActor[actor]++;
  if(!cropsEligible)return 0;
  rebuildCropGroups(s);
  if(s.cropGroups.empty())return 0;
  struct Anchor {int x,z;double distance;};
  std::vector<Anchor> starts;
  for(int x:{int(std::floor(startX)),int(std::ceil(startX))})
    for(int z:{int(std::floor(startZ)),int(std::ceil(startZ))})
      if(spatial_local_clear(float(startX),float(startZ),float(x),float(z))&&
         lazy_weak_region(x,z)>=0)
        starts.push_back({x,z,std::hypot(startX-x,startZ-z)});
  if(starts.empty()){
    s.attackResult[0]=3;s.attackResult[7]=1;return 3;
  }
  std::sort(starts.begin(),starts.end(),[](const Anchor& a,const Anchor& b){
    if(a.distance!=b.distance)return a.distance<b.distance;
    return a.x!=b.x?a.x<b.x:a.z<b.z;
  });
  const Anchor source=starts.front();
  bool unknown=false,eligible=false,occupied=false;
  // Diagnostic bits only; they do not change the planner's tri-state result.
  // 1 source connector, 2 region connectivity, 4 crop sites, 8 route,
  // 16 connected candidates whose bounded local search did not finish.
  int unknownCauses=0;
  int regionQueries=0,routeQueries=0,preferredTrials=0,siteTrials=0;
  int lastRouteCount=std::numeric_limits<int>::min();
  int lastPreferredRouteCount=std::numeric_limits<int>::min();
  int lastRegisterResult=std::numeric_limits<int>::min();
  uint64_t firstCandidateCrop=0;
  const auto leased=[&](uint64_t cropId){
    if(transientLeases.count(cropId))return true;
    const auto owners=s.byTarget.find(cropId);
    if(owners==s.byTarget.end())return false;
    for(uint64_t owner:owners->second){
      const auto active=s.activeIntents.find(owner);
      if(active!=s.activeIntents.end()&&active->second.animal&&
         active->second.lease)return true;
    }
    return false;
  };
  for(CropGroup& group:s.cropGroups){
    for(uint64_t cropId:group.crops)if(s.targets.at(cropId).active){
      if(leased(cropId))occupied=true;
      else eligible=true;
    }
    const AttackSiteCache& cache=attackSitesFor(s,group,float(radius));
    std::unordered_set<uint64_t> located;
    std::vector<const AttackSite*> candidates;
    for(const auto& [region,sites]:cache.byRegion){
      for(const AttackSite& site:sites)located.insert(site.crop);
      const AttackSite& first=sites.front();
      regionQueries++;
      const int connected=lazy_connected(source.x,source.z,first.x,first.z);
      if(connected<0){
        unknown=true;unknownCauses|=2;
        // Preserve every native connectivity reason encountered across groups.
        // Reasons are 0..10; bits 8..18 are reserved for this diagnostic.
        const int reason=lazy_connected_reason();
        if(reason>=0&&reason<=10)unknownCauses|=1<<(8+reason);
        if(reason==8&&!s.attackResult[12]&&
           lazy_connected_frontier_valid()){
          s.attackResult[10]=lazy_connected_frontier_x();
          s.attackResult[11]=lazy_connected_frontier_z();
          s.attackResult[12]=1;
        }
        continue;
      }
      if(!connected)continue;
      for(const AttackSite& site:sites)candidates.push_back(&site);
    }
    if(located.size()<group.crops.size()){
      unknown=true;unknownCauses|=4;
    }
    std::sort(candidates.begin(),candidates.end(),[&](const AttackSite* a,
                                                       const AttackSite* b){
      const Target& left=s.targets.at(a->crop),&right=s.targets.at(b->crop);
      const double dl=std::hypot(left.x-startX,left.z-startZ);
      const double dr=std::hypot(right.x-startX,right.z-startZ);
      if(dl!=dr)return dl<dr;
      if(a->crop!=b->crop)return a->crop<b->crop;
      const double al=std::hypot(a->px-startX,a->pz-startZ);
      const double ar=std::hypot(b->px-startX,b->pz-startZ);
      return al!=ar?al<ar:a->region<b->region;
    });
    int attempted=0;
    bool groupRouteAttempted=false;
    std::unordered_set<uint64_t> preferredTried;
    const auto tryPoint=[&](const Target& crop,float px,float pz){
      for(int i=0;i<blockerCount;i++){
        const size_t offset=size_t(i)*3;
        if(std::hypot(s.attackBlockers[offset]-double(px),
                      s.attackBlockers[offset+1]-double(pz))<
           radius+s.attackBlockers[offset+2]-1e-8){
          occupied=true;return false;
        }
      }
      for(const auto& [owner,intent]:s.activeIntents){
        if(owner==actor||!intent.animal||!intent.approachKnown||
           intent.state==PlanningState::Cancelled)continue;
        if(std::hypot(double(intent.approachX)-px,
                      double(intent.approachZ)-pz)<
           double(intent.approachRadius)+radius+0.1){
          occupied=true;return false;
        }
      }
      groupRouteAttempted=true;
      routeQueries++;
      // A graph path alone can commit an unreachable service point near
      // a leaf. Include the same body sweep as the route lease here, while
      // the selector can still offer another point on this crop.
      const int count=start&&!s.gates.empty()?
        spatial_world_animal_retreat_route(float(startX),float(startZ),px,pz,radius):
        spatial_world_route_cached(float(startX),float(startZ),px,pz);
      lastRouteCount=count;
      if(count<0){unknown=true;unknownCauses|=8;return false;}
      if(!count)return false;
      const float* route=spatial_world_route_ptr();
      s.attackRouteInput.assign(route,route+size_t(count)*2);
      lastRegisterResult=registerAttackSite(actorId,double(crop.id),
        startX,startZ,count,px,pz,radius,timingMode,!start);
      if(lastRegisterResult!=1)
        return false;
      if(start){
        // A selected site is not an executable corridor. Publish the
        // request only after both leases have been attached.
        const double center=start->center?start->center:double(crop.id);
        lastRegisterResult=requestAnimalRoute(actorId,start->body,center,start->entering,start->yaw,start->phase,
          start->deferRequest);
        if(lastRegisterResult!=1){
          releaseIntent(s,actor,PlanningState::Cancelled,false);
          s.activeIntents.erase(actor);
          return false;
        }
      }
      const ActiveIntent& intent=s.activeIntents.at(actor);
      s.attackResult={1,double(crop.id),double(px),double(pz),
        double(s.session),double(intent.slot),double(intent.generation),
        double(group.id),double(regionQueries),double(routeQueries)};
      return true;
    };
    for(const AttackSite* site:candidates){
      const Target& crop=s.targets.at(site->crop);
      if(!crop.active)continue;
      if(leased(crop.id)){occupied=true;continue;}
      if(attempted++>=16){
        // The bounded local search has learned no new topology if every
        // candidate was already leased by another active attacker.
        if(groupRouteAttempted){unknown=true;unknownCauses|=16;}
        else occupied=true;
        break;
      }
      if(!firstCandidateCrop)firstCandidateCrop=crop.id;
      if(preferredTried.insert(crop.id).second){
        const double angle=std::atan2(startX-crop.x,startZ-crop.z);
        const float px=float(crop.x+std::sin(angle)*(.6+radius));
        const float pz=float(crop.z+std::cos(angle)*(.6+radius));
        // The group is already known to have a reachable interaction region.
        // A fractional point may use another grid connector, or even a
        // physically clear direct segment, when its rounded cell appears
        // disconnected beside a newly opened wall corner. Let the native
        // route planner validate this one preferred point itself.
        preferredTrials++;
        const bool found=tryPoint(crop,px,pz);
        lastPreferredRouteCount=lastRouteCount;
        if(found)return 1;
      }
      siteTrials++;
      if(tryPoint(crop,site->px,site->pz))return 1;
    }
    // A connected region with no successful local route is inconclusive,
    // not proof that all other positions in that region are inaccessible.
    if(!candidates.empty()&&groupRouteAttempted){
      unknown=true;unknownCauses|=16;
    }
  }
  // A temporarily leased approach is an occupancy wait, never proof that
  // a sector is missing or that the crop group is physically sealed.
  s.attackResult[0]=unknown?3:occupied?4:eligible?2:0;
  s.attackResult[1]=double(firstCandidateCrop);
  s.attackResult[2]=preferredTrials;
  s.attackResult[3]=lastPreferredRouteCount;
  s.attackResult[4]=siteTrials;
  s.attackResult[5]=lastRouteCount;
  s.attackResult[6]=lastRegisterResult;
  s.attackResult[7]=unknownCauses;
  s.attackResult[8]=regionQueries;s.attackResult[9]=routeQueries;
  return int(s.attackResult[0]);
}
// Use the same lease and occupancy search for a body released by physics.
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_guardian_crop(double actor,double x,double z,double radius,
 int cropsEligible,int blockers,int reserved,int timed,double paceCenter,double session,double body,double revocation,double yaw,double phase){
  auto& s=state();
  if(!nav_animal_guardian_interrupt_current(session,actor,body,revocation)||timed!=0||!integer(paceCenter)||!std::isfinite(yaw))return -2;
  const auto* source=s.guardianSource(uint64_t(actor));
  SpatialBodyView origin;
  const auto site=s.targets.find(uint64_t(paceCenter));
  if(source->exit||phase!=source->phase||!spatialReadBody(source->body,origin)||x!=origin.x||z!=origin.z||radius!=origin.r||
     site==s.targets.end()||!intactAttackCenter(site->second))return -2;
  const AnimalCropStart start{body,paceCenter,yaw,phase,source->entering};
  const int result=planAttackCrop(actor,x,z,radius,cropsEligible,blockers,reserved,0,&start,true);
  if(result==1)s.guardianInterrupts.erase(uint64_t(actor));
  return result;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_finished_crop(double actor,double x,double z,double radius,
                                int cropsEligible,int blockers,int reserved,int timed,double paceCenter){
  if(nav_animal_finished_strike_snapshot(actor)!=1)return -2;
  const auto& finished=state().finishedAnimalStrikes.at(uint64_t(actor));
  if(x!=finished.x||z!=finished.z||radius!=finished.radius||timed!=0)return -2;
  auto& s=state();
  double center=finished.center==finished.target?0.:double(finished.center);
  if(liveAnimalWaveBody(s,finished.actor,finished.body)){
    if(finished.center==finished.target&&!lostStrikeCenter(s,finished))return -2;
    if(!integer(paceCenter))return -2;
    const auto site=s.targets.find(uint64_t(paceCenter));
    if(site==s.targets.end()||!wavePaceSite(s,finished.actor,finished.body,site->second))return -2;
    center=paceCenter;
  }
  const AnimalCropStart start{double(finished.body),center,finished.yaw,finished.phase,false};
  return planAttackCrop(actor,x,z,radius,cropsEligible,blockers,reserved,0,&start,true);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_flight_crop(double actor,double x,double z,double radius,
 int cropsEligible,int blockers,int reserved,int timed,double session,double worker,double seq,double body,double center,double yaw,double phase){
  SpatialBodyView v;
  if(timed!=0||!integer(actor)||actor==worker||!integer(body)||!integer(center)||!std::isfinite(yaw)||!std::isfinite(phase)||phase<0||
     !spatialReadBody(uint64_t(body),v)||v.kind!=1||v.flags!=1||v.x!=x||v.z!=z||v.r!=radius||
     !state().finishedAnimalStrikes.empty()||state().activeIntents.size()!=1||
     flightCropOriginClear(session,worker,seq,x,z,radius,2)!=1)return -2;
  const AnimalCropStart start{body,center,yaw,phase,true};
  return planAttackCrop(actor,x,z,radius,cropsEligible,blockers,reserved,0,&start);
}
// Share the roster input with cold loading. A live birth only uses it to
// validate new bodies belonging to the current wave birth boundary.
EMSCRIPTEN_KEEPALIVE int nav_animal_begin_wave_birth(double session,double event,int count){
  auto& s=state();
  if(session!=double(s.session)||!integer(event)||event<=double(s.liveAnimalWaveEvent)||count<1||count>int(s.coldAnimalBodyInput.size()/2))return -1;
  // Membership certifies the physical bodies. Each route still needs its
  // own terrain, swept clearance and target lease before the batch commits.
  if(!s.causalClock||s.proposalOpen||s.barrierProposal.pending||
     s.worldMutationPreview||!waveDefensesCurrent(s)||!s.finishedAnimalStrikes.empty()||
     !s.animalBirthBodies.empty()||!s.liveAnimalWaveBodies.empty()||!s.animalWaveWaits.empty()||!s.coldAnimalBodies.empty()||!s.suspendedBodies.empty()||
     s.reservedBodies.size()>s.coordinatedFlights.size()||count>spatial_body_count())return -2;
  std::map<uint64_t,uint64_t> owners;
  std::set<uint64_t> bodies;
  for(int i=0;i<count;i++){
    const double actor=s.coldAnimalBodyInput[2*i],id=s.coldAnimalBodyInput[2*i+1];
    SpatialBodyView body;
    if(!integer(actor)||!integer(id)||!owners.emplace(uint64_t(actor),uint64_t(id)).second||
       !bodies.insert(uint64_t(id)).second||!spatialReadBody(uint64_t(id),body)||
       body.kind!=1||body.flags!=1||!(body.r>0&&body.r<=2))return -2;
  }
  // Count only actors in this draft. A concurrent return must have a
  // separate current body and a Home source belonging to the same raid.
  for(const auto& [id,body]:owners)if(s.activeIntents.count(id)||s.workers.count(id))return -2;
  if(!homeReturnCensus(s,uint64_t(event),0,&owners))return -2;
  s.animalBirthBodies=std::move(owners);
  s.animalBirthEvent=uint64_t(event);
  return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_restore_wave_wait(double session,double event,double actor,double body,double since,
    double yaw,double phase,double exitX,double exitZ){
  auto& s=state();SpatialBodyView origin;
  if(session!=double(s.session)||!integer(event)||!integer(actor)||!integer(body)||!std::isfinite(since)||
     since<0||since>s.effectiveTime||!std::isfinite(yaw)||!std::isfinite(phase)||phase<0||!coordinate(exitX)||!coordinate(exitZ))return -1;
  if(s.causalClock||s.executionEnabled||s.proposalOpen||s.barrierProposal.pending||s.worldMutationPreview||
     !s.animalBirthBodies.empty()||!s.coldAnimalBodies.empty()||!s.liveAnimalWaveBodies.empty()||s.activeIntents.count(uint64_t(actor))||
     (!s.animalWaveWaits.empty()&&s.animalWaveWaits.begin()->second.event!=event)||
     !spatialReadBody(uint64_t(body),origin)||origin.kind!=1||origin.flags!=1||!(origin.r>0&&origin.r<=2))return -2;
  return s.animalWaveWaits.emplace(uint64_t(actor),IntentState::AnimalWaveWait{uint64_t(body),uint64_t(event),
    since,origin.x,origin.z,origin.r,yaw,phase,exitX,exitZ}).second?1:-2;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_stage_wave_wait(double session,double event,double actor,double body,double yaw,double phase,double exitX,double exitZ,double revocation){
  auto& s=state();SpatialBodyView origin;
  if(session!=double(s.session)||!integer(actor)||!integer(body)||
     !std::isfinite(yaw)||!std::isfinite(phase)||phase<0||!coordinate(exitX)||!coordinate(exitZ))return -1;
  const auto& bodies=revocation?s.liveAnimalWaveBodies:s.animalBirthBodies;
  const auto owner=bodies.find(uint64_t(actor));
  if(event!=double(revocation?s.liveAnimalWaveEvent:s.animalBirthEvent)||
     owner==bodies.end()||owner->second!=body||s.activeIntents.count(owner->first)||
     !spatialReadBody(owner->second,origin)||origin.kind!=1||origin.flags!=1)return -2;
  if(revocation&&(!nav_animal_guardian_interrupt_current(session,actor,body,revocation)||s.guardianSource(actor)->exit))return -2;
  if(!s.animalWaveWaits.emplace(owner->first,IntentState::AnimalWaveWait{owner->second,uint64_t(event),
    s.effectiveTime,origin.x,origin.z,origin.r,yaw,phase,exitX,exitZ}).second)return -2;
  if(revocation)s.guardianInterrupts.erase(owner->first);
  return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_wave_wait(double actor){
  auto& s=state();if(!integer(actor))return 0;
  const auto wait=animalWaveWaitSnapshot(s,uint64_t(actor));
  if(!wait)return 0;
  s.animalWaveWaitResult=*wait;
  return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_animal_wave_wait_ptr(){return state().animalWaveWaitResult.data();}
EMSCRIPTEN_KEEPALIVE const double* nav_wave_retreat_stop_ptr(double actor){
  if(nav_animal_wave_wait(actor)!=1)return nullptr;
  auto& s=state();const auto& wait=s.animalWaveWaits.at(uint64_t(actor));
  if(!wait.retreatStop)return nullptr;
  const auto& stop=*wait.retreatStop;
  s.waveRetreatStopResult={double(stop.blocker),double(stop.blockerBody),double(stop.assignment),
    double(stop.slot),double(stop.generation),stop.contact};
  return s.waveRetreatStopResult.data();
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_wave_birth_crop(double actor,double x,double z,double radius,
    int cropsEligible,int blockers,int reserved,int timed,double session,double event,double body,double center,double yaw,double phase){
  auto& s=state();SpatialBodyView origin;
  if(session!=double(s.session)||event!=double(s.animalBirthEvent)||timed!=0||
     !integer(actor)||!integer(body)||!integer(center)||!std::isfinite(yaw)||!std::isfinite(phase)||phase<0)return -1;
  const auto owner=s.animalBirthBodies.find(uint64_t(actor));
  const auto target=s.targets.find(uint64_t(center));
  if(owner==s.animalBirthBodies.end()||owner->second!=body||target==s.targets.end()||!intactAttackCenter(target->second)||
     !spatialReadBody(uint64_t(body),origin)||origin.x!=x||origin.z!=z||origin.r!=radius)return -2;
  const AnimalCropStart start{body,center,yaw,phase,true,true};
  return planAttackCrop(actor,x,z,radius,cropsEligible,blockers,reserved,0,&start);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_wave_wait_crop(double actor,double x,double z,double radius,
    int cropsEligible,int blockers,int reserved,int timed,double center){
  auto& s=state();
  if(timed!=0||!integer(center)||!s.causalClock||nav_animal_wave_wait(actor)!=1||!s.animalBirthBodies.empty())return -2;
  const auto& wait=s.animalWaveWaits.at(uint64_t(actor));
  const auto target=s.targets.find(uint64_t(center));
  if(x!=wait.x||z!=wait.z||radius!=wait.radius||target==s.targets.end()||!wavePaceSite(s,uint64_t(actor),wait.body,target->second))return -2;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return 4;
  const AnimalCropStart start{double(wait.body),center,wait.yaw,wait.phase,true,true};
  return planAttackCrop(actor,x,z,radius,cropsEligible,blockers,reserved,0,&start);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_accept_wave_wait_crop(double actor,double target){
  auto& s=state();if(!integer(actor)||!integer(target)||!s.causalClock||!s.animalBirthBodies.empty())return -1;
  const auto wait=s.animalWaveWaits.find(uint64_t(actor));
  const auto found=s.activeIntents.find(uint64_t(actor));
  if(wait==s.animalWaveWaits.end()||found==s.activeIntents.end()||!animalWaveWaitBodyCurrent(s,wait->second)||
     !animalRouteRequestCurrent(s,found->second))return -2;
  auto& intent=found->second;auto& q=*intent.animalRouteRequest;
  if(q.body!=wait->second.body||q.sequence||q.target!=uint64_t(target)||q.at!=s.effectiveTime||!q.entering||q.attackCenter)return -2;
  q.sequence=emitIntentChange(s,intent);s.animalWaveWaits.erase(wait);s.entityRevision++;
  return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_wave_wait_retreat(double session,double event,double actor){
  auto& s=state();
  if(session!=double(s.session)||!integer(event)||!s.causalClock||nav_animal_wave_wait(actor)!=1||!s.animalBirthBodies.empty())return -2;
  const auto& wait=s.animalWaveWaits.at(uint64_t(actor));
  if(event!=double(wait.event)||s.effectiveTime<=wait.at)return -2;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  const auto request=std::make_shared<NativeAnimalRouteRequest>();
  request->actor=uint64_t(actor);request->body=wait.body;request->at=s.effectiveTime;
  request->x=wait.x;request->z=wait.z;request->radius=wait.radius;
  request->heading=wait.yaw;request->phase=wait.phase;request->targetX=wait.exitX;request->targetZ=wait.exitZ;
  const int result=planAnimalRetreat(request,actor,wait.x,wait.z,wait.exitX,wait.exitZ);
  if(result==1){
    // The retained body owns this retreat even if an interrupted approach
    // had not yet consumed the actor's previous strike.
    s.finishedAnimalStrikes.erase(request->actor);
    s.animalWaveWaits.erase(request->actor);
  }
  return result;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_plan_wave_structure(double session,double event,double actor,double body,
    double center,double destination,int barrier,int count,double approachX,double approachZ,double yaw,double phase){
  auto& s=state();
  if(session!=double(s.session)||!integer(event)||!integer(actor)||!integer(body)||!integer(center)||
     !integer(destination)||barrier<0||count<1||count>4096||!coordinate(approachX)||!coordinate(approachZ)||!std::isfinite(yaw)||!std::isfinite(phase)||phase<0)
    return -1;
  if(!s.causalClock)return -2;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  const auto owner=s.animalBirthBodies.find(uint64_t(actor));
  const bool birth=owner!=s.animalBirthBodies.end()&&owner->second==body&&event==double(s.animalBirthEvent);
  const auto wait=s.animalWaveWaits.find(uint64_t(actor));
  const auto target=s.targets.find(uint64_t(center));
  const auto site=s.targets.find(uint64_t(destination));
  const auto mechanism=barrier?0:waveGateMechanism(s,uint64_t(destination));
  // Birth checks the complete wave and concurrent returns once at each end.
  // A later approach must still belong to that wave.
  if(site==s.targets.end()||!waveDefensesCurrent(s)||
     (!birth&&!liveAnimalWaveBody(s,uint64_t(actor),uint64_t(body)))||
     (barrier?!intactAttackSolidWall(s,site->second,barrier):destination!=center&&!mechanism))return -2;
  SpatialBodyView origin;
  if((!birth&&(!s.animalBirthBodies.empty()||wait==s.animalWaveWaits.end()||wait->second.event!=event||
      wait->second.body!=body||s.effectiveTime<=wait->second.at||wait->second.yaw!=yaw||wait->second.phase!=phase||
      !animalWaveWaitBodyCurrent(s,wait->second)))||
     s.activeIntents.count(uint64_t(actor))||target==s.targets.end()||!intactAttackCenter(target->second)||
     !spatialReadBody(uint64_t(body),origin)||origin.kind!=1||origin.flags!=1||
     s.attackRouteInput.size()!=size_t(count)*2||s.attackRouteInput.back()!=float(approachZ)||
     s.attackRouteInput[size_t(count)*2-2]!=float(approachX))return -2;
  if(!s.gates.empty()){
    count=certifiedGateApproach(s,uint64_t(destination),mechanism,origin,count,float(approachX),float(approachZ));
    if(!count)return -6;
  }
  const int result=requestAnimalAttackRoute(actor,destination,center,origin,body,count,approachX,approachZ,1,yaw,phase,
    true,mechanism,nullptr,0,barrier);
  if(result==1&&!birth){
    auto& intent=s.activeIntents.at(uint64_t(actor));
    intent.animalRouteRequest->sequence=emitIntentChange(s,intent);
    s.animalWaveWaits.erase(wait);s.entityRevision++;
  }
  return result;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_finish_wave_birth(double session,double event,int commit){
  auto& s=state();
  if(session!=double(s.session)||event!=double(s.animalBirthEvent)||s.animalBirthBodies.empty()||
     commit<0||commit>3)return -1;
  const bool retreatOnly=commit==2;
  const bool stationary=commit>=2;
  if(commit){
    if((s.animalWaveWaits.size()==s.animalBirthBodies.size())!=stationary||
       !homeReturnCensus(s,uint64_t(event),0,&s.animalBirthBodies))return -2;
    if(stationary){
      bool ruined=false,intact=false;
      for(const auto& [id,target]:s.targets){
        if(target.kind==4){
          if(!target.damageKnown)return -2;
          if(target.status==2&&target.hp==0)ruined=true;
          else if(intactAttackCenter(target)&&target.hp>0)intact=true;
          else return -2;
        }else if(retreatOnly&&target.active&&(target.kind==1||target.kind==2||target.kind==3))return -2;
      }
      if(retreatOnly?(!ruined||intact):!intact)return -2;
    }
    for(const auto& [actor,body]:s.animalBirthBodies){
      const auto wait=s.animalWaveWaits.find(actor);
      if(wait!=s.animalWaveWaits.end()){
        if(wait->second.body!=body||s.activeIntents.count(actor)||!animalWaveWaitBodyCurrent(s,wait->second))return -2;
        continue;
      }
      const auto found=s.activeIntents.find(actor);
      if(found==s.activeIntents.end()||!animalRouteRequestCurrent(s,found->second))return -2;
      const auto& request=*found->second.animalRouteRequest;
      if(request.body!=body||request.sequence||request.at!=s.effectiveTime||!request.entering)return -2;
    }
    for(const auto& [actor,body]:s.animalBirthBodies){
      if(s.animalWaveWaits.count(actor))continue;
      auto& intent=s.activeIntents.at(actor);
      intent.resourceRequestSequence=emitIntentChange(s,intent);
      intent.animalRouteRequest->sequence=intent.resourceRequestSequence;
    }
    if(stationary){
      // The stationary roster has no route request to carry its birth.
      ActiveIntent notice;
      notice.actor=s.animalBirthBodies.begin()->first;
      notice.topology=lazy_route_revision();
      emitIntentChange(s,notice);
    }
    s.liveAnimalWaveBodies=std::move(s.animalBirthBodies);
    s.liveAnimalWaveEvent=s.animalBirthEvent;
    s.entityRevision++;
  }else{
    for(const auto& [actor,body]:s.animalBirthBodies)if(s.activeIntents.count(actor)){
      releaseIntent(s,actor,PlanningState::Cancelled,false);
      s.activeIntents.erase(actor);
    }
    s.animalWaveWaits.clear();
  }
  s.animalBirthBodies.clear();s.animalBirthEvent=0;
  return 1;
}
int nav_intent_plan_attack_crop(double actorId,double startX,double startZ,
                                double radius,int cropsEligible,int blockerCount,
                                int reservedTargetCount,int timingMode=0){
  return planAttackCrop(actorId,startX,startZ,radius,cropsEligible,blockerCount,reservedTargetCount,timingMode,nullptr);
}
#ifdef WILD_DECLARATIVE_ATTACK
#ifdef WILD_DECLARATIVE_STATS
void nav_declarative_attack_wake_reset(){auto& s=state();s.attackWakeEvents=s.attackWakeVisits=s.attackWakeIdle=s.attackWakeTransitions=0;}
double nav_declarative_attack_wake_events(){return double(state().attackWakeEvents);}
double nav_declarative_attack_wake_visits(){return double(state().attackWakeVisits);}
double nav_declarative_attack_wake_idle(){return double(state().attackWakeIdle);}
double nav_declarative_attack_wake_transitions(){return double(state().attackWakeTransitions);}
#endif
// The embedding supplies current actor position and the existing transient
// collision/lease facts at an event boundary. No movement policy is replaced.
int nav_declarative_attack_declare(double actorId,double x,double z,double radius,
                                   int eligible,int blockers,int reserved){
  IntentState& s=state();
  if(!integer(actorId)||s.attackDeclarations.count(uint64_t(actorId)))return -2;
  const int profile=lazy_selected_context();
  const int result=nav_intent_plan_attack_crop(actorId,x,z,radius,eligible,blockers,reserved);
  if(result>=0)s.attackDeclarations.emplace(uint64_t(actorId),
    IntentState::AttackDeclaration{radius,profile,false});
  return result;
}
int nav_declarative_attack_present(double actorId){
  return integer(actorId)&&state().attackDeclarations.count(uint64_t(actorId))?1:0;
}
// Adopt an already restored crop route without changing its lease or route.
int nav_declarative_attack_adopt(double actorId,double radius){
  if(!integer(actorId)||!std::isfinite(radius)||radius<=0||radius>2)return -1;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  if(s.attackDeclarations.count(actor))return 0;
  const auto active=s.activeIntents.find(actor);
  if(active==s.activeIntents.end()||!active->second.animal||
     active->second.state!=PlanningState::RouteActive)return -2;
  const auto target=s.targets.find(active->second.target);
  if(target==s.targets.end()||!target->second.active||
     (target->second.kind!=1&&target->second.kind!=2))return -3;
  s.attackDeclarations.emplace(actor,IntentState::AttackDeclaration{
    radius,active->second.profile,false});return 1;
}
int nav_declarative_attack_reconcile(double actorId,double x,double z,
                                     int eligible,int blockers,int reserved){
  if(!integer(actorId)||!coordinate(x)||!coordinate(z)||
     (eligible!=0&&eligible!=1)||blockers<0||blockers>100000||
     reserved<0||reserved>100000)return -1;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  const auto declaration=s.attackDeclarations.find(actor);
  if(declaration==s.attackDeclarations.end())return -2;
  if(!declaration->second.dirty)return 5;
  if(lazy_selected_context()!=declaration->second.profile)return -3;
  if(!validAttackTransients(s,blockers,reserved))return -1;
  const auto active=s.activeIntents.find(actor);
  if(active!=s.activeIntents.end()){
    if(active->second.state==PlanningState::ActionActive)return 6;
    if(active->second.state!=PlanningState::NeedsPlan)return 7;
    const int result=nav_intent_replan_attack_route(actorId,x,z,
      active->second.approachX,active->second.approachZ);
    if(result==3&&spatial_world_route_reason()==0){
      // Preserve the existing raid ordering: release at this actor's action
      // boundary and choose a replacement at a later selection boundary.
      clearAttackDeadline(s,actor);
      declaration->second.blockedApproach=true;
      declaration->second.dirty=false;return 8;
    }
    if(result==1)clearAttackDeadline(s,actor);
    if(result>=0)declaration->second.dirty=false;
    return result;
  }
  const int result=nav_intent_plan_attack_crop(actorId,x,z,
    declaration->second.radius,eligible,blockers,reserved);
  if(result>=0)declaration->second.dirty=false;
  return result;
}
// Apply the blocked-approach transition at the same ordered actor boundary as
// the current raid policy. The high-level goal is retained for selection at
// the next boundary; other actors may claim their own reservations in between.
int nav_declarative_attack_release_blocked(double actorId){
  if(!integer(actorId))return -1;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  const auto declaration=s.attackDeclarations.find(actor);
  if(declaration==s.attackDeclarations.end()||!declaration->second.blockedApproach)return 0;
  const auto active=s.activeIntents.find(actor);
  if(active==s.activeIntents.end()||active->second.state==PlanningState::ActionActive)return -2;
  clearAttackDeadline(s,actor);releaseIntent(s,actor,PlanningState::Cancelled);
  s.activeIntents.erase(actor);declaration->second.blockedApproach=false;
  declaration->second.dirty=true;return 1;
}
int nav_declarative_attack_cancel(double actorId){
  if(!integer(actorId))return -1;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  const auto declaration=s.attackDeclarations.find(actor);
  if(declaration==s.attackDeclarations.end())return 0;
  const auto active=s.activeIntents.find(actor);
  if(active!=s.activeIntents.end()&&active->second.state==PlanningState::ActionActive)return -2;
  if(active!=s.activeIntents.end()){
    releaseIntent(s,actor,PlanningState::Cancelled);s.activeIntents.erase(actor);
  }
  clearAttackDeadline(s,actor);s.attackDeclarations.erase(actor);return 1;
}
// A scheduler can sleep until this single world-level deadline. It must
// service all due actors in ascending deadline/ID order at the boundary.
double nav_declarative_attack_next_deadline(){
  const auto& deadlines=state().attackDeadlines;
  return deadlines.empty()?std::numeric_limits<double>::infinity():deadlines.begin()->first;
}
double nav_declarative_attack_next_due(double now){
  if(!std::isfinite(now))return -1;
  const auto& deadlines=state().attackDeadlines;
  return deadlines.empty()||deadlines.begin()->first>now?0:double(deadlines.begin()->second);
}
int nav_declarative_attack_begin_wait(double actorId,double now){
  if(!integer(actorId)||!std::isfinite(now)||now<0||!std::isfinite(now+90))return -1;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  const auto declaration=s.attackDeclarations.find(actor);
  const auto active=s.activeIntents.find(actor);
  if(declaration==s.attackDeclarations.end()||active==s.activeIntents.end()||
     active->second.state!=PlanningState::WaitingUnknown)return -2;
  if(declaration->second.waiting)return 0;
  auto& wait=declaration->second;wait.waiting=true;wait.since=now;wait.next=now+8;wait.attempts=0;
  s.attackDeadlines.insert({wait.next,actor});return 1;
}
// 8 requests an ordered blocked-approach transition. 9 means the bounded wait
// expired; the caller retains authority for the established retreat policy.
int nav_declarative_attack_service_wait(double actorId,double now,double x,double z,
                                        int eligible,int blockers,int reserved){
  if(!integer(actorId)||!std::isfinite(now)||!coordinate(x)||!coordinate(z)||
     (eligible!=0&&eligible!=1))return -1;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  const auto found=s.attackDeclarations.find(actor);
  if(found==s.attackDeclarations.end()||!found->second.waiting)return -2;
  auto& wait=found->second;
  if(now<wait.since)return -1;
  if(now<wait.next)return 5;
  if(s.attackDeadlines.empty()||s.attackDeadlines.begin()->second!=actor)return -5;
  if(now-wait.since>=90){clearAttackDeadline(s,actor);return 9;}
  if(lazy_selected_context()!=wait.profile)return -3;
  if(!validAttackTransients(s,blockers,reserved))return -1;
  if(nav_intent_request_reroute(actorId)!=1)return -4;
  wait.dirty=true;
  const int result=nav_declarative_attack_reconcile(actorId,x,z,eligible,blockers,reserved);
  if(result==1)return 1;
  if(result==8)return 8;
  if(!s.activeIntents.count(actor)){clearAttackDeadline(s,actor);return result;}
  if(result!=3)return result;
  s.attackDeadlines.erase({wait.next,actor});wait.attempts++;
  wait.next=std::min(wait.since+90,now+8*(1<<std::min(wait.attempts,3)));
  s.attackDeadlines.insert({wait.next,actor});return 3;
}
#endif
// Experimental complete wall proposal. Crop groups nominate only first
// crossings of certified enclosures; the native route and attack-site lease
// then confirm one physically reachable, unreserved wall in the same call.
// This is opt-in until its priorities and campaign outcomes are compared.
int nav_intent_plan_attack_wall(double actorId,double startX,double startZ,
                                double radius){
  IntentState& s=state();s.wallAttackResult.fill(0);
  if(!integer(actorId)||!coordinate(startX)||!coordinate(startZ)||
     !std::isfinite(radius)||radius<=0||radius>2||
     lazy_selected_context()==1)return -1;
  if(s.activeIntents.count(uint64_t(actorId)))return -2;
  s.planningCallsByActor[uint64_t(actorId)]++;
  rebuildCropGroups(s);
  struct Candidate {uint64_t id,group;double x,z,distance;};
  std::vector<Candidate> candidates;
  bool unknown=false,occupied=false;
  for(CropGroup& group:s.cropGroups){
    const int status=nav_intent_perimeter_walls(startX,startZ,radius,
      double(group.id));
    if(status<0){unknown=true;continue;}
    if(status!=1)continue;
    for(size_t index=0;index<s.perimeterRows.size();index+=3){
      const uint64_t id=uint64_t(s.perimeterRows[index]);
      const auto wall=s.targets.find(id);
      if(wall==s.targets.end()||!wall->second.active||
         wall->second.kind!=3||wall->second.status!=0)continue;
      candidates.push_back({id,group.id,s.perimeterRows[index+1],
        s.perimeterRows[index+2],std::hypot(wall->second.x-startX,
        wall->second.z-startZ)});
    }
  }
  std::sort(candidates.begin(),candidates.end(),[](const Candidate& a,
    const Candidate& b){
    if(a.distance!=b.distance)return a.distance<b.distance;
    if(a.id!=b.id)return a.id<b.id;
    if(a.x!=b.x)return a.x<b.x;
    return a.z<b.z;
  });
  std::set<uint64_t> transientLeases;
  for(double id:s.attackReservedTargets)
    if(integer(id))transientLeases.insert(uint64_t(id));
  int examined=0,routes=0;
  for(const Candidate& candidate:candidates){
    examined++;
    if(transientLeases.count(candidate.id)){occupied=true;continue;}
    bool blocked=false;
    for(size_t index=0;index+2<s.attackBlockers.size();index+=3)
      if(std::hypot(candidate.x-s.attackBlockers[index],
                    candidate.z-s.attackBlockers[index+1])<
         radius+s.attackBlockers[index+2]-1e-8){
        blocked=true;break;
      }
    if(blocked){occupied=true;continue;}
    routes++;
    const int count=spatial_world_route_cached(float(startX),float(startZ),
      float(candidate.x),float(candidate.z));
    if(count<0||count>4096){unknown=true;continue;}
    if(!count)continue;
    const float* route=spatial_world_route_ptr();
    s.attackRouteInput.assign(route,route+size_t(count)*2);
    const int committed=nav_intent_register_attack_site(actorId,
      double(candidate.id),startX,startZ,count,candidate.x,candidate.z,radius);
    if(committed==-3||committed==-6){occupied=true;continue;}
    if(committed!=1){unknown=true;continue;}
    const ActiveIntent& intent=s.activeIntents.at(uint64_t(actorId));
    s.wallAttackResult={1,double(candidate.id),candidate.x,candidate.z,
      double(s.session),double(intent.slot),double(intent.generation),
      double(candidate.group),double(examined),double(routes)};
    return 1;
  }
  s.wallAttackResult[0]=unknown?3:occupied?4:candidates.empty()?0:2;
  s.wallAttackResult[8]=examined;s.wallAttackResult[9]=routes;
  return int(s.wallAttackResult[0]);
}
int nav_intent_attack_action_active(double actorId){
  if(!integer(actorId))return 0;
  IntentState& s=state();
  const auto found=s.activeIntents.find(uint64_t(actorId));
  if(found==s.activeIntents.end()||!found->second.animal||
      found->second.state!=PlanningState::RouteActive)return 0;
  const auto& route=s.routeSlots[found->second.slot];
  if(s.executionEnabled&&route.reserved&&route.hasExecution&&route.executionPose[6]!=1)return 0;
  if(route.animalRouteBinding)return 0;
  releaseRoute(s,found->second);
  found->second.state=PlanningState::ActionActive;
  emitIntentChange(s,found->second);
  return 1;
}
// A saved committed strike has no travel route to restore. Reconstruct only
// its logical target; JS remains the authority for its remaining clip time,
// spent hits, and the actual damage frame.
int nav_intent_restore_attack_action(double actorId,double targetId,int hasLease){
  if(!integer(actorId)||!integer(targetId)||hasLease<0||hasLease>1)return 0;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  if(s.activeIntents.count(actor))return 0;
  ActiveIntent intent{actor,0,uint64_t(targetId),PlanningState::ActionActive,
    0,0,lazy_route_revision(),true,false};
  intent.profile=lazy_selected_context();
  intent.lease=hasLease!=0;
  s.activeIntents.emplace(actor,intent);
  s.byTarget[intent.target].insert(actor);
  emitIntentChange(s,s.activeIntents.at(actor));
  return 1;
}
// Saved travel with no usable path keeps its logical target and lease. The
// current session will issue one fresh route request from the restored pose.
int nav_intent_restore_attack_pending(double actorId,double targetId,int hasLease){
  if(!integer(actorId)||!integer(targetId)||hasLease<0||hasLease>1)return 0;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId),id=uint64_t(targetId);
  if(s.activeIntents.count(actor))return 0;
  const auto target=s.targets.find(id);
  if(target==s.targets.end()||!target->second.active||
     target->second.kind>=3&&target->second.damageKnown&&
     target->second.status!=0)return 0;
  const auto owners=s.byTarget.find(id);
  if(hasLease&&target->second.kind!=4&&owners!=s.byTarget.end())
    for(uint64_t owner:owners->second){
      const auto active=s.activeIntents.find(owner);
      if(active!=s.activeIntents.end()&&active->second.animal&&
         active->second.lease)return 0;
    }
  ActiveIntent intent{actor,0,id,PlanningState::NeedsPlan,
    0,0,lazy_route_revision(),true,false};
  intent.profile=lazy_selected_context();intent.lease=hasLease!=0;
  s.activeIntents.emplace(actor,intent);
  s.byTarget[id].insert(actor);
  emitIntentChange(s,s.activeIntents.at(actor));
  return 1;
}
// Restore the already-confirmed JS approach lease after an action or pending
// route is reconstructed; route handles themselves never survive a session.
int nav_intent_restore_attack_site(double actorId,double approachX,
                                   double approachZ,double radius){
  if(!integer(actorId)||!coordinate(approachX)||!coordinate(approachZ)||
     !std::isfinite(radius)||radius<=0||radius>2)return 0;
  IntentState& s=state();
  const auto found=s.activeIntents.find(uint64_t(actorId));
  if(found==s.activeIntents.end()||!found->second.animal)return 0;
  ActiveIntent& intent=found->second;
  intent.approachX=float(approachX);intent.approachZ=float(approachZ);
  intent.approachRadius=float(radius);intent.approachKnown=true;
  return 1;
}
int nav_intent_attack_finished(double actorId){
  if(!integer(actorId))return -1;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  const auto found=s.activeIntents.find(actor);
  if(found==s.activeIntents.end()||!found->second.animal||
     found->second.state!=PlanningState::ActionActive)return -1;
  if(found->second.animalStrike){
    const auto& strike=*found->second.animalStrike;
    const auto& h=strike.header;
    const auto& source=*strike.source();
    if(s.effectiveTime<h[16]||nav_animal_strike_snapshot(actorId)!=1)return -1;
    s.finishedAnimalStrikes.insert_or_assign(actor,FinishedAnimalStrike{s.session,actor,source.body,source.target,source.center,
      strike.attackId,uint64_t(h[17]),h[11],h[12],source.radius,h[13],h[14],s.effectiveTime,
      source.shieldPolygon?strike.source():nullptr,strike.flightHome,source.attackGateMechanism?strike.source():nullptr,0,source.wallBarrier});
  }
  const int tactical=found->second.tacticalPending?1:0;
#ifdef WILD_DECLARATIVE_ATTACK
  const auto declaration=s.attackDeclarations.find(actor);
  if(declaration!=s.attackDeclarations.end()){
    clearAttackDeadline(s,actor);declaration->second.dirty=true;
  }
#endif
  releaseIntent(s,actor,PlanningState::Cancelled);
  s.activeIntents.erase(actor);
  return tactical;
}
int nav_intent_attack_cancel(double actorId){
  if(!integer(actorId))return 0;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  const auto found=s.activeIntents.find(actor);
  if(found==s.activeIntents.end()||!found->second.animal||
     (found->second.retreat&&found->second.requiresResources)||found->second.state==PlanningState::ActionActive)return 0;
  releaseIntent(s,actor,PlanningState::Cancelled,!s.animalBirthBodies.count(actor)&&!s.animalWaveWaits.count(actor));
  s.activeIntents.erase(actor);
  return 1;
}
int nav_intent_action_active(double actorId){
  if(!integer(actorId))return 0;
  IntentState& s=state();const auto it=s.activeIntents.find(uint64_t(actorId));
  if(it==s.activeIntents.end()||it->second.state!=PlanningState::RouteActive)return 0;
  if(it->second.requiresResources)return 0;
  const auto& route=s.routeSlots[it->second.slot];
  if(route.resumable&&route.reserved&&(!route.hasExecution||route.executionPose[6]!=1))return 0;
  if(s.executionEnabled&&route.reserved&&route.hasExecution&&route.executionPose[6]!=1)return 0;
  releaseRoute(s,it->second);
  it->second.state=PlanningState::ActionActive;emitIntentChange(s,it->second);return 1;
}
int nav_intent_finish(double actorId){
  if(!integer(actorId))return 0;
  IntentState& s=state();const uint64_t actor=uint64_t(actorId);
  const auto found=s.activeIntents.find(actor);if(found==s.activeIntents.end())return 0;
  if(found->second.requiresResources)return 0;
  const uint64_t taskId=found->second.task;
  releaseIntent(s,actor,PlanningState::Cancelled);
  s.activeIntents.erase(actor);
  const auto task=s.tasks.find(taskId);
  if(task!=s.tasks.end()&&task->second.assigned==actor)s.tasks.erase(task);
  const auto worker=s.workers.find(actor);
  if(worker!=s.workers.end())worker->second.eligible=true;
  s.entityRevision++;
  return 1;
}
}
#include "spatial-farm-birth-retreat-restore.inc"
#include "spatial-worker-session.inc"
#include "spatial-animal-session.inc"
