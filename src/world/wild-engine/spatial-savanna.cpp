#include <algorithm>
#include "spatial-route-simd.h"
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <limits>
#include <map>
#include <memory>
#include <optional>
#include <set>
#include <string>
#include <tuple>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>
#include "spatial-site.h"
#include "spatial-static-mutations.h"
#include "spatial-residency-mutations.h"
#include "spatial-prop-mutations.h"
#include "spatial-terrain-mutations.h"
#include "spatial-gate-intents.h"
#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#else
#define EMSCRIPTEN_KEEPALIVE
#endif
#ifdef __EMSCRIPTEN_PTHREADS__
#include <atomic>
#include <pthread.h>
#include <emscripten/threading.h>
#include <emscripten/emscripten.h>
#define WILD_SAMPLING_LOCAL thread_local
#else
#define WILD_SAMPLING_LOCAL
#endif
#ifdef WILD_SPATIAL_PROFILE
#include <emscripten/emscripten.h>
namespace { WILD_SAMPLING_LOCAL double spatialProfileTimes[19]{}; }
extern "C" EMSCRIPTEN_KEEPALIVE void spatial_profile_reset(){std::fill_n(spatialProfileTimes,19,0.0);}
extern "C" EMSCRIPTEN_KEEPALIVE double spatial_profile_ms(int index){return index>=0&&index<19?spatialProfileTimes[index]:-1;}
#define SPATIAL_TICK(name) const double name=emscripten_get_now()
#define SPATIAL_TOCK(index,name) spatialProfileTimes[index]+=emscripten_get_now()-name
#else
#define SPATIAL_TICK(name)
#define SPATIAL_TOCK(index,name)
#endif

// Isolated spatial-authority experiment. The same deterministic functions
// produce render heights, visible props and navigation occupancy. It is not
// connected to production world generation or save files.
extern "C" {
int lazy_init(int size);
int lazy_select_context(int profile);
int lazy_selected_context();
uint32_t lazy_route_revision();
uint8_t* lazy_pass_ptr();
uint8_t* lazy_steps_ptr();
uint8_t* lazy_inbound_ptr();
int lazy_stage_sector(int sx,int sz);
int lazy_commit_sector(int sx,int sz);
#ifdef WILD_PROFILE_TWO_PASS_COMPAT_REVISION
void lazy_profile_compat_revisions(uint32_t count);
#endif
int lazy_remove_sector(int sx,int sz);
int lazy_route(int fromX,int fromZ,int toX,int toZ);
int lazy_component(int worldX,int worldZ);
int32_t* lazy_route_ptr();
int lazy_loaded_sectors();
int lazy_sector_slots();
int lazy_sector_updates();
int lazy_portal_count();
int lazy_portal_world_points(int encoded,float* out);
int lazy_grid_edge(int x,int z,int nx,int nz);
}

namespace {
constexpr int side=48,grid=49,sector=12;
constexpr int pad=4,latticeSpan=grid+pad*2;
constexpr int propBucketWidth=8,propBucketSide=8;
constexpr double maxIndexedRadius=2.0;
constexpr double pi=3.14159265358979323846;
bool solidSlot(int slot){return slot<=3||(slot>=10&&slot<=12)||slot>=18;}
struct Prop {float x,z,y,radius,scale,yaw;int32_t slot,group,gx,gz;};
static_assert(sizeof(Prop)==40);
struct PropKey {int32_t group,gx,gz;bool operator==(const PropKey& other)const{
  return group==other.group&&gx==other.gx&&gz==other.gz;
}};
struct PropKeyHash {size_t operator()(const PropKey& key)const{
  const uint64_t a=uint32_t(key.group)*0x9e3779b185ebca87ULL;
  const uint64_t b=uint32_t(key.gx)*0xc2b2ae3d27d4eb4fULL;
  const uint64_t c=uint32_t(key.gz)*0x165667b19e3779f9ULL;
  return size_t(a^b^c);
}};
struct Pond {double x,z,radius,level;};
struct ChunkSpatialSample {std::vector<double> lattice;std::vector<Pond> ponds;};
struct WaterPoint {double x,z;};
struct Barrier {int id;float x,z,halfX,halfZ,yaw,c,s;uint8_t passMask;std::array<int,3> fixedGate{};};
struct BarrierStateRecord {int32_t id;float x,z,halfX,halfZ,yaw;int32_t passMask;};
static_assert(sizeof(BarrierStateRecord)==28);
constexpr int maxPolygonVertices=64;
struct PolygonObstacle {int id;uint8_t passMask;float minX,minZ,maxX,maxZ;std::vector<float> xy;int workCenter=0;};
struct PolygonStateRecord {int32_t id,count,passMask,workCenter;float xy[maxPolygonVertices*2];};
static_assert(sizeof(PolygonStateRecord)==528);
struct SettlementStateRecord {float x,z,hx,hz;};
static_assert(sizeof(SettlementStateRecord)==16);
struct BarrierIndex {
  std::unordered_map<int,Barrier> byId;
  std::unordered_map<uint64_t,std::vector<int>> buckets;
};
struct Settlement {bool active=false;double x=0,z=0,y=0,hx=0,hz=0,clearRadius=0,softRadius=0,haloRadius=0,waterFalloff=6;};
struct ChunkRaster {int cx,cz;std::vector<uint8_t> pass,steps,inbound;};
struct PreparedSector {
  int x,z;
  std::array<uint8_t,sector*sector> pass{},steps{},inbound{};
};
// Scratch derived from current world inputs. It holds no route, actor or clock.
struct NavigationDraft {
  uint64_t terrain=0,resident=0,overlay=0;
  float radius=0;
  bool worker=false;
  std::unordered_map<uint64_t,ChunkRaster> rasters;
  std::vector<PreparedSector> sectors;
  ChunkRaster partial{};
  int rows=0;
  bool matches(float r,bool w) const;
};
struct NavProfile {NavigationDraft draft;float radius=0;bool worker=false,ready=false;std::unordered_map<uint64_t,ChunkRaster> rasters;};
WILD_SAMPLING_LOCAL uint32_t worldSeed=0;
WILD_SAMPLING_LOCAL int worldBiome=0; // 0: savanna, 1: desert, 2: grand river, 3: volcanoes, 4: mangrove, 5: canyons.
WILD_SAMPLING_LOCAL bool canyonOpenRight=false; // Experimental biome variant 6: one west wall and a traversable east plateau.
WILD_SAMPLING_LOCAL bool mangroveChannels=false; // Variant 7: bounded channels for new worlds; retain legacy saved terrain.
WILD_SAMPLING_LOCAL bool mangroveNetwork=false; // Variant 8: distributed estuarine channel network.
WILD_SAMPLING_LOCAL int chunkX=0,chunkZ=0;
int nextBarrierId=1;
// Main-thread revisions. Workers capture values, never read these concurrently.
uint64_t terrainInputRevision=1,residencyRevision=1,overlayRevision=1;
bool NavigationDraft::matches(float r,bool w) const {
  return radius==r && worker==w && terrain==terrainInputRevision &&
         resident==residencyRevision && overlay==overlayRevision;
}
int nextPolygonId=1;
WILD_SAMPLING_LOCAL float radiusNow=.3f;
WILD_SAMPLING_LOCAL bool workerNow=true;
bool navReady=false;
WILD_SAMPLING_LOCAL std::vector<float> heights,colors;
std::vector<float> groundQueryInput,groundQueryOutput;
std::vector<float> horizonTerrain,horizonWater;
WILD_SAMPLING_LOCAL std::vector<uint8_t> water;
WILD_SAMPLING_LOCAL std::vector<uint8_t> groundMask;
WILD_SAMPLING_LOCAL std::vector<float> waterLevels;
WILD_SAMPLING_LOCAL std::vector<float> waterTriangles;
WILD_SAMPLING_LOCAL std::vector<double> lattice;
WILD_SAMPLING_LOCAL std::vector<Pond> ponds;
WILD_SAMPLING_LOCAL std::unordered_map<uint64_t,ChunkSpatialSample>* residentSpatialRegistry=nullptr;
std::unordered_map<uint64_t,ChunkSpatialSample>& residentSpatial(){
  if(!residentSpatialRegistry)residentSpatialRegistry=new std::unordered_map<uint64_t,ChunkSpatialSample>();
  return *residentSpatialRegistry;
}
WILD_SAMPLING_LOCAL std::vector<Prop> props;
WILD_SAMPLING_LOCAL std::vector<Prop> solidProps;
std::unordered_map<uint64_t,std::vector<Prop>>* residentPropRegistry=nullptr;
std::unordered_map<uint64_t,std::vector<Prop>>& residentSolidProps(){
  if(!residentPropRegistry)residentPropRegistry=new std::unordered_map<uint64_t,std::vector<Prop>>();
  return *residentPropRegistry;
}
std::unordered_map<uint64_t,std::vector<Prop>>* residentVisiblePropRegistry=nullptr;
std::unordered_map<uint64_t,std::vector<Prop>>& residentVisibleProps(){
  if(!residentVisiblePropRegistry)
    residentVisiblePropRegistry=new std::unordered_map<uint64_t,std::vector<Prop>>();
  return *residentVisiblePropRegistry;
}
WILD_SAMPLING_LOCAL std::unordered_set<PropKey,PropKeyHash>* removedPropRegistry=nullptr;
// Local refresh witnesses, not execution certificates. Protected restoration
// regenerates canonical candidates before committing. Settlement changes clear
// these witnesses because the recipe/habitat may no longer produce that prop.
std::unordered_map<PropKey,Prop,PropKeyHash>* removedPropGeometryRegistry=nullptr;
std::unordered_map<PropKey,Prop,PropKeyHash>& removedPropGeometry(){
  if(!removedPropGeometryRegistry)
    removedPropGeometryRegistry=new std::unordered_map<PropKey,Prop,PropKeyHash>();
  return *removedPropGeometryRegistry;
}
std::vector<int32_t> removedPropState;
std::unordered_set<PropKey,PropKeyHash>& removedProps(){
  if(!removedPropRegistry)removedPropRegistry=new std::unordered_set<PropKey,PropKeyHash>();
  return *removedPropRegistry;
}
WILD_SAMPLING_LOCAL std::array<std::vector<int>,propBucketSide*propBucketSide> propBuckets;
WILD_SAMPLING_LOCAL int haloPropCount=0;
WILD_SAMPLING_LOCAL bool selectedVisualPending=false;
WILD_SAMPLING_LOCAL BarrierIndex* barrierRegistry=nullptr;
BarrierIndex& barrierIndex(){
  if(!barrierRegistry)barrierRegistry=new BarrierIndex();
  return *barrierRegistry;
}
struct PolygonIndex {
  std::unordered_map<int,PolygonObstacle> byId;
  std::unordered_map<uint64_t,std::vector<int>> buckets;
};
WILD_SAMPLING_LOCAL PolygonIndex* polygonRegistry=nullptr;
PolygonIndex& polygonIndex(){
  if(!polygonRegistry)polygonRegistry=new PolygonIndex();
  return *polygonRegistry;
}
std::vector<float> polygonInput;
std::vector<float> regionBatchInput;
std::vector<int32_t> regionBatchOutput;
std::vector<PolygonStateRecord> polygonState;
WILD_SAMPLING_LOCAL std::vector<Settlement> settlements;
std::vector<int32_t> changedSettlementChunks;
WILD_SAMPLING_LOCAL std::vector<size_t> nearbySettlements;
// No-entry WASM does not initialize C++ globals; construct profiles lazily.
constexpr int navigationProfiles=6;
NavProfile* navProfiles[navigationProfiles]={};
NavProfile& navProfile(int index){
  NavProfile*& profile=navProfiles[index];
  if(!profile)profile=new NavProfile();
  return *profile;
}
float maxBuiltRadius(){
  float result=0;
  for(int i=0;i<navigationProfiles;i++)if(navProfiles[i]&&navProfiles[i]->ready)
    result=std::max(result,navProfiles[i]->radius);
  return result;
}
int activeProfile=0;
WILD_SAMPLING_LOCAL std::unordered_map<uint64_t,ChunkRaster>* chunkRasters=nullptr;
std::vector<std::pair<int,int>> loadedChunks;
// Per-commit resource projection. Preview work never installs this recorder;
// the same canonical refresh functions identify the actually rebuilt chunks.
struct WorldResourcePreview;
struct WorldResourcePublication {
  std::shared_ptr<WorldResourcePreview> prepared;
  bool valid=false;
  std::array<double,9> header{};
  std::array<double,5> stopBinding{},barrierBinding{};
  std::array<double,8> stopSource{}; // version,session,actor,slot,generation,assignment[,crate,raid]
  std::vector<int32_t> changes;
};
WILD_SAMPLING_LOCAL WorldResourcePublication* worldResourcePublication=nullptr;
WILD_SAMPLING_LOCAL std::map<std::pair<int,int>,int>* worldResourceCapture=nullptr;
void recordWorldResourceChunk(int cx,int cz){
  if(worldResourceCapture&&std::find(loadedChunks.begin(),loadedChunks.end(),std::pair<int,int>{cx,cz})!=loadedChunks.end())
    worldResourceCapture->insert_or_assign({cx,cz},1);
}
std::vector<float> barrierBatch;
std::vector<int> barrierBatchIds;
std::vector<int> barrierRemovalIds;
std::vector<Barrier> deferredBarrierRefresh;
bool batchingBarriers=false;
std::vector<BarrierStateRecord> barrierState;
std::vector<SettlementStateRecord> settlementState;
void saveProfile(){
  NavProfile& profile=navProfile(activeProfile);
  profile.radius=radiusNow;profile.worker=workerNow;profile.ready=navReady;
}
void selectProfile(int index){
  saveProfile();activeProfile=index;
  const NavProfile& profile=navProfile(index);
  radiusNow=profile.radius;workerNow=profile.worker;navReady=profile.ready;
  chunkRasters=&navProfile(index).rasters;
  lazy_select_context(index);
}
uint64_t chunkKey(int cx,int cz){return (uint64_t(uint32_t(cx))<<32)|uint32_t(cz);}
const ChunkSpatialSample* residentSample(double x,double z,int* outCx=nullptr,int* outCz=nullptr){
  const int cx=int(std::floor((x+24)/side)),cz=int(std::floor((z+24)/side));
  const int candidatesX[2]={cx,cx-1},candidatesZ[2]={cz,cz-1};
  for(int iz=0;iz<(z==cz*side-24?2:1);iz++)
    for(int ix=0;ix<(x==cx*side-24?2:1);ix++){
      const int px=candidatesX[ix],pz=candidatesZ[iz];
      const auto found=residentSpatial().find(chunkKey(px,pz));
      if(found==residentSpatial().end())continue;
      if(outCx)*outCx=px;if(outCz)*outCz=pz;
      return &found->second;
    }
  return nullptr;
}
constexpr int barrierBucketWidth=8;
uint64_t barrierKey(int bx,int bz){return chunkKey(bx,bz);}
float barrierExtentX(const Barrier& barrier){return std::abs(barrier.c)*barrier.halfX+std::abs(barrier.s)*barrier.halfZ;}
float barrierExtentZ(const Barrier& barrier){return std::abs(barrier.s)*barrier.halfX+std::abs(barrier.c)*barrier.halfZ;}
void indexBarrier(const Barrier& barrier,bool add){
  const float extentX=barrierExtentX(barrier),extentZ=barrierExtentZ(barrier);
  const int minX=int(std::floor((barrier.x-extentX-maxIndexedRadius)/barrierBucketWidth));
  const int maxX=int(std::floor((barrier.x+extentX+maxIndexedRadius)/barrierBucketWidth));
  const int minZ=int(std::floor((barrier.z-extentZ-maxIndexedRadius)/barrierBucketWidth));
  const int maxZ=int(std::floor((barrier.z+extentZ+maxIndexedRadius)/barrierBucketWidth));
  auto& buckets=barrierIndex().buckets;
  for(int bz=minZ;bz<=maxZ;bz++)for(int bx=minX;bx<=maxX;bx++){
    const auto key=barrierKey(bx,bz);
    if(add)buckets[key].push_back(barrier.id);
    else if(auto it=buckets.find(key);it!=buckets.end()){
      auto& ids=it->second;
      ids.erase(std::remove(ids.begin(),ids.end(),barrier.id),ids.end());
      if(ids.empty())buckets.erase(it);
    }
  }
}
void indexPolygon(const PolygonObstacle& polygon,bool add){
  const int minX=int(std::floor((polygon.minX-maxIndexedRadius)/barrierBucketWidth));
  const int maxX=int(std::floor((polygon.maxX+maxIndexedRadius)/barrierBucketWidth));
  const int minZ=int(std::floor((polygon.minZ-maxIndexedRadius)/barrierBucketWidth));
  const int maxZ=int(std::floor((polygon.maxZ+maxIndexedRadius)/barrierBucketWidth));
  for(int bz=minZ;bz<=maxZ;bz++)for(int bx=minX;bx<=maxX;bx++){
    const auto key=barrierKey(bx,bz);
    if(add)polygonIndex().buckets[key].push_back(polygon.id);
    else if(auto it=polygonIndex().buckets.find(key);it!=polygonIndex().buckets.end()){
      auto& ids=it->second;
      ids.erase(std::remove(ids.begin(),ids.end(),polygon.id),ids.end());
      if(ids.empty())polygonIndex().buckets.erase(it);
    }
  }
}
int floorDiv(int n,int d){return n>=0?n/d:-((-n+d-1)/d);}
const ChunkRaster* rasterAt(int x,int z){
  if(!chunkRasters)return nullptr;
  const auto it=chunkRasters->find(chunkKey(floorDiv(x+24,side),floorDiv(z+24,side)));
  return it==chunkRasters->end()?nullptr:&it->second;
}
int rasterIndex(const ChunkRaster& chunk,int x,int z){
  return (z-(chunk.cz*side-24))*side+x-(chunk.cx*side-24);
}
uint32_t hash(uint32_t a){a^=a>>16;a*=0x7feb352du;a^=a>>15;a*=0x846ca68bu;return a^(a>>16);}
uint32_t cellHash(int x,int z,uint32_t salt){return hash(worldSeed^uint32_t(x)*0x9e3779b1u^uint32_t(z)*0x85ebca77u^salt);}
double unit(uint32_t v){return double(v)/4294967296.0;}
double blend(double t){t=std::clamp(t,0.0,1.0);return t*t*(3-2*t);}
double noise(double x,double z,uint32_t salt){
  const auto [ix,iz]=wild::route_simd::cell(x,z);
  const double u=blend(x-ix),v=blend(z-iz);
  const double a=unit(cellHash(ix,iz,salt)),b=unit(cellHash(ix+1,iz,salt));
  const double c=unit(cellHash(ix,iz+1,salt)),d=unit(cellHash(ix+1,iz+1,salt));
  return (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;
}
constexpr double inlandRiverFrequency=.035,inlandRiverAmplitude=17;
double riverX(double z){
  const double phase=unit(cellHash(9,7,63))*2*pi;
  return worldBiome==5?-20+std::sin(z*.012+phase)*22+
    std::sin(z*.027+phase*.71)*8:
    -20+std::sin(z*inlandRiverFrequency+phase)*inlandRiverAmplitude;
}
double canyonWaterHalf(double z){return 5.8+noise(z*.009,14,5901)*1.8;}
double mainRiverLevel(){return worldBiome==5?3.28:3.6;}
constexpr double wetlandLevel=3.34;
constexpr double canyonWaterGroundLimit=3.275;
double workerTravelFloor(){
  if(worldBiome==4)return wetlandLevel;
  if(worldBiome==5)return mainRiverLevel();
  return -std::numeric_limits<double>::infinity();
}
double mainRiverReach(double z){return worldBiome==5?canyonWaterHalf(z)+.6:6.1;}
// Round the shoulder without extending the six-metre terrain dependency.
// At 3 m radius the cut on either axis is 0.88 m, inside the 1.25 m
// foundation margin. Height and wetland coverage use the same contour.
double settlementEdge(const Settlement& site,double x,double z){
  const double dx=std::abs(x-site.x)-site.hx,dz=std::abs(z-site.z)-site.hz;
  const double r=std::min({3.0,site.hx,site.hz});
  if(dx>=6||dz>=6||dx<=-r||dz<=-r)return std::max(dx,dz);
  return std::sqrt((dx+r)*(dx+r)+(dz+r)*(dz+r))-r;
}
double estuaryMask(double x,double z){
  // Warped cell boundaries form a connected network, rather than two isolated
  // world axes. Interior islands stay dry; broad low-frequency basins never flood.
  const double u=x+(noise(x*.015,z*.015,9241)-.5)*86+(noise(x*.042,z*.042,9243)-.5)*18;
  const double v=z+(noise(x*.015,z*.015,9251)-.5)*86+(noise(x*.042,z*.042,9253)-.5)*18;
  constexpr double spacing=80;
  const int cx=int(std::floor(u/spacing)),cz=int(std::floor(v/spacing));
  double first=1e30,second=1e30;
  for(int dz=-2;dz<=2;dz++)for(int dx=-2;dx<=2;dx++){
    const int sx=cx+dx,sz=cz+dz;
    const double px=(sx+.5+(unit(cellHash(sx,sz,9261))-.5)*.5)*spacing;
    const double pz=(sz+.5+(unit(cellHash(sx,sz,9271))-.5)*.5)*spacing;
    const double d=std::hypot(u-px,v-pz);
    if(d<first){second=first;first=d;}else if(d<second)second=d;
  }
  const double width=2.5+noise(x*.013,z*.013,9281)*4;
  return 1-blend((second-first-width)/7);
}
double wetlandMask(double x,double z){
  const double phase=unit(cellHash(9,7,63))*2*pi;
  const double warp=(noise(x*.065,z*.065,9201)-.5)*3.5;
  const double channelA=1-blend((std::abs(x-(-10+18*std::sin(z*.034+phase)+
    4.0*std::sin(z*.13+phase*.47)+warp))-1.3)/4.2);
  const double channelB=1-blend((std::abs(z-(4+16*std::sin(x*.027+phase*.71)+
    3.5*std::sin(x*.11-phase*.63)-warp))-1.2)/4.0);
  const double basin=blend((noise(x*.014,z*.014,9211)-.67)/.23);
  const double network=std::max(channelA,channelB*.96);
  // Low-frequency basin noise used to flood entire regions around the village.
  // New worlds allow modest widening only along existing channels, never an
  // independent lake. The zero boundary of the network bounds the inundation.
  double mask=mangroveChannels?std::min(1.0,network*(1+basin*.18)):
    std::max(network,basin*.92);
  if(mangroveNetwork)mask=estuaryMask(x,z);
  // Movement queries can inspect any resident chunk while another chunk is
  // selected for rendering. Wetness must depend on the queried position,
  // never on the selected chunk's settlement shortlist.
  for(const Settlement& site:settlements){
    if(std::abs(x-site.x)>=site.hx+6||std::abs(z-site.z)>=site.hz+6)continue;
    mask*=blend(settlementEdge(site,x,z)/site.waterFalloff);
  }
  return std::clamp(mask,0.0,1.0);
}
struct DesertSample {double height,dune,swale,gravel;};
DesertSample desertSample(double x,double z){
  const double wind=(unit(cellHash(3,9,7193))-.5)*1.30;
  const double co=std::cos(wind),si=std::sin(wind);
  const double u=x*co+z*si,v=-x*si+z*co;
  const double phase=unit(cellHash(9,7,63))*2*pi;
  const double bend=11*std::sin(v*.024+phase)+5*std::sin(v*.057+phase*.41)
    +(noise(u*.007,v*.013,7101)-.5)*15;
  const double wave=(u+bend)/74+(noise(u*.004,v*.006,7103)-.5)*.42;
  const double q=wave-std::floor(wave),crest=.70;
  const double dune=q<crest?std::pow(blend(q/crest),1.12):
    std::pow(1-blend((q-crest)/(1-crest)),.96);
  const double pocket=blend((noise(u*.010+31,v*.012-17,7111)-.48)/.28);
  const double swale=1-blend((dune-.06)/.49),gravel=pocket*swale;
  const double amplitude=8.8+noise(u*.006,v*.009,7121)*4.2;
  const double secondary=std::pow(.5+.5*std::sin(u*.054+v*.011+phase),3)*2;
  const double height=4+noise(x*.003,z*.003,7127)*2.2+
    dune*amplitude*(1-gravel*.3)+secondary;
  return {height,dune,swale,gravel};
}
double baseHeight(double x,double z){
  if(worldBiome==1)return desertSample(x,z).height;
  if(worldBiome==4)return 3.32;
  if(worldBiome==5){
    const double dx=x-riverX(z),d=std::abs(dx),side=dx<0?-1:1;
    const double waterHalf=canyonWaterHalf(z),wallStart=17.8+noise(z*.014,side*17,2803)*5.5;
    const double level=3.28;
    if(d<=waterHalf+.6)
      return level-.92+1.05*blend((d-1.7)/(waterHalf+.6-1.7));
    const double floor=level+.13+blend((d-(waterHalf+.6))/(wallStart-(waterHalf+.6)))*.68+
      (noise(x*.13,z*.13,9513)-.5)*.18;
    if(canyonOpenRight&&side>0)return floor;
    const double flute=(noise(z*.095,side*9,6721)-.5)*2+
      (noise(z*.034,side*13,6517)-.5)*1.8;
    const double edge=wallStart+flute;
    const double rise=.54*blend((d-edge)/4.3)+
      .32*blend((d-edge-6.2)/3.5)+.14*blend((d-edge-12)/4);
    const double wallHeight=23+noise(z*.012,side*37,1483)*13;
    const double top=(noise(x*.027,z*.027,8432)-.5)*1.8*
      blend((d-edge-15)/15);
    return floor+rise*wallHeight+top;
  }
  const double broad=.58*noise(x*.012,z*.012,91)+.28*noise(x*.0243,z*.0243,9194)+.14*noise(x*.0496,z*.0496,29741);
  const double detail=noise(x*.050,z*.050,883);
  const double dry=2.4+broad*12+detail*2.2;
  const double d=std::abs(x-riverX(z));
  const double channel=3.6-.63+blend((d-1.8)/4.2)*.68;
  return channel+(dry-channel)*blend((d-17)/75);
}
bool settlementNearChunk(const Settlement& site,int cx,int cz){
  const double minX=cx*side-24,maxX=minX+side,minZ=cz*side-24,maxZ=minZ+side;
  const double px=std::clamp(site.x,minX,maxX),pz=std::clamp(site.z,minZ,maxZ);
  // Ponds can be generated from up to 20 m outside the chunk, then cleared
  // by a settlement another radius plus 11 m away from their center.
  return std::hypot(site.x-px,site.z-pz)<site.haloRadius+32;
}
void selectNearbySettlements(int cx,int cz){
  nearbySettlements.clear();
  for(size_t i=0;i<settlements.size();i++)
    if(settlementNearChunk(settlements[i],cx,cz))nearbySettlements.push_back(i);
}
void preparePonds(int cx,int cz){
  ponds.clear();
  if(worldBiome==1||worldBiome==4||worldBiome==5)return;
  constexpr double cell=64,halo=20;
  const double x0=cx*side-24,z0=cz*side-24;
  for(int tz=int(std::floor((z0-halo)/cell));tz<=int(std::floor((z0+side+halo)/cell));tz++)
  for(int tx=int(std::floor((x0-halo)/cell));tx<=int(std::floor((x0+side+halo)/cell));tx++){
    if(unit(cellHash(tx,tz,7201))>.68)continue;
    double x=(tx+.5+(unit(cellHash(tx,tz,7202))-.5)*.55)*cell;
    const double z=(tz+.5+(unit(cellHash(tx,tz,7203))-.5)*.55)*cell;
    const double river=riverX(z);
    if(std::abs(x-river)<24)x=river+(x<river?-24:24);
    const double radius=6+unit(cellHash(tx,tz,7204))*3.4;
    if(std::any_of(nearbySettlements.begin(),nearbySettlements.end(),[&](size_t i){
      const Settlement& site=settlements[i];
      return std::hypot(x-site.x,z-site.z)<site.clearRadius+radius+11;
    }))continue;
    const double reach=radius*1.4;
    if(x+reach<x0||x-reach>x0+side||z+reach<z0||z-reach>z0+side)continue;
    ponds.push_back({x,z,radius,baseHeight(x,z)-.4});
  }
}
double height(double x,double z){
  double h=baseHeight(x,z);
  for(const Pond& p:ponds){
    const double d=std::hypot(x-p.x,z-p.z)/p.radius;
    if(d>=1.35)continue;
    const double basin=p.level-.75+1.1*blend((d-.50)/.85);
    h=std::min(h,basin);
  }
  double weight=0,level=h;
  for(const size_t i:nearbySettlements){
    const Settlement& site=settlements[i];
    const double influence=1-blend(settlementEdge(site,x,z)/6);
    if(influence>weight){weight=influence;level=site.y;}
  }
  if(worldBiome==5&&std::abs(x-riverX(z))<mainRiverReach(z))return h;
  return h+(level-h)*weight;
}
double latticeHeight(int x,int z){
  const int ix=x-(chunkX*side-24)+pad,iz=z-(chunkZ*side-24)+pad;
  if(ix>=0&&iz>=0&&ix<latticeSpan&&iz<latticeSpan&&!lattice.empty())return lattice[iz*latticeSpan+ix];
  int cx=0,cz=0;
  if(const ChunkSpatialSample* sample=residentSample(x,z,&cx,&cz)){
    const int lx=x-(cx*side-24)+pad,lz=z-(cz*side-24)+pad;
    if(lx>=0&&lz>=0&&lx<latticeSpan&&lz<latticeSpan)
      return sample->lattice[lz*latticeSpan+lx];
  }
  return height(x,z);
}
double surface(double x,double z){
  const auto [ix,iz]=wild::route_simd::cell(x,z);
  const double fx=x-ix,fz=z-iz;
  // All four interpolation corners normally belong to the same generated
  // lattice (including its halo). Resolve that lattice once instead of doing
  // a resident-chunk lookup for each corner during every swept route sample.
  const std::vector<double>* heights=&lattice;
  int lx=ix-(chunkX*side-24)+pad,lz=iz-(chunkZ*side-24)+pad;
  if(heights->empty()||lx<0||lz<0||lx+1>=latticeSpan||lz+1>=latticeSpan){
    int cx=0,cz=0;
    const ChunkSpatialSample* resident=residentSample(x,z,&cx,&cz);
    if(resident){
      heights=&resident->lattice;
      lx=ix-(cx*side-24)+pad;lz=iz-(cz*side-24)+pad;
    }
  }
  if(!heights->empty()&&lx>=0&&lz>=0&&
     lx+1<latticeSpan&&lz+1<latticeSpan){
    const double a=(*heights)[lz*latticeSpan+lx];
    const double b=(*heights)[lz*latticeSpan+lx+1];
    const double d=(*heights)[(lz+1)*latticeSpan+lx];
    const double c=(*heights)[(lz+1)*latticeSpan+lx+1];
    if(fx+fz<=1)return a+(b-a)*fx+(d-a)*fz;
    return c+(d-c)*(1-fx)+(b-c)*(1-fz);
  }
  if(fx+fz<=1){const double a=latticeHeight(ix,iz);return a+(latticeHeight(ix+1,iz)-a)*fx+(latticeHeight(ix,iz+1)-a)*fz;}
  const double c=latticeHeight(ix+1,iz+1);
  return c+(latticeHeight(ix,iz+1)-c)*(1-fx)+(latticeHeight(ix+1,iz)-c)*(1-fz);
}
double fluidLevelFor(double x,double z,const std::vector<Pond>& localPonds){
  if(worldBiome==1)return 0;
  if(worldBiome==4)return wetlandMask(x,z)>.61?wetlandLevel:0;
  if(worldBiome==5)return std::abs(x-riverX(z))<mainRiverReach(z)&&
    surface(x,z)<canyonWaterGroundLimit?3.28:0;
  if(std::abs(x-riverX(z))<6.1&&surface(x,z)<3.58)return 3.6;
  for(const Pond& p:localPonds)if(std::hypot(x-p.x,z-p.z)<p.radius*.82&&surface(x,z)<p.level-.02)return p.level;
  return 0;
}
double fluidLevel(double x,double z){return fluidLevelFor(x,z,ponds);}
bool fluid(double x,double z){return fluidLevel(x,z)!=0;}
double waterShore(double x,double z,const std::vector<Pond>& localPonds){
  if(worldBiome==1)return std::numeric_limits<double>::infinity();
  if(worldBiome==4)return std::min(42.0,std::abs(wetlandMask(x,z)-.61)*52);
  double shore=std::abs(std::abs(x-riverX(z))-mainRiverReach(z));
  for(const Pond& p:localPonds)
    shore=std::min(shore,std::abs(std::hypot(x-p.x,z-p.z)-p.radius*.82));
  return shore;
}
double riverWetEdge(double z,int direction){
  const double center=riverX(z);
  if(fluidLevel(center,z)!=mainRiverLevel())return center;
  double wet=0,dry=mainRiverReach(z);
  for(int i=0;i<8;i++){
    const double middle=(wet+dry)*.5;
    if(fluidLevel(center+direction*middle,z)==mainRiverLevel())wet=middle;
    else dry=middle;
  }
  return center+direction*wet;
}
void buildGroundMask(int cx,int cz){
  // RGBA8 channels match the game's ground material contract: vegetation
  // cover, broad variation, moisture, settlement wear.
  groundMask.resize(35*35*4);
  const int x0=cx*side-24,z0=cz*side-24;
  for(int iz=0;iz<35;iz++)for(int ix=0;ix<35;ix++){
    const double x=x0+(ix-1)*1.5,z=z0+(iz-1)*1.5;
    const double vegetation=noise(x*.045,z*.045,3*7781);
    const double meso=std::clamp(noise(x*.030,z*.030,97103)*.64+
      noise(x*.115,z*.115,97109)*.36,0.0,1.0);
    const double broad=.58*noise(x*.027,z*.027,4916)
      +.28*noise(x*.0548,z*.0548,4916^9271)
      +.14*noise(x*.1115,z*.1115,4916^29714);
    const double shore=std::abs(x-riverX(z));
    const double moisture=worldBiome==1?0:worldBiome==4?
      std::clamp(.52+broad*.18+wetlandMask(x,z)*.32,0.0,1.0):
      std::clamp(.2+broad*.55+(1-blend((shore-6)/17))*.35,0.0,1.0);
    const double cover=worldBiome==1?
      blend((vegetation*.57+meso*.28-.52)/.44)*.18:
      worldBiome==2||worldBiome==4?blend((vegetation*.57+meso*.28+moisture*.20-.22)/.42)*.96:
      worldBiome==5?blend((vegetation*.57+meso*.28+moisture*.15-.28)/.44)*.42:
      blend((vegetation*.57+meso*.28+moisture*.15-.28)/.44)*(worldBiome==3?.55:.96);
    const int at=(iz*35+ix)*4;
    groundMask[at]=uint8_t(std::lround(cover*255));
    groundMask[at+1]=uint8_t(std::lround(meso*255));
    groundMask[at+2]=uint8_t(std::lround(moisture*255));
    double wear=0;
    for(const size_t i:nearbySettlements){
      const Settlement& site=settlements[i];
      const double dx=x-site.x,dz=z-site.z,d=std::hypot(dx,dz);
      if(d<site.haloRadius+4){
        const double core=1-blend((d-site.clearRadius*.48)/
          (site.clearRadius+2.3+(meso-.5)*3-site.clearRadius*.48));
        const double warp=(noise(x*.055,z*.055,97137)-.5)*1.05;
        const double line=std::min(std::abs(dx+warp),std::abs(dz-warp));
        const double path=(1-blend((line-1.05)/2.05))*
          (1-blend((d-(site.softRadius-2))/(site.haloRadius-site.softRadius+3)));
        wear=std::max(wear,std::clamp(std::max(core*(.81+.19*meso),path*.74),0.0,1.0));
      }
    }
    groundMask[at+3]=uint8_t(std::lround(wear*255));
  }
}
void waterTriangle(const WaterPoint& a,const WaterPoint& b,const WaterPoint& c,double y){
  for(const WaterPoint& p:{a,b,c}){
    waterTriangles.push_back(float(p.x));waterTriangles.push_back(float(y));waterTriangles.push_back(float(p.z));
  }
}
std::vector<WaterPoint> clipWaterPolygon(const std::vector<WaterPoint>& source,bool alongX,double limit,bool greater){
  std::vector<WaterPoint> result;
  if(source.empty())return result;
  WaterPoint previous=source.back();
  auto coordinate=[alongX](const WaterPoint& p){return alongX?p.x:p.z;};
  bool wasInside=greater?coordinate(previous)>=limit:coordinate(previous)<=limit;
  for(const WaterPoint& current:source){
    const bool inside=greater?coordinate(current)>=limit:coordinate(current)<=limit;
    if(inside!=wasInside){
      const double t=(limit-coordinate(previous))/(coordinate(current)-coordinate(previous));
      result.push_back({previous.x+(current.x-previous.x)*t,previous.z+(current.z-previous.z)*t});
    }
    if(inside)result.push_back(current);
    previous=current;wasInside=inside;
  }
  return result;
}
bool riverTriangleWet(const WaterPoint& a,const WaterPoint& b,const WaterPoint& c){
  return fluidLevel((a.x+b.x+c.x)/3,(a.z+b.z+c.z)/3)==mainRiverLevel();
}
struct RiverEdgeCache {
  double minZ,minX,maxX;
  std::array<std::pair<double,double>,side*8+1> edges{};
  std::array<bool,side*8+1> ready{};
  const std::pair<double,double>& at(double z){
    const int i=std::clamp(int(std::lround((z-minZ)*8)),0,side*8);
    if(!ready[i]){
      edges[i]={std::clamp(riverWetEdge(z,-1),minX,maxX),
        std::clamp(riverWetEdge(z,1),minX,maxX)};
      ready[i]=true;
    }
    return edges[i];
  }
};
void buildRiverStrip(double z0,double z1,RiverEdgeCache& cache,int depth,bool nearSettlement){
  const auto [left0,right0]=cache.at(z0);
  const auto [left1,right1]=cache.at(z1);
  if(right0<=left0&&right1<=left1)return;
  const double middle=(z0+z1)*.5;
  const auto [middleLeft,middleRight]=cache.at(middle);
  if(depth<3&&(std::abs(middleLeft-(left0+left1)*.5)>.04||
               std::abs(middleRight-(right0+right1)*.5)>.04)){
    buildRiverStrip(z0,middle,cache,depth+1,nearSettlement);
    buildRiverStrip(middle,z1,cache,depth+1,nearSettlement);
    return;
  }
  if(nearSettlement){
    constexpr int slices=13;
    for(int i=0;i<slices;i++){
      const double t0=double(i)/slices,t1=double(i+1)/slices;
      const WaterPoint a{left0+(right0-left0)*t0,z0};
      const WaterPoint b{left0+(right0-left0)*t1,z0};
      const WaterPoint c{left1+(right1-left1)*t1,z1};
      const WaterPoint d{left1+(right1-left1)*t0,z1};
      if(riverTriangleWet(a,d,b))waterTriangle(a,d,b,mainRiverLevel());
      if(riverTriangleWet(b,d,c))waterTriangle(b,d,c,mainRiverLevel());
    }
    return;
  }
  const WaterPoint a{left0,z0},b{right0,z0},c{right1,z1},d{left1,z1};
  const bool first=riverTriangleWet(a,d,b),second=riverTriangleWet(b,d,c);
  if(first&&second){waterTriangle(a,d,b,mainRiverLevel());waterTriangle(b,d,c,mainRiverLevel());return;}
  if(depth<3){
    buildRiverStrip(z0,middle,cache,depth+1,false);
    buildRiverStrip(middle,z1,cache,depth+1,false);
  }else{
    if(first)waterTriangle(a,d,b,mainRiverLevel());
    if(second)waterTriangle(b,d,c,mainRiverLevel());
  }
}
void buildWaterMesh(int cx,int cz){
  waterTriangles.clear();
  if(worldBiome==1)return;
  const double minX=cx*side-24,maxX=minX+side,minZ=cz*side-24,maxZ=minZ+side;
  if(worldBiome==4){
    // Clip each terrain triangle against the same inundation threshold used
    // for navigation. A shared vertex mask keeps adjacent chunks seamless.
    std::array<float,(side+1)*(side+1)> mask{};
    for(int z=0;z<=side;z++)for(int x=0;x<=side;x++)
      mask[z*(side+1)+x]=float(wetlandMask(minX+x,minZ+z));
    struct WetVertex {WaterPoint point;double mask;};
    auto emit=[&](WetVertex a,WetVertex b,WetVertex c){
      std::array<WetVertex,6> input{a,b,c},output{};
      int count=3,next=0;
      for(int i=0;i<count;i++){
        const WetVertex& from=input[i],& to=input[(i+1)%count];
        const bool inside=from.mask>.61,enter=to.mask>.61;
        if(inside)output[next++]=from;
        if(inside!=enter){
          const double t=(.61-from.mask)/(to.mask-from.mask);
          output[next++]={{from.point.x+(to.point.x-from.point.x)*t,
            from.point.z+(to.point.z-from.point.z)*t},.61};
        }
      }
      for(int i=1;i+1<next;i++){
        const auto& a=output[0].point,& b=output[i].point,& c=output[i+1].point;
        if(wetlandMask((a.x+b.x+c.x)/3,(a.z+b.z+c.z)/3)>.61)
          waterTriangle(a,b,c,wetlandLevel);
      }
    };
    for(int z=0;z<side;z++)for(int x=0;x<side;x++){
      const double wx=minX+x,wz=minZ+z;
      const WetVertex a{{wx,wz},mask[z*(side+1)+x]};
      const WetVertex b{{wx+1,wz},mask[z*(side+1)+x+1]};
      const WetVertex d{{wx,wz+1},mask[(z+1)*(side+1)+x]};
      const WetVertex c{{wx+1,wz+1},mask[(z+1)*(side+1)+x+1]};
      emit(a,d,b);emit(b,d,c);
    }
    return;
  }
  RiverEdgeCache riverEdges{minZ,minX,maxX};
  for(int z=int(minZ);z<int(maxZ);z++){
    const bool nearSettlement=std::any_of(nearbySettlements.begin(),nearbySettlements.end(),[&](size_t i){
      const Settlement& site=settlements[i];
      return z+1>=site.z-site.hz-6&&z<=site.z+site.hz+6&&
        riverX(z)+mainRiverReach(z)>=site.x-site.hx-6&&
        riverX(z)-mainRiverReach(z)<=site.x+site.hx+6;
    });
    buildRiverStrip(z,z+1,riverEdges,0,nearSettlement);
  }
  for(const Pond& p:ponds){
    std::vector<WaterPoint> outline;outline.reserve(48);
    for(int i=0;i<48;i++){
      const double angle=2*pi*i/48;
      outline.push_back({p.x+std::cos(angle)*p.radius*.82,p.z+std::sin(angle)*p.radius*.82});
    }
    outline=clipWaterPolygon(outline,true,minX,true);
    outline=clipWaterPolygon(outline,true,maxX,false);
    outline=clipWaterPolygon(outline,false,minZ,true);
    outline=clipWaterPolygon(outline,false,maxZ,false);
    for(size_t i=1;i+1<outline.size();i++)waterTriangle(outline[0],outline[i+1],outline[i],p.level);
  }
}
bool terrainValid(double x,double z,float radius,bool /*worker*/){
  auto travelSurface=[&](double px,double pz){
    const double ground=surface(px,pz);
    return std::max(ground,workerTravelFloor());
  };
#ifdef WILD_ROUTE_SIMD
  double dx[2],dz[2];
#endif
  for(int i=0;i<5;i++){
    const double px=x+(i==1?radius:i==2?-radius:0),pz=z+(i==3?radius:i==4?-radius:0);
    // Travel profiles share the water surface. Volcanic fluid is lava.
    if(worldBiome==3&&fluid(px,pz))return false;
#ifdef WILD_ROUTE_SIMD
    const int lane=i&1;
    dx[lane]=travelSurface(px+.8,pz)-travelSurface(px-.8,pz);
    dz[lane]=travelSurface(px,pz+.8)-travelSurface(px,pz-.8);
    if(i==4)return !(std::hypot(dx[0],dz[0])/1.6>.5);
    if(lane&&!wild::route_simd::easySlopes(dx,dz)&&
       (std::hypot(dx[0],dz[0])/1.6>.5||std::hypot(dx[1],dz[1])/1.6>.5))return false;
#elif defined(WILD_EXPERIMENT_SLOPE_BOUND)
    const double slopeX=travelSurface(px+.8,pz)-travelSurface(px-.8,pz);
    const double slopeZ=travelSurface(px,pz+.8)-travelSurface(px,pz-.8);
    // If both components are at most 0.5, hypot is below 0.8 by a wide
    // margin. Ambiguous and non-finite values keep the original predicate.
    if(!(std::abs(slopeX)<=.5&&std::abs(slopeZ)<=.5)&&
       std::hypot(slopeX,slopeZ)/1.6>.5)return false;
#else
    if(std::hypot(travelSurface(px+.8,pz)-travelSurface(px-.8,pz),
      travelSurface(px,pz+.8)-travelSurface(px,pz-.8))/1.6>.5)return false;
#endif
  }
  return true;
}
bool propBlocked(double x,double z){
  const int x0=chunkX*side-24-8,z0=chunkZ*side-24-8;
  const auto [bx,bz]=wild::route_simd::cell((x-x0)/propBucketWidth,(z-z0)/propBucketWidth);
  if(bx<0||bz<0||bx>=propBucketSide||bz>=propBucketSide){
    for(const Prop& p:solidProps){
      const double dx=p.x-x,dz=p.z-z,r=p.radius+radiusNow;
      if(dx*dx+dz*dz<r*r)return true;
    }
    return false;
  }
  for(const int index:propBuckets[bz*propBucketSide+bx]){
    const Prop& p=solidProps[index];
    const double dx=p.x-x,dz=p.z-z,r=p.radius+radiusNow;
    if(dx*dx+dz*dz<r*r)return true;
  }
  return false;
}
bool residentPropBlocked(double x,double z,int cx,int cz){
  if(cx==chunkX&&cz==chunkZ)return propBlocked(x,z);
  const auto found=residentSolidProps().find(chunkKey(cx,cz));
  if(found==residentSolidProps().end())return true; // Unloaded terrain is never certified clear.
  for(const Prop& p:found->second){
    const double dx=p.x-x,dz=p.z-z,r=p.radius+radiusNow;
    if(dx*dx+dz*dz<r*r)return true;
  }
  return false;
}
void indexSolidProps(){
  for(auto& bucket:propBuckets)bucket.clear();
  const int x0=chunkX*side-24-8,z0=chunkZ*side-24-8;
  for(int i=0;i<int(solidProps.size());i++){
    const Prop& p=solidProps[i];
    const double r=p.radius+maxIndexedRadius;
    const int a=std::max(0,int(std::floor((p.x-r-x0)/propBucketWidth)));
    const int b=std::min(propBucketSide-1,int(std::floor((p.x+r-x0)/propBucketWidth)));
    const int c=std::max(0,int(std::floor((p.z-r-z0)/propBucketWidth)));
    const int d=std::min(propBucketSide-1,int(std::floor((p.z+r-z0)/propBucketWidth)));
    for(int z=c;z<=d;z++)for(int x=a;x<=b;x++)propBuckets[z*propBucketSide+x].push_back(i);
  }
}
bool terrainPropWalkable(int x,int z){
  if(!terrainValid(x,z,radiusNow,workerNow))return false;
  return !propBlocked(x,z);
}
bool polygonBlocks(const PolygonObstacle& p,double x,double z,uint8_t profileBit){
  if(p.passMask&profileBit||x<p.minX-radiusNow||x>p.maxX+radiusNow||
     z<p.minZ-radiusNow||z>p.maxZ+radiusNow)return false;
  bool inside=false;
  double nearest=std::numeric_limits<double>::infinity();
  const int count=int(p.xy.size()/2);
  for(int i=0,j=count-1;i<count;j=i++){
    const double ax=p.xy[i*2],az=p.xy[i*2+1],bx=p.xy[j*2],bz=p.xy[j*2+1];
    if((az>z)!=(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
    const double dx=bx-ax,dz=bz-az,length=dx*dx+dz*dz;
    const double t=length?std::clamp(((x-ax)*dx+(z-az)*dz)/length,0.0,1.0):0;
    nearest=std::min(nearest,std::hypot(x-ax-dx*t,z-az-dz*t));
  }
  return inside||nearest<radiusNow;
}
bool barrierClear(double x,double z,const int* ignored=nullptr,int ignoredCount=0){
  const uint8_t profileBit=workerNow?1:2;
  const int bx=int(std::floor(x/barrierBucketWidth)),bz=int(std::floor(z/barrierBucketWidth));
  const auto key=barrierKey(bx,bz);
  const auto& index=barrierIndex();
  if(const auto bucket=index.buckets.find(key);bucket!=index.buckets.end()){
    for(const int id:bucket->second){
      if(ignored&&std::find(ignored,ignored+ignoredCount,id)!=ignored+ignoredCount)continue;
      const Barrier& w=index.byId.at(id);
      if(w.passMask&profileBit)continue;
      const double dx=x-w.x,dz=z-w.z;
      if(std::abs(dx*w.c-dz*w.s)<w.halfX+radiusNow&&
         std::abs(dx*w.s+dz*w.c)<w.halfZ+radiusNow)return false;
    }
  }
  if(polygonRegistry&&!polygonRegistry->byId.empty()){
    const auto& polygons=*polygonRegistry;
    if(const auto bucket=polygons.buckets.find(key);bucket!=polygons.buckets.end())
    for(const int id:bucket->second){
      const PolygonObstacle& p=polygons.byId.at(id);
      if(polygonBlocks(p,x,z,profileBit))return false;
    }
  }
  return true;
}
// The grid samples wall edges every 0.2 m. A diagonal module can intersect
// the swept centre line only between those samples, even though both grid
// endpoints are clear. Test the exact segment against the same expanded
// rectangles used by barrierClear, so planning and continuous motion agree.
bool expandedBoxIntersects(const double a[2],const double b[2],const double half[2]){
  double entry=0,exit=1;bool possible=true;
  for(int axis=0;axis<2;axis++){
    const double delta=b[axis]-a[axis];
    if(std::abs(delta)<1e-12){
      if(std::abs(a[axis])>=half[axis]){possible=false;break;}
      continue;
    }
    const double t0=(-half[axis]-a[axis])/delta,t1=(half[axis]-a[axis])/delta;
    entry=std::max(entry,std::min(t0,t1));exit=std::min(exit,std::max(t0,t1));
  }
  if(possible&&entry<=exit){
    const double t=(entry+exit)*.5;
    return std::abs(a[0]+(b[0]-a[0])*t)<half[0]&&std::abs(a[1]+(b[1]-a[1])*t)<half[1];
  }
  return false;
}
bool wallSegmentClear(double x,double z,double nx,double nz,
  const int* ignored=nullptr,int ignoredCount=0,double clearanceRadius=-1,
  bool includePassable=false,bool gateCandidate=false){
  const uint8_t profileBit=workerNow?1:2;
  const auto& index=barrierIndex();
  const int minBx=int(std::floor(std::min(x,nx)/barrierBucketWidth));
  const int maxBx=int(std::floor(std::max(x,nx)/barrierBucketWidth));
  const int minBz=int(std::floor(std::min(z,nz)/barrierBucketWidth));
  const int maxBz=int(std::floor(std::max(z,nz)/barrierBucketWidth));
  for(int bz=minBz;bz<=maxBz;bz++)for(int bx=minBx;bx<=maxBx;bx++){
    const auto bucket=index.buckets.find(barrierKey(bx,bz));
    if(bucket==index.buckets.end())continue;
    for(const int id:bucket->second){
      if(ignored&&std::find(ignored,ignored+ignoredCount,id)!=ignored+ignoredCount)continue;
      const Barrier& wall=index.byId.at(id);
      if((!includePassable||workerNow&&wall.fixedGate[2]==id)&&(wall.passMask&profileBit))continue;
      const double dx=x-wall.x,dz=z-wall.z,ex=nx-wall.x,ez=nz-wall.z;
      const double a[2]={dx*wall.c-dz*wall.s,dx*wall.s+dz*wall.c};
      const double b[2]={ex*wall.c-ez*wall.s,ex*wall.s+ez*wall.c};
      // Preserve legacy float arithmetic unless the continuous execution sweep
      // explicitly requests its double-precision safety radius.
      const double half[2]={clearanceRadius>=0?double(wall.halfX)+clearanceRadius:
        double(wall.halfX+radiusNow),clearanceRadius>=0?double(wall.halfZ)+clearanceRadius:
        double(wall.halfZ+radiusNow)};
      if(expandedBoxIntersects(a,b,half)){
        // Only an exact owned worker envelope may defer to the native timed
        // gate proof. Solid frames, foreign IDs and other masks stay blocking.
        if(gateCandidate&&includePassable&&workerNow&&wall.passMask==1&&
           spatialIntentGateCandidateOwnsEnvelope(id))continue;
        return false;
      }
    }
  }
  return true;
}
bool walkable(int x,int z){
  const ChunkRaster* chunk=rasterAt(x,z);
  return chunk&&chunk->pass[rasterIndex(*chunk,x,z)]&&barrierClear(x,z);
}
bool terrainPropSegment(int x,int z,int nx,int nz){
  // Match spatial_local_clear's 0.2 m samples on a one-metre grid edge.
  // Otherwise the abstract graph can admit an edge that continuous motion
  // immediately rejects, leaving an exhausted raider unable to retreat.
  for(int i=1;i<5;i++){
    const double t=i/5.0,px=x+(nx-x)*t,pz=z+(nz-z)*t;
    if(!terrainValid(px,pz,radiusNow,workerNow))return false;
    if(propBlocked(px,pz))return false;
  }
  return true;
}
bool terrainPropEdge(int x,int z,int nx,int nz){
  return terrainPropWalkable(x,z)&&terrainPropWalkable(nx,nz)&&terrainPropSegment(x,z,nx,nz);
}
bool wallEdgeInteriorClear(int x,int z,int nx,int nz){
  if(!wallSegmentClear(x,z,nx,nz))return false;
  for(int i=1;i<5;i++){
    const double t=i/5.0;
    if(!barrierClear(x+(nx-x)*t,z+(nz-z)*t))return false;
  }
  return true;
}
bool wallEdgeClear(int x,int z,int nx,int nz){
  return barrierClear(x,z)&&barrierClear(nx,nz)&&wallEdgeInteriorClear(x,z,nx,nz);
}
bool edge(int x,int z,int nx,int nz){
  constexpr int dx[4]={1,-1,0,0},dz[4]={0,0,1,-1};
  int direction=-1;
  for(int d=0;d<4;d++)if(nx==x+dx[d]&&nz==z+dz[d]){direction=d;break;}
  if(direction<0||!walkable(x,z)||!walkable(nx,nz))return false;
  const ChunkRaster* chunk=rasterAt(x,z);
  const bool base=chunk&&!!(chunk->steps[rasterIndex(*chunk,x,z)]&(1<<direction));
  return base&&wallEdgeClear(x,z,nx,nz);
}
// One sector plus the four outgoing grid edges. A missing bucket here
// proves that neither a wall nor a polygon can change the static raster.
bool sectorHasOverlay(int x,int z){
  const auto& walls=barrierIndex().buckets;
  for(int bz=floorDiv(z-1,barrierBucketWidth);bz<=floorDiv(z+sector,barrierBucketWidth);++bz)
    for(int bx=floorDiv(x-1,barrierBucketWidth);bx<=floorDiv(x+sector,barrierBucketWidth);++bx){
      const auto key=barrierKey(bx,bz);
      if(walls.count(key)||(polygonRegistry&&polygonRegistry->buckets.count(key)))return true;
    }
  return false;
}
void prepareSectorOverlay(int sx,int sz,uint8_t* pass,uint8_t* steps,uint8_t* inbound){
  const int left=sx*sector,top=sz*sector;
  const auto* base=rasterAt(left,top);
  std::fill_n(steps,sector*sector,0);
  std::fill_n(inbound,sector*sector,0);
  if(!base){std::fill_n(pass,sector*sector,0);return;}
  const bool obstacles=sectorHasOverlay(left,top);
  constexpr int dx[4]={1,-1,0,0},dz[4]={0,0,1,-1};
  const int origin=rasterIndex(*base,left,top);
  // A sector fits in a single raster. Validate each endpoint once.
  for(int z=0;z<sector;++z)for(int x=0;x<sector;++x)
    pass[z*sector+x]=base->pass[origin+z*side+x]&&(!obstacles||barrierClear(left+x,top+z));
  for(int z=0;z<sector;++z)for(int x=0;x<sector;++x){
    const int i=z*sector+x;
    if(!pass[i])continue;
    const int j=origin+z*side+x;
    for(int d=0;d<4;++d){
      const int u=x+dx[d],v=z+dz[d];
      const int ax=left+x,az=top+z,bx=left+u,bz=top+v;
      const bool local=unsigned(u)<sector&&unsigned(v)<sector;
      bool outgoing=base->steps[j]&(1<<d),incoming;
      if(local){
        // Visit each pair once, retaining the two directed edge tests.
        if((d&1)||!pass[v*sector+u])continue;
        incoming=base->steps[origin+v*side+u]&(1<<(d^1));
      }else{
        const auto* other=rasterAt(bx,bz);
        if(other){
          const int k=rasterIndex(*other,bx,bz);
          if(!other->pass[k])continue;
          incoming=other->steps[k]&(1<<(d^1));
        }else incoming=base->inbound[j]&(1<<d);
        if(obstacles&&!barrierClear(bx,bz))continue;
      }
      if(outgoing&&(!obstacles||wallEdgeInteriorClear(ax,az,bx,bz))){
        steps[i]|=1<<d;
        if(local)inbound[v*sector+u]|=1<<(d^1);
      }
      if(incoming&&(!obstacles||wallEdgeInteriorClear(bx,bz,ax,az))){
        inbound[i]|=1<<d;
        if(local)steps[v*sector+u]|=1<<(d^1);
      }
    }
  }
}
void refreshSector(int sx,int sz){
  SPATIAL_TICK(sectorFillStarted);
  prepareSectorOverlay(sx,sz,lazy_pass_ptr(),lazy_steps_ptr(),lazy_inbound_ptr());
  SPATIAL_TOCK(12,sectorFillStarted);SPATIAL_TICK(sectorGraphStarted);
  lazy_commit_sector(sx,sz);
  SPATIAL_TOCK(13,sectorGraphStarted);
}
// Removing a neighboring chunk cannot change the resident sector's cells or
// interior edges. Only edges facing the removed residency need resampling.
void refreshSectorResidencyEdges(int sx,int sz,uint8_t directions){
  if(!lazy_stage_sector(sx,sz)){refreshSector(sx,sz);return;}
  SPATIAL_TICK(sectorFillStarted);
  auto* pass=lazy_pass_ptr();auto* steps=lazy_steps_ptr();auto* inbound=lazy_inbound_ptr();
  constexpr int dx[4]={1,-1,0,0},dz[4]={0,0,1,-1};
  for(int d=0;d<4;d++)if(directions&(1<<d))for(int k=0;k<sector;k++){
    const int lx=d==0?sector-1:d==1?0:k,lz=d==2?sector-1:d==3?0:k;
    const int i=lz*sector+lx,x=sx*sector+lx,z=sz*sector+lz,nx=x+dx[d],nz=z+dz[d];
    steps[i]&=uint8_t(~(1<<d));inbound[i]&=uint8_t(~(1<<d));
    if(!pass[i])continue;
    if(!rasterAt(nx,nz)){
      const ChunkRaster* chunk=rasterAt(x,z);const int at=rasterIndex(*chunk,x,z);
      if((chunk->steps[at]&(1<<d))&&wallEdgeClear(x,z,nx,nz))steps[i]|=1<<d;
      if((chunk->inbound[at]&(1<<d))&&wallEdgeClear(nx,nz,x,z))inbound[i]|=1<<d;
    }else{
      if(edge(x,z,nx,nz))steps[i]|=1<<d;
      if(edge(nx,nz,x,z))inbound[i]|=1<<d;
    }
  }
  SPATIAL_TOCK(12,sectorFillStarted);SPATIAL_TICK(sectorGraphStarted);
  lazy_commit_sector(sx,sz);SPATIAL_TOCK(13,sectorGraphStarted);
}
template<class F> void forEachRectSector(int minX,int minZ,int maxX,int maxZ,F visit){
  if(!navReady)return;
  for(int cz=floorDiv(minZ+24,side);cz<=floorDiv(maxZ+24,side);cz++)
  for(int cx=floorDiv(minX+24,side);cx<=floorDiv(maxX+24,side);cx++){
    if(!chunkRasters->count(chunkKey(cx,cz)))continue;
    const int firstX=cx*side-24,firstZ=cz*side-24;
    if(maxX<firstX||minX>=firstX+side||maxZ<firstZ||minZ>=firstZ+side)continue;
    const int a=std::max(0,floorDiv(minX-firstX,sector)),b=std::min(3,floorDiv(maxX-firstX,sector));
    const int c=std::max(0,floorDiv(minZ-firstZ,sector)),d=std::min(3,floorDiv(maxZ-firstZ,sector));
    for(int sz=c;sz<=d;sz++)for(int sx=a;sx<=b;sx++)visit(firstX/sector+sx,firstZ/sector+sz);
  }
}
void refreshRect(int minX,int minZ,int maxX,int maxZ){
  forEachRectSector(minX,minZ,maxX,maxZ,[](int sx,int sz){refreshSector(sx,sz);});
}
void groundColorAt(double wx,double wz,float* output){
  if(worldBiome==1){
    const DesertSample sand=desertSample(wx,wz);
    const double fine=noise(wx*.057,wz*.057,7139);
    const double grass=.27+sand.dune*.37+fine*.14;
    const double gravel=sand.gravel*.20,shade=.96+noise(wx*.15,wz*.15,7151)*.055;
    constexpr double soil[3]={211.0/255,148.0/255,86.0/255};
    constexpr double light[3]={228.0/255,184.0/255,117.0/255};
    constexpr double rock[3]={183.0/255,118.0/255,77.0/255};
    for(int k=0;k<3;k++){
      const double base=soil[k]+(light[k]-soil[k])*grass;
      output[k]=float(std::clamp((base+(rock[k]-base)*gravel)*shade,0.0,1.0));
    }
    return;
  }
  const double patch=.58*noise(wx*.041,wz*.041,8913)
    +.28*noise(wx*.0832,wz*.0832,8913^9271)
    +.14*noise(wx*.1693,wz*.1693,8913^29714);
  const double grass=worldBiome==2||worldBiome==4?blend((patch-.20)/.39):blend((patch-.28)/.44);
  const double slope=std::hypot(latticeHeight(wx+1,wz)-latticeHeight(wx-1,wz),
    latticeHeight(wx,wz+1)-latticeHeight(wx,wz-1))*.5;
  const double rock=blend((slope-.42)/.98)*.62;
  const double bank=(1-blend((std::abs(wx-riverX(wz))-6)/4))*.58;
  const double shade=.94+noise(wx*.11,wz*.11,1181)*.12;
  constexpr double savannaSoil[3]={174.0/255,120.0/255,80.0/255};
  constexpr double savannaFoliage[3]={182.0/255,178.0/255,103.0/255};
  constexpr double savannaStone[3]={148.0/255,123.0/255,96.0/255};
  constexpr double riverSoil[3]={138.0/255,121.0/255,79.0/255};
  constexpr double riverFoliage[3]={127.0/255,156.0/255,76.0/255};
  constexpr double riverStone[3]={139.0/255,146.0/255,130.0/255};
  constexpr double volcanoSoil[3]={81.0/255,72.0/255,73.0/255};
  constexpr double volcanoFoliage[3]={121.0/255,114.0/255,72.0/255};
  constexpr double volcanoStone[3]={68.0/255,68.0/255,72.0/255};
  constexpr double mangroveSoil[3]={165.0/255,138.0/255,101.0/255};
  constexpr double mangroveFoliage[3]={148.0/255,155.0/255,102.0/255};
  constexpr double mangroveStone[3]={140.0/255,134.0/255,119.0/255};
  constexpr double canyonSoil[3]={185.0/255,116.0/255,67.0/255};
  constexpr double canyonFoliage[3]={173.0/255,152.0/255,96.0/255};
  constexpr double canyonStone[3]={189.0/255,101.0/255,64.0/255};
  constexpr double sand[3]={210.0/255,186.0/255,135.0/255};
  for(int k=0;k<3;k++){
    const double soil=worldBiome==5?canyonSoil[k]:worldBiome==4?mangroveSoil[k]:worldBiome==3?volcanoSoil[k]:worldBiome==2?riverSoil[k]:savannaSoil[k];
    const double foliage=worldBiome==5?canyonFoliage[k]:worldBiome==4?mangroveFoliage[k]:worldBiome==3?volcanoFoliage[k]:worldBiome==2?riverFoliage[k]:savannaFoliage[k];
    const double stone=worldBiome==5?canyonStone[k]:worldBiome==4?mangroveStone[k]:worldBiome==3?volcanoStone[k]:worldBiome==2?riverStone[k]:savannaStone[k];
    double color=soil+(foliage-soil)*grass;
    color+=(stone-color)*rock;
    const double riverBank=worldBiome==3?soil+(volcanoStone[k]-soil)*.35:soil+(sand[k]-soil)*.34;
    color+=(riverBank-color)*(worldBiome==4?wetlandMask(wx,wz)*.17:bank);
    output[k]=float(std::clamp(color*shade,0.0,1.0));
  }
}
// Selected scratch only. Resident ownership is published by populateChunk below.
// This still reads the live generation inputs; it is not safe on a worker yet.
double proceduralPropSpacing(int type){
  constexpr double savannaSpacing[6]={13.5,7,2.8,9,10,32};
  constexpr double desertSpacing[6]={19,11,4.6,15,23,54};
  constexpr double canyonSpacing[6]={13,5.2,3.5,9,19,31};
  // Estuary-only canopy trial: closer tree cells, unchanged low fern layer.
  if(mangroveNetwork&&type==0)return 8.5;
  return worldBiome==1?desertSpacing[type]:worldBiome==5?canyonSpacing[type]:savannaSpacing[type];
}
std::pair<double,double> proceduralPropPosition(int type,int gx,int gz,double cell){
  return {(gx+.14+unit(cellHash(gx,gz,310+type))*.72)*cell,
    (gz+.14+unit(cellHash(gx,gz,311+type))*.72)*cell};
}
void buildSelectedVisual(){
  const int cx=chunkX,cz=chunkZ,x0=cx*side-24,z0=cz*side-24;
  heights.assign(grid*grid,0);colors.assign(grid*grid*3,0);
  water.assign(side*side,0);waterLevels.assign(side*side,0);
  SPATIAL_TICK(colorStarted);
  for(int z=0;z<grid;z++)for(int x=0;x<grid;x++){
    const int i=z*grid+x,wx=x0+x,wz=z0+z;
    heights[i]=float(latticeHeight(wx,wz));
    // Biome-specific colors come from this C++ world, not a second JS recipe.
    groundColorAt(wx,wz,colors.data()+i*3);
  }
  SPATIAL_TOCK(7,colorStarted);SPATIAL_TICK(waterStarted);
  for(int z=0;z<side;z++)for(int x=0;x<side;x++){
    const double level=fluidLevel(x0+x+.5,z0+z+.5);
    water[z*side+x]=level!=0;waterLevels[z*side+x]=float(level);
  }
  SPATIAL_TOCK(8,waterStarted);SPATIAL_TICK(maskStarted);
  buildGroundMask(cx,cz);
  SPATIAL_TOCK(9,maskStarted);SPATIAL_TICK(meshStarted);
  buildWaterMesh(cx,cz);
  SPATIAL_TOCK(10,meshStarted);
  selectedVisualPending=false;
}
void ensureSelectedVisual(){if(selectedVisualPending)buildSelectedVisual();}
void prepareSelectedChunk(int cx,int cz,bool visual){
  // Spatial-only refreshes must not declare older visual arrays current.
  selectedVisualPending=!visual;
  SPATIAL_TICK(populateStarted);SPATIAL_TICK(setupStarted);
  chunkX=cx;chunkZ=cz;props.clear();solidProps.clear();haloPropCount=0;
  selectNearbySettlements(cx,cz);
  // The standalone no-entry WASM binary has no startup constructor pass.
  preparePonds(cx,cz);
  if(visual){
    heights.assign(grid*grid,0);colors.assign(grid*grid*3,0);
    water.assign(side*side,0);waterLevels.assign(side*side,0);
  }
  SPATIAL_TOCK(5,setupStarted);SPATIAL_TICK(latticeStarted);
  const int x0=cx*side-24,z0=cz*side-24;
  lattice.resize(latticeSpan*latticeSpan);
  for(int z=0;z<latticeSpan;z++)for(int x=0;x<latticeSpan;x++)
    lattice[z*latticeSpan+x]=height(x0+x-pad,z0+z-pad);
  SPATIAL_TOCK(6,latticeStarted);
  if(visual)buildSelectedVisual();
  SPATIAL_TICK(propsStarted);
  constexpr double savannaDensity[6]={.53,.51,.72,.30,.28,.63};
  constexpr double desertDensity[6]={.30,.22,.035,.17,.10,.12};
  constexpr double riverDensity[6]={.62,.63,.64,.28,.26,.57};
  constexpr double volcanoDensity[6]={.39,.44,.53,.52,.24,.60};
  constexpr double mangroveDensity[6]={.64,.72,1.0,.24,.18,.44};
  constexpr double canyonDensity[6]={.36,.40,.42,.55,.16,.40};
  constexpr int savannaOffsets[6]={0,4,7,10,13,17},savannaCounts[6]={4,3,3,3,4,2};
  constexpr int desertOffsets[6]={0,4,6,10,15,17},desertCounts[6]={4,2,4,5,2,3};
  constexpr int canyonOffsets[6]={0,5,7,10,15,2},canyonCounts[6]={2,2,3,5,2,3};
  // Generic scatter uses SLOTS radii; desert scatter uses authored bounds.
  // Keep the same distinction so long branches do not close generic corridors.
  constexpr float radii[20]={3.8f,3.1f,3.0f,1.7f,1.1f,.9f,1.4f,.45f,.35f,.5f,1.2f,1.7f,1.2f,1.8f,1.3f,1.0f,.9f,1.7f,4.0f,5.0f};
  constexpr float desertRadii[20]={3.6568f,2.4170f,2.3057f,2.4988f,.8174f,.7033f,.7061f,.6348f,.5378f,.6449f,1.4225f,2.2645f,1.05f,1.7903f,1.9822f,.85f,1.35f,5.2349f,5.9548f,2.4f};
  constexpr float canyonRadii[20]={4.2725f,2.9148f,11.9575f,8.5710f,11.2582f,.7518f,.9655f,.5382f,.6040f,.5602f,1.7548f,3.4760f,1.2f,1.8f,1.45f,.9f,1.2369f,1.3973f,6.1408f,3.25f};
  for(int type=0;type<6;type++){
    const double cell=proceduralPropSpacing(type);
    // A neighbor owns and renders a prop whose footprint crosses our edge.
    // Generate its collision record from the same global cells, without
    // duplicating the visible instance in this chunk.
    constexpr double halo=10;
    for(int gz=int(std::floor((double(z0)-halo)/cell));gz<=int(std::floor((double(z0+48)+halo)/cell));gz++)
      for(int gx=int(std::floor((double(x0)-halo)/cell));gx<=int(std::floor((double(x0+48)+halo)/cell));gx++){
        const uint32_t h=cellHash(gx,gz,301+type*71);
        if(unit(h)>(worldBiome==1?desertDensity[type]:worldBiome==2?riverDensity[type]:worldBiome==3?volcanoDensity[type]:worldBiome==4?mangroveDensity[type]:worldBiome==5?canyonDensity[type]:savannaDensity[type]))continue;
         const auto position=proceduralPropPosition(type,gx,gz,cell);
         const double x=position.first,z=position.second;
        if(x<x0-halo||x>=x0+48+halo||z<z0-halo||z>=z0+48+halo)continue;
        const float scale=worldBiome==5&&type==5?
          float(.64+unit(cellHash(gx,gz,312+type))*.23):
          float(.78+unit(cellHash(gx,gz,312+type))*.43);
        int slot=(worldBiome==1?desertOffsets[type]:worldBiome==5?canyonOffsets[type]:savannaOffsets[type])+
          int(cellHash(gx,gz,315+type)%(worldBiome==1?desertCounts[type]:worldBiome==5?canyonCounts[type]:savannaCounts[type]));
        if(mangroveNetwork&&type==0){
          // Correlated canopy patches, with occasional coastal palms. Keep
          // the same global cell identity for removal and chunk ownership.
          const double canopy=.65+.25*noise(x*.025,z*.025,9321);
          const double choice=unit(cellHash(gx,gz,9323));
          slot=choice<canopy?(cellHash(gx,gz,9325)%2):2+(cellHash(gx,gz,9327)%2);
        }
        if(removedProps().count({type,gx,gz}))continue;
        const double waterLevel=fluidLevel(x,z);
        const bool mangroveHabitat=worldBiome==4&&(slot==0||slot==1||slot==4);
        if(mangroveHabitat){
          // The estuary supports rooted canopy on emerged islands as well
          // as wet banks; legacy recipes keep their original habitat mask.
          if(!mangroveNetwork&&wetlandMask(x,z)<.56)continue;
        }
        else if((worldBiome==2&&slot==9)?waterLevel==0:waterLevel!=0)continue;
        if(worldBiome==2&&(slot==7||slot==17)&&
           std::abs(std::abs(x-riverX(z))-6.1)>15)continue;
        const float radius=(worldBiome==1?desertRadii[slot]:worldBiome==5?canyonRadii[slot]:radii[slot])*scale;
        if(worldBiome==5){
          const double distance=std::abs(x-riverX(z));
          const int side=x<riverX(z)?-1:1;
          if(canyonOpenRight&&side>0&&type==5)continue;
          const double wallStart=17.8+noise(z*.014,side*17,2803)*5.5;
          // Keep one continuous dry ingress on each bank for the largest
          // animal. Solid procedural props otherwise seal short canyon pockets
          // even where the terrain itself leaves a traversable corridor.
          const bool solid=solidSlot(slot);
          const double lane=mainRiverReach(z)+4.2;
          if(solid&&std::abs(distance-lane)<radius+1.55+1.0)continue;
          if(distance-radius<mainRiverReach(z)+.3)continue;
          if(type==0&&distance>wallStart-1.1)continue;
          if((type==1||type==2||type==4)&&
             distance>wallStart-1.1&&distance<wallStart+18)continue;
          if(type==5&&(distance<wallStart+12||distance>74))continue;
          if(type!=3&&type!=5&&std::hypot(surface(x+.8,z)-surface(x-.8,z),
             surface(x,z+.8)-surface(x,z-.8))/1.6>.36)continue;
        }
        if(std::any_of(nearbySettlements.begin(),nearbySettlements.end(),[&](size_t i){
          const Settlement& site=settlements[i];
          return std::hypot(x-site.x,z-site.z)<site.clearRadius+radius+4;
        }))continue;
        const Prop prop={float(x),float(z),float(waterLevel!=0?waterLevel:surface(x,z)),radius,scale,
          float(unit(cellHash(gx,gz,317))*2*pi),slot,type,gx,gz};
        const bool owned=x>=x0&&x<x0+48&&z>=z0&&z<z0+48;
        if(owned)props.push_back(prop);
        if(solidSlot(slot)&&
           x+radius+maxIndexedRadius>=x0&&x-radius-maxIndexedRadius<x0+48&&
           z+radius+maxIndexedRadius>=z0&&z-radius-maxIndexedRadius<z0+48){
          solidProps.push_back(prop);
          if(!owned)haloPropCount++;
        }
      }
  }
  for(const Pond& p:ponds){
    const bool owned=p.x>=x0&&p.x<x0+side&&p.z>=z0&&p.z<z0+side;
    const Prop prop={float(p.x),float(p.z),float(p.level),float(p.radius),float(p.radius/4),0,19,6,
      int(std::lround(p.x)),int(std::lround(p.z))};
    if(owned)props.push_back(prop);
    if(p.x+p.radius+maxIndexedRadius>=x0&&p.x-p.radius-maxIndexedRadius<x0+side&&
       p.z+p.radius+maxIndexedRadius>=z0&&p.z-p.radius-maxIndexedRadius<z0+side){
      solidProps.push_back(prop);if(!owned)haloPropCount++;
    }
  }
  indexSolidProps();
  SPATIAL_TOCK(11,propsStarted);SPATIAL_TOCK(0,populateStarted);
}
// A completed job owns every output buffer. Moving it to the publication
// thread transfers ownership, not procedural work or a second live world.
struct PreparedChunkData {
  int cx=0,cz=0,halo=0;
  std::vector<float> heights,colors,waterLevels,waterTriangles;
  std::vector<uint8_t> water,groundMask;
  std::vector<double> lattice;
  std::vector<Pond> ponds;
  std::vector<Prop> props,solidProps;
  std::array<std::vector<int>,propBucketSide*propBucketSide> propBuckets;
  std::vector<size_t> nearbySettlements;
  bool visualPending=false;
};
PreparedChunkData takePreparedChunkData(){
  return {chunkX,chunkZ,haloPropCount,std::move(heights),std::move(colors),
    std::move(waterLevels),std::move(waterTriangles),std::move(water),
    std::move(groundMask),std::move(lattice),std::move(ponds),std::move(props),
    std::move(solidProps),std::move(propBuckets),std::move(nearbySettlements),selectedVisualPending};
}
// Optional, bounded resources of one non-effective native proposal. These are
// outputs of the canonical recipe, not another resident world or navigation map.
struct PreparedNavigationDependencies {
  std::array<bool,navigationProfiles> ready{},worker{};
  std::array<float,navigationProfiles> radius{};
  std::array<uint32_t,navigationProfiles> revision{};
};
struct PreparedChunkNavigation : PreparedNavigationDependencies {
  std::array<std::optional<ChunkRaster>,navigationProfiles> rasters;
  std::array<std::vector<PreparedSector>,navigationProfiles> sectors;
};
struct PreparedPropNavigation : PreparedNavigationDependencies {
  std::array<std::vector<ChunkRaster>,navigationProfiles> rasters;
  std::array<std::vector<PreparedSector>,navigationProfiles> sectors;
};
struct PreparedTerrainChunk {
  int cx,cz;
  std::array<std::optional<ChunkRaster>,navigationProfiles> rasters;
  std::array<std::vector<PreparedSector>,navigationProfiles> sectors;
};
struct PreparedTerrainNavigation : PreparedNavigationDependencies {
  std::vector<PreparedTerrainChunk> chunks;
};
bool preparedNavigationCurrent(const PreparedNavigationDependencies& prepared){
  struct ContextGuard {int previous=lazy_selected_context();~ContextGuard(){lazy_select_context(previous);}} restore;
  for(int i=0;i<navigationProfiles;i++){
    const auto* profile=navProfiles[i];const bool ready=profile&&profile->ready;
    if(ready!=prepared.ready[i]||ready&&(profile->radius!=prepared.radius[i]||profile->worker!=prepared.worker[i]))return false;
    if(ready){lazy_select_context(i);if(lazy_route_revision()!=prepared.revision[i])return false;}
  }
  return true;
}
bool preparedNavigationCurrent(const PreparedChunkNavigation& prepared){
  if(!preparedNavigationCurrent(static_cast<const PreparedNavigationDependencies&>(prepared)))return false;
  for(int i=0;i<navigationProfiles;i++)if(prepared.ready[i]&&!prepared.rasters[i])return false;
  return true;
}
struct TerrainProposal;
struct WorldResourcePreview {
  enum class Collapse {None,Center,SolidWall,SolidWallBatch,WorkdayShield,Gate};
  bool gateAddition=false,gateRemoval=false,staticBarrierRemoval=false;
  Collapse collapse=Collapse::None;
  int fixedGateCount=0;
  int workCenter=0;
  std::array<int,3> gateRemovalIds{};
  std::vector<float> barrierAdditions;
  std::array<double,9> header{};
  bool publishChunks=true;
  std::optional<PreparedChunkNavigation> addition;
  std::optional<PreparedPropNavigation> propChange;
  std::shared_ptr<TerrainProposal> terrainChange;
  std::map<std::pair<int,int>,PreparedChunkData> chunks;
  std::set<std::pair<int,int>> removed;
  std::vector<int32_t> changes;
};
WILD_SAMPLING_LOCAL std::shared_ptr<WorldResourcePreview> worldResourcePreview;
WILD_SAMPLING_LOCAL WorldResourcePreview* worldResourcePreviewCapture=nullptr;
WorldResourcePreview* worldResourcePreviewApplying=nullptr;
void captureWorldResourcePreview(PreparedChunkData data){
  if(worldResourcePreviewCapture)worldResourcePreviewCapture->chunks.insert_or_assign({data.cx,data.cz},std::move(data));
}
void selectPreparedChunkData(PreparedChunkData data){
  selectedVisualPending=data.visualPending;
  chunkX=data.cx;chunkZ=data.cz;haloPropCount=data.halo;
  heights=std::move(data.heights);colors=std::move(data.colors);
  waterLevels=std::move(data.waterLevels);waterTriangles=std::move(data.waterTriangles);
  water=std::move(data.water);groundMask=std::move(data.groundMask);
  lattice=std::move(data.lattice);ponds=std::move(data.ponds);
  props=std::move(data.props);solidProps=std::move(data.solidProps);
  propBuckets=std::move(data.propBuckets);nearbySettlements=std::move(data.nearbySettlements);
}
// A visual query must never publish its scratch chunk or replace the currently
// selected simulation buffers. The old selection is moved back on every exit.
struct ScopedVisualQueryChunk {
  PreparedChunkData previous;
  ScopedVisualQueryChunk():previous(takePreparedChunkData()){}
  ~ScopedVisualQueryChunk(){selectPreparedChunkData(std::move(previous));}
  ScopedVisualQueryChunk(const ScopedVisualQueryChunk&)=delete;
  ScopedVisualQueryChunk& operator=(const ScopedVisualQueryChunk&)=delete;
};
void publishSelectedChunk(){
  recordWorldResourceChunk(chunkX,chunkZ);
  const auto key=chunkKey(chunkX,chunkZ);
  // Settlement changes invalidate relief explicitly; ordinary selection keeps it.
  if(!residentSpatial().count(key))residentSpatial()[key]={lattice,ponds};
  residentSolidProps()[key]=solidProps;
  residentVisibleProps()[key]=props;
}
SpatialResidencyRegion residencyRegion(int cx,int cz){
  const double x=double(cx)*side-24,z=double(cz)*side-24;return {x,z,x+side,z+side};
}
void populateChunk(int cx,int cz,bool visual=true){
  prepareSelectedChunk(cx,cz,visual);
  auto prepared=takePreparedChunkData();
  selectPreparedChunkData(std::move(prepared));
  publishSelectedChunk();
}
// Select an already resident spatial snapshot. Visual composition is
// needed only if a caller actually reads this replacement chunk's render data.
void selectResidentChunk(int cx,int cz){
  const auto key=chunkKey(cx,cz);
  const auto spatial=residentSpatial().find(key);
  const auto solid=residentSolidProps().find(key),visible=residentVisibleProps().find(key);
  if(spatial==residentSpatial().end()||solid==residentSolidProps().end()||visible==residentVisibleProps().end()){
    populateChunk(cx,cz);return;
  }
  chunkX=cx;chunkZ=cz;lattice=spatial->second.lattice;ponds=spatial->second.ponds;
  solidProps=solid->second;props=visible->second;selectNearbySettlements(cx,cz);
  haloPropCount=0;const int x0=cx*side-24,z0=cz*side-24;
  for(const auto& p:solidProps)if(p.x<x0||p.x>=x0+side||p.z<z0||p.z>=z0+side)++haloPropCount;
  indexSolidProps();selectedVisualPending=true;
}
// Preparation owns its output; live navigation is not modified until installation.
// Each stripe owns its east and south edges. Sample one extra row for
// those endpoints before walking the stripe, and carry it into the next.
void prepareRasterRows(ChunkRaster& result,int first,int end){
  auto& staticPass=result.pass;auto& staticSteps=result.steps;
  const int firstX=chunkX*side-24,firstZ=chunkZ*side-24;
  if(!first){
    result={chunkX,chunkZ,{},{},{}};
    staticPass.resize(side*side);staticSteps.resize(side*side);
  }
  for(int z=first?first+1:0;z<std::min(end+1,side);++z)
    for(int x=0;x<side;++x)staticPass[z*side+x]=terrainPropWalkable(firstX+x,firstZ+z);
  constexpr int dx[4]={1,-1,0,0},dz[4]={0,0,1,-1};
  for(int z=first;z<end;z++)for(int x=0;x<side;x++){
    const int wx=firstX+x,wz=firstZ+z,i=z*side+x;
    if(!staticPass[i])continue;
    // Interior edges are symmetric: the endpoint passability was already
    // sampled, so test the three interior points once for both directions.
    for(const int d:{0,2}){
      const int nx=wx+dx[d],nz=wz+dz[d];
      const int localX=x+dx[d],localZ=z+dz[d];
      if(localX<side&&localZ<side){
        const int next=localZ*side+localX;
        if(staticPass[next]&&terrainPropSegment(wx,wz,nx,nz)){
          staticSteps[i]|=1<<d;staticSteps[next]|=1<<(d^1);
        }
      }else if(terrainPropEdge(wx,wz,nx,nz))staticSteps[i]|=1<<d;
    }
    for(const int d:{1,3})if((d==1&&x==0)||(d==3&&z==0))
      if(terrainPropEdge(wx,wz,wx+dx[d],wz+dz[d]))staticSteps[i]|=1<<d;
  }
  if(end==side)result.inbound=staticSteps;
}
ChunkRaster prepareActiveRaster(){
  ChunkRaster result;
  prepareRasterRows(result,0,side);
  return result;
}
void installPreparedRaster(ChunkRaster raster){
  const auto key=chunkKey(raster.cx,raster.cz);
  chunkRasters->insert_or_assign(key,std::move(raster));
}
void buildActiveRaster(){installPreparedRaster(prepareActiveRaster());}
// Same prepared sector format and installation for synchronous proposals and
// the existing pthread preparer. Neither preparation publishes a graph tile.
std::vector<PreparedSector> prepareChunkAndNeighborSectors(int cx,int cz){
  std::vector<PreparedSector> sectors;
  const auto prepare=[&](int x,int z){sectors.push_back({x,z});auto& out=sectors.back();prepareSectorOverlay(x,z,out.pass.data(),out.steps.data(),out.inbound.data());};
  const int firstX=(cx*side-24)/sector,firstZ=(cz*side-24)/sector;
  for(int z=0;z<4;z++)for(int x=0;x<4;x++)prepare(firstX+x,firstZ+z);
  constexpr int dx[4]={1,-1,0,0},dz[4]={0,0,1,-1};
  for(int d=0;d<4;d++){
    const int nx=cx+dx[d],nz=cz+dz[d];if(!chunkRasters->count(chunkKey(nx,nz)))continue;
    const int x0=(nx*side-24)/sector,z0=(nz*side-24)/sector;
    for(int i=0;i<4;i++)prepare(x0+(d==0?0:d==1?3:i),z0+(d==2?0:d==3?3:i));
  }
  return sectors;
}
void installPreparedSectors(const std::vector<PreparedSector>& sectors){
  for(const auto& tile:sectors){
    std::copy(tile.pass.begin(),tile.pass.end(),lazy_pass_ptr());
    std::copy(tile.steps.begin(),tile.steps.end(),lazy_steps_ptr());
    std::copy(tile.inbound.begin(),tile.inbound.end(),lazy_inbound_ptr());lazy_commit_sector(tile.x,tile.z);
  }
}
PreparedChunkNavigation prepareSelectedChunkNavigation(){
  PreparedChunkNavigation result;
  const int previous=activeProfile;
  struct ProfileGuard {int previous;~ProfileGuard(){selectProfile(previous);}} restore{previous};
  // Canonical addition publishes this relief before rasterization. Supply that
  // identical view privately, without changing live residence or input revisions.
  std::unordered_map<uint64_t,ChunkSpatialSample> samples;
  for(int z=chunkZ-1;z<=chunkZ+1;z++)for(int x=chunkX-1;x<=chunkX+1;x++){
    const auto found=residentSpatial().find(chunkKey(x,z));if(found!=residentSpatial().end())samples.emplace(found->first,found->second);
  }
  samples.insert_or_assign(chunkKey(chunkX,chunkZ),ChunkSpatialSample{lattice,ponds});
  struct SampleGuard {decltype(residentSpatialRegistry) previous;~SampleGuard(){residentSpatialRegistry=previous;}} sampleGuard{residentSpatialRegistry};residentSpatialRegistry=&samples;
  saveProfile();
  for(int i=0;i<navigationProfiles;i++){
    const auto* profile=navProfiles[i];result.ready[i]=profile&&profile->ready;if(!result.ready[i])continue;
    result.radius[i]=profile->radius;result.worker[i]=profile->worker;selectProfile(i);result.revision[i]=lazy_route_revision();
    std::unordered_map<uint64_t,ChunkRaster> neighbors;
    for(int z=chunkZ-1;z<=chunkZ+1;z++)for(int x=chunkX-1;x<=chunkX+1;x++){
      const auto found=chunkRasters->find(chunkKey(x,z));if(found!=chunkRasters->end())neighbors.emplace(found->first,found->second);
    }
    neighbors.insert_or_assign(chunkKey(chunkX,chunkZ),prepareActiveRaster());
    struct RasterGuard {decltype(chunkRasters) previous;~RasterGuard(){chunkRasters=previous;}} rasterGuard{chunkRasters};chunkRasters=&neighbors;
    result.sectors[i]=prepareChunkAndNeighborSectors(chunkX,chunkZ);result.rasters[i]=std::move(neighbors.at(chunkKey(chunkX,chunkZ)));
  }
  return result;
}

#ifdef __EMSCRIPTEN_PTHREADS__
#include "spatial-preparation-worker.inc"
#endif
void patchActiveRaster(const Prop& changed){
  const auto it=chunkRasters->find(chunkKey(chunkX,chunkZ));
  if(it==chunkRasters->end())return;
  ChunkRaster& raster=it->second;
  const int firstX=chunkX*side-24,firstZ=chunkZ*side-24;
  // An edge can change when either endpoint or an interior sample touches
  // the removed footprint. Two extra cells cover both sides of that edge.
  const double reach=changed.radius+radiusNow+2;
  const int minX=std::max(firstX,int(std::floor(changed.x-reach)));
  const int maxX=std::min(firstX+side-1,int(std::ceil(changed.x+reach)));
  const int minZ=std::max(firstZ,int(std::floor(changed.z-reach)));
  const int maxZ=std::min(firstZ+side-1,int(std::ceil(changed.z+reach)));
  constexpr int dx[4]={1,-1,0,0},dz[4]={0,0,1,-1};
  for(int z=minZ;z<=maxZ;z++)for(int x=minX;x<=maxX;x++){
    const int i=(z-firstZ)*side+x-firstX;
    raster.pass[i]=terrainPropWalkable(x,z);
    raster.steps[i]=raster.inbound[i]=0;
    if(!raster.pass[i])continue;
    for(int d=0;d<4;d++){
      if(terrainPropEdge(x,z,x+dx[d],z+dz[d]))raster.steps[i]|=1<<d;
      if(terrainPropEdge(x+dx[d],z+dz[d],x,z))raster.inbound[i]|=1<<d;
    }
  }
}
// Detour-style tile preparation: sample the canonical patch on owned raster
// copies, then install the completed tiles only after the proposal is accepted.
// Only chunks touched by the patch or its sector borders enter this scratch map.
void preparePropNavigation(const std::vector<Prop>& changed,bool single){
  auto& preview=*worldResourcePreviewCapture;
  PreparedPropNavigation result;ScopedVisualQueryChunk selected;
  const int previous=activeProfile;
  struct ProfileGuard {int previous;~ProfileGuard(){selectProfile(previous);}} restore{previous};
  saveProfile();
  for(int profile=0;profile<navigationProfiles;profile++){
    const auto* source=navProfiles[profile];result.ready[profile]=source&&source->ready;
    if(!result.ready[profile])continue;
    selectProfile(profile);result.radius[profile]=radiusNow;result.worker[profile]=workerNow;result.revision[profile]=lazy_route_revision();
    std::vector<std::pair<int,int>> tiles;
    for(const auto& prop:changed){
      const double reach=prop.radius+radiusNow+2;
      forEachRectSector(int(std::floor(prop.x-reach)),int(std::floor(prop.z-reach)),
        int(std::ceil(prop.x+reach)),int(std::ceil(prop.z+reach)),[&](int x,int z){tiles.emplace_back(x,z);});
    }
    if(!single){
      std::sort(tiles.begin(),tiles.end(),[](const auto& a,const auto& b){return chunkKey(a.first,a.second)<chunkKey(b.first,b.second);});
      tiles.erase(std::unique(tiles.begin(),tiles.end()),tiles.end());
    }
    std::unordered_map<uint64_t,ChunkRaster> scratch;
    const auto copy=[&](int x,int z){const auto found=chunkRasters->find(chunkKey(x,z));if(found!=chunkRasters->end())scratch.emplace(found->first,found->second);};
    for(const auto& [point,data]:preview.chunks)copy(point.first,point.second);
    for(const auto& [x,z]:tiles){const int cx=floorDiv(x*sector+24,side),cz=floorDiv(z*sector+24,side);
      copy(cx,cz);copy(cx+1,cz);copy(cx-1,cz);copy(cx,cz+1);copy(cx,cz-1);}
    struct RasterGuard {decltype(chunkRasters) previous;~RasterGuard(){chunkRasters=previous;}} rasterGuard{chunkRasters};chunkRasters=&scratch;
    for(const auto& [point,data]:preview.chunks){
      selectPreparedChunkData(data);
      for(const auto& prop:changed)patchActiveRaster(prop);
    }
    for(const auto& [x,z]:tiles){auto& out=result.sectors[profile].emplace_back();out.x=x;out.z=z;
      prepareSectorOverlay(x,z,out.pass.data(),out.steps.data(),out.inbound.data());}
    for(const auto& [point,data]:preview.chunks){const auto found=scratch.find(chunkKey(point.first,point.second));
      if(found!=scratch.end())result.rasters[profile].push_back(std::move(found->second));}
  }
  preview.propChange=std::move(result);
}
// Sample the same per-chunk/per-profile sequence as the terrain committer.
// Neighbor border tiles must see earlier rebuilt rasters and later old rasters,
// exactly as on the canonical path, including intermediate graph revisions.
PreparedTerrainNavigation prepareTerrainNavigation(const std::map<std::pair<int,int>,PreparedChunkData>& chunks){
  PreparedTerrainNavigation result;ScopedVisualQueryChunk selected;
  const int previous=activeProfile;
  struct ProfileGuard {int previous;~ProfileGuard(){selectProfile(previous);}} restore{previous};
  std::array<std::unordered_map<uint64_t,ChunkRaster>,navigationProfiles> scratch;
  saveProfile();
  for(int profile=0;profile<navigationProfiles;profile++){
    const auto* source=navProfiles[profile];result.ready[profile]=source&&source->ready;
    if(!result.ready[profile])continue;
    selectProfile(profile);result.radius[profile]=radiusNow;result.worker[profile]=workerNow;result.revision[profile]=lazy_route_revision();
    for(const auto& [point,data]:chunks)for(int z=point.second-1;z<=point.second+1;z++)for(int x=point.first-1;x<=point.first+1;x++){
      const auto found=chunkRasters->find(chunkKey(x,z));if(found!=chunkRasters->end())scratch[profile].emplace(found->first,found->second);
    }
  }
  for(const auto& [point,data]:chunks){
    selectPreparedChunkData(data);auto& step=result.chunks.emplace_back();step.cx=point.first;step.cz=point.second;
    for(int profile=0;profile<navigationProfiles;profile++){
      selectProfile(profile);if(!navReady)continue;
      struct RasterGuard {decltype(chunkRasters) previous;~RasterGuard(){chunkRasters=previous;}} rasterGuard{chunkRasters};chunkRasters=&scratch[profile];
      auto raster=prepareActiveRaster();scratch[profile].insert_or_assign(chunkKey(step.cx,step.cz),raster);step.rasters[profile]=std::move(raster);
      step.sectors[profile]=prepareChunkAndNeighborSectors(step.cx,step.cz);
    }
  }
  return result;
}
bool installPreparedPropChange(const std::vector<std::pair<int,int>>& affected){
  auto* prepared=worldResourcePreviewApplying;
  if(!prepared||!prepared->propChange)return false;
  const int selectedX=chunkX,selectedZ=chunkZ,previous=activeProfile;
  for(const auto& point:affected){selectPreparedChunkData(prepared->chunks.at(point));publishSelectedChunk();}
  for(int profile=0;profile<navigationProfiles;profile++){
    selectProfile(profile);if(!navReady)continue;
    for(auto& raster:prepared->propChange->rasters[profile])installPreparedRaster(std::move(raster));
    installPreparedSectors(prepared->propChange->sectors[profile]);
  }
  selectProfile(previous);
  if(!loadedChunks.empty()&&(chunkX!=selectedX||chunkZ!=selectedZ))selectResidentChunk(selectedX,selectedZ);
  return true;
}
void commitChunkSectors(int cx,int cz){
  const int firstX=cx*side-24,firstZ=cz*side-24;
  for(int sz=0;sz<4;sz++)for(int sx=0;sx<4;sx++)refreshSector(firstX/sector+sx,firstZ/sector+sz);
}
void commitActiveSectors(){commitChunkSectors(chunkX,chunkZ);}
void refreshNeighborBorders(int cx,int cz){
  constexpr int dx[4]={1,-1,0,0},dz[4]={0,0,1,-1};
  for(int direction=0;direction<4;direction++){
    const int nx=cx+dx[direction],nz=cz+dz[direction];
    if(!chunkRasters->count(chunkKey(nx,nz)))continue;
    const int firstX=(nx*side-24)/sector,firstZ=(nz*side-24)/sector;
    for(int i=0;i<4;i++){
      const int sx=firstX+(direction==0?0:direction==1?3:i);
      const int sz=firstZ+(direction==2?0:direction==3?3:i);
      refreshSector(sx,sz);
    }
  }
}
Settlement makeSettlement(double x,double z,double hx,double hz){
  const double samples[5]={baseHeight(x-hx,z-hz),baseHeight(x+hx,z-hz),
    baseHeight(x,z),baseHeight(x-hx,z+hz),baseHeight(x+hx,z+hz)};
  std::array<double,5> sorted;std::copy(samples,samples+5,sorted.begin());
  std::sort(sorted.begin(),sorted.end());
  const double clear=std::max(19.0,std::hypot(hx,hz));
  return {true,x,z,sorted[2],hx,hz,clear,clear+6,clear+13};
}
void refreshSettlementChunks(const std::vector<Settlement>& changed){
  ++terrainInputRevision;
  removedPropGeometry().clear();
  const int selectedX=chunkX,selectedZ=chunkZ,previous=activeProfile;
  changedSettlementChunks.clear();
  bool touched=false;
  for(const auto& [cx,cz]:loadedChunks){
    const int chunkCx=cx,chunkCz=cz;
    if(!std::any_of(changed.begin(),changed.end(),[&](const Settlement& site){
      return settlementNearChunk(site,chunkCx,chunkCz);
    }))continue;
    touched=true;
    changedSettlementChunks.push_back(cx);
    changedSettlementChunks.push_back(cz);
    residentSpatial().erase(chunkKey(cx,cz));
    populateChunk(cx,cz);
    for(int profile=0;profile<navigationProfiles;profile++){
      selectProfile(profile);
      if(!navReady)continue;
      buildActiveRaster();commitActiveSectors();refreshNeighborBorders(cx,cz);
    }
  }
  selectProfile(previous);
  if(touched)populateChunk(selectedX,selectedZ);
}
void refreshBarrier(const Barrier& barrier){
  ++overlayRevision;
  if(batchingBarriers){deferredBarrierRefresh.push_back(barrier);return;}
  const float maxRadius=maxBuiltRadius();
  const int r=int(std::ceil(maxRadius))+1,previous=activeProfile;
  for(int profile=0;profile<navigationProfiles;profile++){
    selectProfile(profile);
    const float extentX=barrierExtentX(barrier),extentZ=barrierExtentZ(barrier);
    refreshRect(int(std::floor(barrier.x-extentX))-r,
      int(std::floor(barrier.z-extentZ))-r,
      int(std::ceil(barrier.x+extentX))+r,
      int(std::ceil(barrier.z+extentZ))+r);
  }
  selectProfile(previous);
}
void refreshPolygon(const PolygonObstacle& polygon){
  ++overlayRevision;
  const int r=int(std::ceil(maxBuiltRadius()))+1,previous=activeProfile;
  for(int profile=0;profile<navigationProfiles;profile++){
    selectProfile(profile);
    if(navReady)refreshRect(int(std::floor(polygon.minX))-r,
      int(std::floor(polygon.minZ))-r,int(std::ceil(polygon.maxX))+r,
      int(std::ceil(polygon.maxZ))+r);
  }
  selectProfile(previous);
}
void refreshRemovedPropChunks(const Prop* changed){
  ++terrainInputRevision;
  const int selectedX=chunkX,selectedZ=chunkZ,previous=activeProfile;
  std::vector<std::pair<int,int>> affected;
  for(const auto& [cx,cz]:loadedChunks){
    const int firstX=cx*side-24,firstZ=cz*side-24;
    if(changed&&(
      changed->x+changed->radius+maxIndexedRadius<firstX||
      changed->x-changed->radius-maxIndexedRadius>=firstX+side||
      changed->z+changed->radius+maxIndexedRadius<firstZ||
      changed->z-changed->radius-maxIndexedRadius>=firstZ+side))continue;
    affected.emplace_back(cx,cz);
  }
  // The generated relief and props do not depend on the movement profile.
  // Populate each affected chunk once, then update its per-profile raster.
  if(installPreparedPropChange(affected))return;
  for(const auto& [cx,cz]:affected){
    populateChunk(cx,cz,false);
    for(int profile=0;profile<navigationProfiles;profile++){
      selectProfile(profile);
      if(!navReady)continue;
      if(changed)patchActiveRaster(*changed);
      else buildActiveRaster();
    }
  }
  for(int profile=0;profile<navigationProfiles;profile++){
    selectProfile(profile);
    if(!navReady)continue;
    if(changed){
      const double reach=changed->radius+radiusNow+2;
      refreshRect(int(std::floor(changed->x-reach)),int(std::floor(changed->z-reach)),
        int(std::ceil(changed->x+reach)),int(std::ceil(changed->z+reach)));
    }else{
      for(const auto& [cx,cz]:affected){
        chunkX=cx;chunkZ=cz;
        commitActiveSectors();refreshNeighborBorders(cx,cz);
      }
    }
  }
  selectProfile(previous);
  if(!loadedChunks.empty()&&(chunkX!=selectedX||chunkZ!=selectedZ))
    selectResidentChunk(selectedX,selectedZ);
}
void refreshRemovedPropChunksBatch(const std::vector<Prop>& changed,
    const std::set<std::pair<int,int>>* knownChunks=nullptr){
  ++terrainInputRevision;
  if(changed.empty())return;
  if(changed.size()==1&&!knownChunks){refreshRemovedPropChunks(&changed.front());return;}
  if(changed.size()==1)++terrainInputRevision;
  const int selectedX=chunkX,selectedZ=chunkZ,previous=activeProfile;
  std::vector<std::pair<int,int>> affected;
  if(knownChunks)affected.assign(knownChunks->begin(),knownChunks->end());
  else for(const auto& [cx,cz]:loadedChunks){
    const int firstX=cx*side-24,firstZ=cz*side-24;
    if(std::none_of(changed.begin(),changed.end(),[&](const Prop& prop){
      return prop.x+prop.radius+maxIndexedRadius>=firstX&&
        prop.x-prop.radius-maxIndexedRadius<firstX+side&&
        prop.z+prop.radius+maxIndexedRadius>=firstZ&&
        prop.z-prop.radius-maxIndexedRadius<firstZ+side;
    }))continue;
    affected.emplace_back(cx,cz);
  }
  std::sort(affected.begin(),affected.end());
  if(installPreparedPropChange(affected))return;
  // The live suppression set is already committed. Generate each changed chunk once;
  // only its raster and sector graph vary with the unit profile.
  for(const auto& [cx,cz]:affected){
    populateChunk(cx,cz,false);
    for(int profile=0;profile<navigationProfiles;profile++){
      selectProfile(profile);
      if(!navReady)continue;
      for(const Prop& prop:changed)patchActiveRaster(prop);
    }
  }
  for(int profile=0;profile<navigationProfiles;profile++){
    selectProfile(profile);
    if(!navReady)continue;
    std::unordered_set<uint64_t> sectors;
    for(const Prop& prop:changed){
      const double reach=prop.radius+radiusNow+2;
      forEachRectSector(int(std::floor(prop.x-reach)),int(std::floor(prop.z-reach)),
        int(std::ceil(prop.x+reach)),int(std::ceil(prop.z+reach)),
        [&](int sx,int sz){sectors.insert(chunkKey(sx,sz));});
    }
    std::vector<uint64_t> ordered(sectors.begin(),sectors.end());
    std::sort(ordered.begin(),ordered.end());
    for(uint64_t key:ordered)refreshSector(int(int32_t(key>>32)),int(int32_t(key)));
  }
  selectProfile(previous);
  if(!loadedChunks.empty()&&(chunkX!=selectedX||chunkZ!=selectedZ))
    selectResidentChunk(selectedX,selectedZ);
}
void flushBarrierBatch(){
  const float maxRadius=maxBuiltRadius();
  const int r=int(std::ceil(maxRadius))+1,previous=activeProfile;
  for(int profile=0;profile<navigationProfiles;profile++){
    selectProfile(profile);
    if(!navReady)continue;
    std::unordered_set<uint64_t> sectors;
    for(const Barrier& barrier:deferredBarrierRefresh){
      const float extentX=barrierExtentX(barrier),extentZ=barrierExtentZ(barrier);
      forEachRectSector(int(std::floor(barrier.x-extentX))-r,
        int(std::floor(barrier.z-extentZ))-r,
        int(std::ceil(barrier.x+extentX))+r,
        int(std::ceil(barrier.z+extentZ))+r,
        [&](int sx,int sz){sectors.insert(chunkKey(sx,sz));});
    }
    // Stable order keeps the graph update deterministic across runtimes.
    std::vector<uint64_t> ordered(sectors.begin(),sectors.end());
    std::sort(ordered.begin(),ordered.end());
    for(uint64_t key:ordered)refreshSector(int(int32_t(key>>32)),int(int32_t(key)));
  }
  selectProfile(previous);
  deferredBarrierRefresh.clear();
}
SpatialStaticMutation barrierMutation(const Barrier& barrier,int affectedMask=3){
  SpatialStaticMutation shape;
  shape.x=barrier.x;shape.z=barrier.z;shape.halfX=barrier.halfX;shape.halfZ=barrier.halfZ;
  shape.c=barrier.c;shape.s=barrier.s;shape.passMask=barrier.passMask;
  shape.affectedMask=barrier.fixedGate[2]&&barrier.fixedGate[2]==barrier.id?affectedMask&~1:affectedMask;
  const double ex=std::abs(shape.c)*shape.halfX+std::abs(shape.s)*shape.halfZ,
    ez=std::abs(shape.s)*shape.halfX+std::abs(shape.c)*shape.halfZ;
  shape.minX=shape.x-ex;shape.maxX=shape.x+ex;shape.minZ=shape.z-ez;shape.maxZ=shape.z+ez;
  return shape;
}
SpatialStaticMutation polygonMutation(const PolygonObstacle& polygon){
  SpatialStaticMutation shape;
  shape.xy=polygon.xy.data();shape.count=int(polygon.xy.size()/2);shape.passMask=polygon.passMask;
  // Static polygons, such as shields, have no moving gate leaf to certify.
  shape.affectedMask=3&~polygon.passMask;
  shape.minX=polygon.minX;shape.maxX=polygon.maxX;shape.minZ=polygon.minZ;shape.maxZ=polygon.maxZ;
  return shape;
}
bool fixedPassageRow(int row,int fixedGateCount){return row<3*fixedGateCount&&row%3==2;}
bool barrierBatchPreflight(int count,int fixedGateCount=0){
  if(!spatialIntentStaticProtectionActive())return true;
  std::vector<SpatialStaticMutation> shapes;shapes.reserve(size_t(count));
  for(int i=0;i<count;i++){
    const size_t at=size_t(i)*6;const float yaw=barrierBatch[at+4];
    const Barrier barrier={0,barrierBatch[at],barrierBatch[at+1],barrierBatch[at+2],barrierBatch[at+3],yaw,
      float(std::cos(yaw)),float(std::sin(yaw)),uint8_t(barrierBatch[at+5])};
    shapes.push_back(barrierMutation(barrier,fixedPassageRow(i,fixedGateCount)?2:3));
  }
  return spatialIntentStaticPreflight(shapes.data(),count);
}
int addBarrier(float x,float z,float halfX,float halfZ,int passMask,float yaw=0,const std::array<int,3>& fixedGate={}){
  if(!std::isfinite(x)||!std::isfinite(z)||!std::isfinite(halfX)||!std::isfinite(halfZ)||
     !std::isfinite(yaw)||halfX<=0||halfZ<=0||halfX>100||halfZ>100||passMask<0||passMask>3||
     nextBarrierId==std::numeric_limits<int>::max())return 0;
  const Barrier barrier={nextBarrierId,x,z,halfX,halfZ,yaw,float(std::cos(yaw)),float(std::sin(yaw)),uint8_t(passMask),fixedGate};
  const auto shape=barrierMutation(barrier);const auto ticket=spatialIntentStaticBefore(&shape,1);
  if(!ticket.allowed)return 0;
  nextBarrierId++;
  barrierIndex().byId.emplace(barrier.id,barrier);
  indexBarrier(barrier,true);
  refreshBarrier(barrier);
  spatialIntentStaticCommitted(ticket);
  return barrier.id;
}
// Far-field presentation queries use the same deterministic C++ recipe without
// making an offscreen chunk resident or disturbing the selected actor graph.
// Height/fluid sampling reads the selected pond and settlement neighborhood.
struct ScopedTerrainSample {
  int previousX,previousZ;
  std::vector<double> previousLattice;
  std::vector<Pond> previousPonds;
  std::vector<size_t> previousSettlements;
  ScopedTerrainSample(double x,double z):previousX(chunkX),previousZ(chunkZ){
    previousLattice.swap(lattice);
    previousPonds.swap(ponds);
    previousSettlements.swap(nearbySettlements);
    chunkX=int(std::floor((x+24)/side));
    chunkZ=int(std::floor((z+24)/side));
    selectNearbySettlements(chunkX,chunkZ);
    preparePonds(chunkX,chunkZ);
  }
  ~ScopedTerrainSample(){
    chunkX=previousX;chunkZ=previousZ;
    previousLattice.swap(lattice);
    previousPonds.swap(ponds);
    previousSettlements.swap(nearbySettlements);
  }
};
struct HorizonPoint {float x,y,z;};
struct HorizonColor {float r,g,b;};
struct HorizonSampler {
  std::optional<ScopedTerrainSample> context;
  int cx=std::numeric_limits<int>::min(),cz=std::numeric_limits<int>::min();
  void select(double x,double z){
    const int nextX=int(std::floor((x+24)/side)),nextZ=int(std::floor((z+24)/side));
    if(cx==nextX&&cz==nextZ)return;
    context.reset();context.emplace(x,z);cx=nextX;cz=nextZ;
  }
  HorizonPoint point(double x,double z,int ox,int oz){
    select(x,z);return {float(x-ox),float(surface(x,z)),float(z-oz)};
  }
  HorizonColor color(double x,double z){
    select(x,z);float result[3];groundColorAt(x,z,result);
    return {result[0],result[1],result[2]};
  }
  float riverEdge(double z,int direction){
    const double center=riverX(z);select(center,z);
    return float(riverWetEdge(z,direction));
  }
};
void horizonTri(std::vector<float>& out,const HorizonPoint& a,const HorizonPoint& b,
                const HorizonPoint& c,const HorizonColor& ca,const HorizonColor& cb,
                const HorizonColor& cc){
  const double ux=double(b.x)-a.x,uy=double(b.y)-a.y,uz=double(b.z)-a.z;
  const double vx=double(c.x)-a.x,vy=double(c.y)-a.y,vz=double(c.z)-a.z;
  double nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  const double length=std::hypot(nx,ny,nz);
  if(length>0){nx/=length;ny/=length;nz/=length;}else{nx=ny=nz=0;}
  for(const auto& vertex:std::array<std::pair<HorizonPoint,HorizonColor>,3>{{{a,ca},{b,cb},{c,cc}}}){
    const auto& p=vertex.first;const auto& color=vertex.second;
    out.insert(out.end(),{p.x,p.y,p.z,float(nx),float(ny),float(nz),color.r,color.g,color.b});
  }
}
void horizonDesertNormals(HorizonSampler& sampler,int ox,int oz){
  std::unordered_map<uint64_t,std::array<float,3>> normals;
  normals.reserve(25000);
  for(size_t i=0;i<horizonTerrain.size();i+=9){
    const float lx=horizonTerrain[i],lz=horizonTerrain[i+2];
    uint32_t xb,zb;std::memcpy(&xb,&lx,sizeof(xb));std::memcpy(&zb,&lz,sizeof(zb));
    const uint64_t key=(uint64_t(xb)<<32)|zb;
    auto found=normals.find(key);
    if(found==normals.end()){
      const double x=ox+double(lx),z=oz+double(lz);
      const double nx=sampler.point(x-.5,z,ox,oz).y-sampler.point(x+.5,z,ox,oz).y;
      const double nz=sampler.point(x,z-.5,ox,oz).y-sampler.point(x,z+.5,ox,oz).y;
      const double length=std::hypot(nx,1.0,nz);
      found=normals.emplace(key,std::array<float,3>{float(nx/length),float(1/length),float(nz/length)}).first;
    }
    horizonTerrain[i+3]=found->second[0];
    horizonTerrain[i+4]=found->second[1];
    horizonTerrain[i+5]=found->second[2];
  }
}
}

namespace {
#include "spatial-execution-clearance.h"
#include "spatial-prop-transaction.inc"
#include "spatial-terrain-transaction.inc"
}

bool spatialStaticMutationBlocks(const SpatialStaticMutation& shape,double x,double z,
    double nx,double nz,double radius,int kind,bool physical){
  const int bit=kind==0?1:2;
  if(!(shape.affectedMask&bit)||(physical&&(shape.passMask&bit))||
     (kind==1&&(shape.passMask&2)))return false;
  const float coordinate=float(std::max({1.0,std::abs(x),std::abs(z),std::abs(nx),std::abs(nz),
    std::abs(shape.minX),std::abs(shape.minZ),std::abs(shape.maxX),std::abs(shape.maxZ)})+radius+3);
  if(!std::isfinite(coordinate))return true;
  const double error=std::max(1e-7,double(std::nextafter(coordinate,std::numeric_limits<float>::infinity())-coordinate)),
    r=radius+2*error+1e-8;
  if(shape.circleRadius>=0)
    return executionPointDistance({shape.x,shape.z},{x,z},{nx,nz})<shape.circleRadius+r;
  if(!shape.count){
    const double dx=x-shape.x,dz=z-shape.z,ex=nx-shape.x,ez=nz-shape.z,
      a[2]={dx*shape.c-dz*shape.s,dx*shape.s+dz*shape.c},
      b[2]={ex*shape.c-ez*shape.s,ex*shape.s+ez*shape.c},half[2]={shape.halfX+r,shape.halfZ+r};
    return expandedBoxIntersects(a,b,half);
  }
  const ExecutionPoint a{x,z},b{nx,nz};
  if(executionInsideVertices(a,shape.xy,size_t(shape.count))||
     executionInsideVertices(b,shape.xy,size_t(shape.count)))return true;
  for(int i=0,j=shape.count-1;i<shape.count;j=i++)
    if(executionEdgeDistance(a,b,{shape.xy[i*2],shape.xy[i*2+1]},
        {shape.xy[j*2],shape.xy[j*2+1]})<r)return true;
  return false;
}
bool spatialExecutionResidencyPinRange(double x,double z,double radius,std::array<int64_t,4>& out){
  // Cover a neighboring chunk's far edge too, so pin-frontier notifications
  // cannot precede the rounded eviction predicate and strand a deferred retry.
  const float coordinate=float(std::max({1.0,std::abs(x),std::abs(z)})+radius+
    spatialResidencyDependencyPadding+2*side+3);
  if(!std::isfinite(coordinate))return false;
  const double error=std::max(1e-7,double(std::nextafter(coordinate,std::numeric_limits<float>::infinity())-coordinate)),
    r=radius+spatialResidencyDependencyPadding+2*error+1e-8,
    values[4]={std::floor((x-r+24)/side),std::floor((z-r+24)/side),
      std::floor((x+r+24)/side),std::floor((z+r+24)/side)};
  for(int i=0;i<4;i++){
    if(!std::isfinite(values[i])||values[i]<-9223372036854775808.0||values[i]>=9223372036854775808.0)return false;
    out[size_t(i)]=int64_t(values[i]);
  }
  return true;
}
double spatialNativePolygonDistance(const double* xy,int count,double x,double z,double nx,double nz){
  const ExecutionPoint a{x,z},b{nx,nz};
  if(executionInsideVertices(a,xy,size_t(count))||executionInsideVertices(b,xy,size_t(count)))return 0;
  double best=std::numeric_limits<double>::infinity();
  for(int i=0,j=count-1;i<count;j=i++)best=std::min(best,
    executionEdgeDistance(a,b,{xy[i*2],xy[i*2+1]},{xy[j*2],xy[j*2+1]}));
  return best;
}
void spatialGateSupportChanged(){++overlayRevision;}

bool spatialShieldFootprintMatches(const float* xy,int count,double x,double z,double radius){
  const int sides=64;
  if(!xy||count!=sides||!std::isfinite(x)||!std::isfinite(z)||!std::isfinite(radius)||radius<=0)return false;
  const double halfSector=std::acos(-1.)/sides;
  const double outer=radius/std::cos(halfSector);
  for(int i=0;i<sides;i++){
    const double angle=i*2*halfSector;
    if(xy[i*2]!=float(x+std::cos(angle)*outer)||
       xy[i*2+1]!=float(z+std::sin(angle)*outer))return false;
  }
  return true;
}
bool spatialShieldFootprintCurrent(int id,double x,double z,double radius){
  const auto& polygons=polygonIndex().byId;
  const auto at=polygons.find(id);
  return at!=polygons.end()&&at->second.passMask==1&&
    spatialShieldFootprintMatches(at->second.xy.data(),int(at->second.xy.size()/2),x,z,radius);
}
// Game selects a radial service point using the authored hull. Removing
// its clearance along that ray must land on the installed center polygon.
bool spatialCenterApproachPoint(uint64_t owner,double x,double z,double px,double pz,double clearance){
  const double distance=std::hypot(px-x,pz-z);
  if(!(distance>clearance))return false;
  const ExecutionPoint foot{px-(px-x)*clearance/distance,pz-(pz-z)*clearance/distance};
  for(const auto& [id,polygon]:polygonIndex().byId){
    if(polygon.workCenter!=owner)continue;
    const auto& xy=polygon.xy;
    for(size_t i=0;i<xy.size();i+=2){
      const size_t j=(i+2)%xy.size();
      const ExecutionPoint a{xy[i],xy[i+1]},b{xy[j],xy[j+1]};
      const double tolerance=2*std::numeric_limits<float>::epsilon()*std::max({1.,std::abs(a.x),std::abs(a.z),std::abs(b.x),std::abs(b.z)});
      if(executionPointDistance(foot,a,b)<=tolerance)return true;
    }
  }
  return false;
}
bool spatialShieldPolygonAbsent(int id){return id>0&&!polygonIndex().byId.count(id);}
bool spatialGatePlanningClear(double x,double z,double nx,double nz){
 return !workerNow||spatialIntentGatePlanningClear(x,z,nx,nz,radiusNow);
}
extern "C" int spatialWorkerFlightSegmentClear(double x,double z,double nx,double nz,double radius){
  if(!workerNow)return -2;
  // Savanna gate mechanisms have a distinct sweep. A flight cannot borrow
  // a Desert gate permit. Ordinary registered gates retain their Desert path.
  return executionSegmentClear(x,z,nx,nz,radius,worldBiome==1,false,true);
}
int spatialGateCandidateSegmentClear(double x,double z,double nx,double nz,double radius){
  const bool inlandWorker=workerNow&&(worldBiome==0||worldBiome==2||worldBiome==3);
  const bool wadingWorker=workerNow&&std::isfinite(workerTravelFloor());
  return executionSegmentClear(x,z,nx,nz,radius,true,false,inlandWorker,wadingWorker);
}
extern "C" bool spatialAnimalProfileMatches(double radius){
  return !workerNow&&navReady&&std::isfinite(radius)&&radius>0&&radius<=2&&float(radius)==radiusNow;
}
int spatialPalisadeAnimalSegmentClear(double x,double z,double nx,double nz,double radius){
  if(workerNow)return -2;
  return executionSegmentClear(x,z,nx,nz,radius,true,true);
}
#include "spatial-gate-world.inc"
#include "spatial-gate-route-ranges.inc"
static int gateTerrainRange(double minX,double minZ,double maxX,double maxZ,double* out){
  if(!std::isfinite(minX)||!std::isfinite(minZ)||!std::isfinite(maxX)||!std::isfinite(maxZ)||
     minX>maxX||minZ>maxZ||maxX-minX>64||maxZ-minZ>64||
     std::max({std::abs(minX),std::abs(minZ),std::abs(maxX),std::abs(maxZ)})>=1000000)return -2;
  out[0]=std::numeric_limits<double>::infinity();out[1]=-out[0];
  // The resident surface is affine on its triangles; enclosing lattice
  // vertices bound every height in this box, not a few sampled locations.
  for(int z=int(std::floor(minZ));z<=int(std::ceil(maxZ));z++)for(int x=int(std::floor(minX));x<=int(std::ceil(maxX));x++){
    double height;if(!executionLattice(x,z,height))return -1;out[0]=std::min(out[0],height);out[1]=std::max(out[1],height);
  }
  return 1;
}
int spatialGateMountSupport(double x,double z,double minX,double minZ,double maxX,double maxZ,double* out){
  // Invalid query bounds are distinct from terrain that cannot mount this gate.
  double range[2];const int status=gateTerrainRange(minX,minZ,maxX,maxZ,range);if(status!=1)return status;
  double height;if(!executionSurface(float(x),float(z),height))return -1;
  // Bounds describe clearance during travel. Only the frame rests on the ground.
  out[0]=double(float(height))+.025;out[1]=range[0];out[2]=range[1];return 1;
}
bool spatialGateFrameSupported(double x,double z,double base){
  double height;
  // Same allowance as building foundations, measured from the centre datum.
  return executionSurface(float(x),float(z),height)&&std::abs(height-base)<=.12;
}

// Main-thread-only staging buffer; workers never access eviction requests.
static std::vector<int32_t> chunkRemovalInput;
static std::vector<float> surfaceGridOutput;
static std::vector<double> surfaceGridCorners;
static std::vector<uint8_t> surfaceGridValid;
static std::vector<Prop> farVisualProps;
static uint64_t farVisualRevision=0;
void spatialRecordMotionResourceBoundary(double session,double ticket,double time,int kind){
  if(!worldResourcePublication)worldResourcePublication=new WorldResourcePublication();
  auto& publication=*worldResourcePublication;publication.changes.clear();publication.prepared.reset();
  publication.header={1,session,ticket,time,double(kind),0,double(terrainInputRevision),double(overlayRevision),double(residencyRevision)};
  publication.stopBinding.fill(0);publication.barrierBinding.fill(0);publication.stopSource.fill(0);publication.valid=true;
}
extern "C" {
EMSCRIPTEN_KEEPALIVE int spatial_execution_segment_clear(double x,double z,double nx,double nz,double radius){
  return executionSegmentClear(x,z,nx,nz,radius);
}
EMSCRIPTEN_KEEPALIVE int spatial_worker_wading_segment_clear(double x,double z,double nx,double nz,double radius){
  return executionSegmentClear(x,z,nx,nz,radius,false,false,false,true);
}
EMSCRIPTEN_KEEPALIVE int spatial_animal_attack_segment_clear(double x,double z,double nx,double nz,double radius){
  return executionSegmentClear(x,z,nx,nz,radius,false,true);
}
int spatial_execution_profile_kind(){return workerNow?0:1;}
// Fixed-world execution lease. Authoritative mutation counters, not per-route
// collision checks or another geometry cache.
uint64_t spatial_execution_revision(int kind){
  return kind==0?terrainInputRevision:kind==1?residencyRevision:overlayRevision;
}
EMSCRIPTEN_KEEPALIVE double spatial_execution_clearance_checks(){return double(executionClearanceChecks);}
EMSCRIPTEN_KEEPALIVE double spatial_execution_slope_samples(){return double(executionSlopeSamples);}
int spatial_generate_biome(uint32_t seed,int biome,int cx,int cz){
  if(biome<0||biome>8)return -1;
  if(spatialIntentTerrainProtected())return -1; // A new world requires authority retirement first.
  ++terrainInputRevision;++residencyRevision;
  worldSeed=seed;canyonOpenRight=biome==6;mangroveChannels=biome==7;mangroveNetwork=biome==8;worldBiome=(mangroveChannels||mangroveNetwork)?4:canyonOpenRight?5:biome;barrierIndex().byId.clear();barrierIndex().buckets.clear();
  polygonIndex().byId.clear();polygonIndex().buckets.clear();polygonInput.clear();polygonState.clear();nextPolygonId=1;
  removedProps().clear();removedPropState.clear();removedPropGeometry().clear();
  batchingBarriers=false;deferredBarrierRefresh.clear();barrierBatch.clear();barrierBatchIds.clear();barrierRemovalIds.clear();
  barrierState.clear();settlementState.clear();
  settlements.clear();nearbySettlements.clear();changedSettlementChunks.clear();
  for(int profile=0;profile<navigationProfiles;profile++){
    NavProfile& state=navProfile(profile);
    state.draft={};state.rasters.clear();state.ready=false;
    state.radius=0;state.worker=profile==1;
    lazy_select_context(profile);lazy_init(sector);
  }
  activeProfile=0;radiusNow=.3f;workerNow=false;navReady=false;
  chunkRasters=&navProfile(0).rasters;lazy_select_context(0);
  loadedChunks.clear();nextBarrierId=1;
  worldResourcePreview.reset();
  if(worldResourcePublication){worldResourcePublication->valid=false;worldResourcePublication->changes.clear();worldResourcePublication->prepared.reset();}
  residentSpatial().clear();
  residentSolidProps().clear();
  residentVisibleProps().clear();
  populateChunk(cx,cz);loadedChunks.emplace_back(cx,cz);
  return int(props.size());
}
int spatial_generate(uint32_t seed,int cx,int cz){return spatial_generate_biome(seed,0,cx,cz);}
int spatial_add_chunk(int cx,int cz){
  if(!chunkRasters)return -1;
  if(chunkRasters->count(chunkKey(cx,cz)))return 0;
  for(const auto& [x,z]:loadedChunks)if(x==cx&&z==cz)return 0;
  const auto region=residencyRegion(cx,cz);const auto ticket=spatialIntentResidencyBefore(&region,1,false);
  if(!ticket.allowed)return -1;
  if(ticket.preview){
    if(worldResourcePreviewCapture){ScopedVisualQueryChunk scratch;prepareSelectedChunk(cx,cz,true);worldResourcePreviewCapture->addition=prepareSelectedChunkNavigation();captureWorldResourcePreview(takePreparedChunkData());}
    return 1;
  }
  SPATIAL_TICK(totalStarted);
  auto* prepared=worldResourcePreviewApplying&&worldResourcePreviewApplying->addition?worldResourcePreviewApplying:nullptr;
  if(prepared){selectPreparedChunkData(prepared->chunks.at({cx,cz}));publishSelectedChunk();}else populateChunk(cx,cz);
  loadedChunks.emplace_back(cx,cz);++residencyRevision;
  const int previous=activeProfile;
  for(int profile=0;profile<navigationProfiles;profile++){
    selectProfile(profile);
    if(!navReady)continue;
    if(prepared){installPreparedRaster(std::move(*prepared->addition->rasters[profile]));installPreparedSectors(prepared->addition->sectors[profile]);}
    else{
      // Both radii rasterize the same freshly generated terrain and props.
      SPATIAL_TICK(rasterStarted);buildActiveRaster();SPATIAL_TOCK(1,rasterStarted);
      SPATIAL_TICK(commitStarted);commitActiveSectors();SPATIAL_TOCK(2,commitStarted);
      SPATIAL_TICK(borderStarted);refreshNeighborBorders(cx,cz);SPATIAL_TOCK(3,borderStarted);
    }
  }
  selectProfile(previous);
  spatialIntentResidencyCommitted(ticket,1);
  SPATIAL_TOCK(4,totalStarted);
  return int(props.size())+1;
}
int spatial_select_chunk(int cx,int cz){
  if(std::find(loadedChunks.begin(),loadedChunks.end(),std::pair<int,int>{cx,cz})==loadedChunks.end())return 0;
  populateChunk(cx,cz);
  return int(props.size())+1;
}
int removeChunkNative(int cx,int cz,bool releaseOnly){
  const auto it=std::find(loadedChunks.begin(),loadedChunks.end(),std::pair<int,int>{cx,cz});
  if(it==loadedChunks.end())return 0;
  const auto region=residencyRegion(cx,cz);const auto ticket=spatialIntentResidencyBefore(&region,1,true,releaseOnly);
  if(!ticket.allowed)return -2;
  if(ticket.preview)return 1;
  loadedChunks.erase(it);++residencyRevision;
  residentSpatial().erase(chunkKey(cx,cz));
  residentSolidProps().erase(chunkKey(cx,cz));
  residentVisibleProps().erase(chunkKey(cx,cz));
  const int previous=activeProfile;
  for(int profile=0;profile<navigationProfiles;profile++){
    selectProfile(profile);
    if(!navReady)continue;
    chunkRasters->erase(chunkKey(cx,cz));
    const int firstX=(cx*side-24)/sector,firstZ=(cz*side-24)/sector;
    for(int sz=0;sz<4;sz++)for(int sx=0;sx<4;sx++)lazy_remove_sector(firstX+sx,firstZ+sz);
    refreshNeighborBorders(cx,cz);
  }
  selectProfile(previous);
  if(chunkX==cx&&chunkZ==cz){
    if(!loadedChunks.empty())populateChunk(loadedChunks.back().first,loadedChunks.back().second);
    else {selectedVisualPending=false;props.clear();solidProps.clear();ponds.clear();heights.clear();colors.clear();water.clear();groundMask.clear();waterLevels.clear();waterTriangles.clear();}
  }
  spatialIntentResidencyCommitted(ticket,1);return 1;
}
int spatial_remove_chunk(int cx,int cz){return removeChunkNative(cx,cz,false);}
EMSCRIPTEN_KEEPALIVE int spatial_release_chunk(int cx,int cz){return removeChunkNative(cx,cz,true);}
int32_t* spatial_remove_chunks_ptr(int count){
  if(count<0||count>4096)return nullptr;
  chunkRemovalInput.resize(size_t(count)*2);
  return chunkRemovalInput.data();
}
int removeChunksNative(int count,bool releaseOnly){
  if(count<0||count>4096||size_t(count)*2!=chunkRemovalInput.size())return -1;
  std::vector<std::pair<int,int>> removed;
  std::unordered_set<uint64_t> seen;
  for(int i=0;i<count;i++){
    const int cx=chunkRemovalInput[i*2],cz=chunkRemovalInput[i*2+1];
    const auto it=std::find(loadedChunks.begin(),loadedChunks.end(),std::pair<int,int>{cx,cz});
    if(it==loadedChunks.end()||!seen.insert(chunkKey(cx,cz)).second)continue;
    removed.emplace_back(cx,cz);
  }
  if(removed.empty())return 0;
  std::vector<SpatialResidencyRegion> regions;regions.reserve(removed.size());
  for(const auto& [cx,cz]:removed)regions.push_back(residencyRegion(cx,cz));
  const auto ticket=spatialIntentResidencyBefore(regions.data(),int(regions.size()),true,releaseOnly);
  if(!ticket.allowed)return -2;
  if(ticket.preview){
    if(worldResourcePreviewCapture)for(const auto& point:removed)worldResourcePreviewCapture->removed.insert(point);
    return int(removed.size());
  }
  for(const auto& [cx,cz]:removed){
    loadedChunks.erase(std::find(loadedChunks.begin(),loadedChunks.end(),std::pair<int,int>{cx,cz}));
    residentSpatial().erase(chunkKey(cx,cz));
    residentSolidProps().erase(chunkKey(cx,cz));
    residentVisibleProps().erase(chunkKey(cx,cz));
  }
  residencyRevision+=removed.size();
  const int previous=activeProfile;
  for(int profile=0;profile<navigationProfiles;profile++){
    selectProfile(profile);if(!navReady)continue;
    // Remove the complete batch before refreshing surviving boundary sectors.
    // Intermediate borders of chunks about to disappear have no observer.
    for(const auto& [cx,cz]:removed){
      chunkRasters->erase(chunkKey(cx,cz));
      const int firstX=(cx*side-24)/sector,firstZ=(cz*side-24)/sector;
      for(int z=0;z<4;z++)for(int x=0;x<4;x++)lazy_remove_sector(firstX+x,firstZ+z);
    }
    std::unordered_map<uint64_t,uint8_t> refreshed;
    std::vector<uint64_t> refreshOrder;
    constexpr int dx[4]={1,-1,0,0},dz[4]={0,0,1,-1};
    for(const auto& [cx,cz]:removed)for(int d=0;d<4;d++){
      const int nx=cx+dx[d],nz=cz+dz[d];
      if(!chunkRasters->count(chunkKey(nx,nz)))continue;
      const int x0=(nx*side-24)/sector,z0=(nz*side-24)/sector;
      for(int i=0;i<4;i++){
        const int x=x0+(d==0?0:d==1?3:i),z=z0+(d==2?0:d==3?3:i);
        const auto key=chunkKey(x,z);
        auto [it,inserted]=refreshed.try_emplace(key,0);
        if(inserted)refreshOrder.push_back(key);
        it->second|=1<<(d^1);
      }
    }
    for(const auto key:refreshOrder)refreshSectorResidencyEdges(int(int32_t(key>>32)),int(int32_t(key)),refreshed.at(key));
  }
  selectProfile(previous);
  if(std::find(removed.begin(),removed.end(),std::pair<int,int>{chunkX,chunkZ})!=removed.end()){
    if(!loadedChunks.empty())selectResidentChunk(loadedChunks.back().first,loadedChunks.back().second);
    else {selectedVisualPending=false;props.clear();solidProps.clear();ponds.clear();heights.clear();colors.clear();water.clear();groundMask.clear();waterLevels.clear();waterTriangles.clear();}
  }
  spatialIntentResidencyCommitted(ticket,int(removed.size()));return int(removed.size());
}
int spatial_remove_chunks(int count){return removeChunksNative(count,false);}
EMSCRIPTEN_KEEPALIVE int spatial_release_chunks(int count){return removeChunksNative(count,true);}
EMSCRIPTEN_KEEPALIVE int spatial_has_chunk(int cx,int cz){return residentSpatial().count(chunkKey(cx,cz))?1:0;}
int spatial_chunk_count(){return int(loadedChunks.size());}
int spatial_resident_prop_count(){
  int count=0;
  for(const auto& [key,records]:residentSolidProps())count+=int(records.size());
  return count;
}
int spatial_resident_visible_prop_count(){
  int count=0;
  for(const auto& [key,records]:residentVisibleProps())count+=int(records.size());
  return count;
}
int spatial_changed_chunk_count(){return int(changedSettlementChunks.size()/2);}
int32_t* spatial_changed_chunks_ptr(){return changedSettlementChunks.data();}
// Main-thread authority stages a bounded batch; workers only consume snapshots.
static float settlementBatchInput[256*5];
float* spatial_settlement_batch_ptr(){return settlementBatchInput;}
int spatial_apply_settlement_batch(int count,int replace){
  if(count<0||count>256||(replace!=0&&replace!=1))return -1;
  std::vector<Settlement> incoming;incoming.reserve(count);
  for(int i=0;i<count;i++){
    const float* p=settlementBatchInput+i*5;
    if(!std::isfinite(p[0])||!std::isfinite(p[1])||!std::isfinite(p[2])||!std::isfinite(p[3])||
       p[2]<=0||p[3]<=0||p[2]>100||p[3]>100||!std::isfinite(p[4])||p[4]<.25||p[4]>6)return -1;
    incoming.push_back(makeSettlement(p[0],p[1],p[2],p[3]));
    incoming.back().waterFalloff=p[4];
  }
  if(!replace&&incoming.empty())return 0;
  std::vector<Settlement> changed=replace?settlements:std::vector<Settlement>{};
  changed.insert(changed.end(),incoming.begin(),incoming.end());
  if(spatialIntentTerrainProtected()){
    auto proposed=replace?incoming:settlements;
    if(!replace)proposed.insert(proposed.end(),incoming.begin(),incoming.end());
    return applyProtectedTerrain(proposed,changed)?count:-1;
  }
  if(replace)settlements=std::move(incoming);
  else settlements.insert(settlements.end(),incoming.begin(),incoming.end());
  if(!changed.empty())refreshSettlementChunks(changed);
  return count;
}
float spatial_set_settlement(float x,float z,float hx,float hz){
  if(!std::isfinite(x)||!std::isfinite(z)||!std::isfinite(hx)||!std::isfinite(hz)||
     hx<=0||hz<=0||hx>100||hz>100)return -1;
  std::vector<Settlement> changed=settlements;
  const Settlement site=makeSettlement(x,z,hx,hz);
  if(spatialIntentTerrainProtected()){
    auto proposed=std::vector<Settlement>{site};changed.push_back(site);
    return applyProtectedTerrain(proposed,changed)?float(site.y):std::numeric_limits<float>::quiet_NaN();
  }
  settlements.assign(1,site);changed.push_back(site);
  refreshSettlementChunks(changed);
  return float(site.y);
}
float spatial_add_settlement(float x,float z,float hx,float hz){
  if(!std::isfinite(x)||!std::isfinite(z)||!std::isfinite(hx)||!std::isfinite(hz)||
     hx<=0||hz<=0||hx>100||hz>100)return -1;
  const Settlement site=makeSettlement(x,z,hx,hz);
  if(spatialIntentTerrainProtected()){
    auto proposed=settlements;proposed.push_back(site);
    return applyProtectedTerrain(proposed,{site})?float(site.y):std::numeric_limits<float>::quiet_NaN();
  }
  settlements.push_back(site);
  refreshSettlementChunks({site});
  return float(site.y);
}
int spatial_remove_prop(int group,int gx,int gz){
  if(group<0||group>5||removedProps().count({group,gx,gz}))return 0;
  const Prop* found=nullptr;
  for(const auto& [key,visible]:residentVisibleProps()){
    const auto it=std::find_if(visible.begin(),visible.end(),[&](const Prop& prop){
      return prop.group==group&&prop.gx==gx&&prop.gz==gz;
    });
    if(it!=visible.end()){found=&*it;break;}
  }
  if(!found)return 0;
  const Prop changed=*found;
  const auto ticket=spatialIntentPropsBefore(nullptr,0);
  if(!ticket.allowed)return 0;
  if(ticket.preview){
    if(worldResourcePreviewCapture){auto proposed=removedProps();proposed.insert({group,gx,gz});ScopedPropRecipeView scratch(proposed);
      for(const auto& [cx,cz]:loadedChunks){const int firstX=cx*side-24,firstZ=cz*side-24;
        if(changed.x+changed.radius+maxIndexedRadius<firstX||changed.x-changed.radius-maxIndexedRadius>=firstX+side||
           changed.z+changed.radius+maxIndexedRadius<firstZ||changed.z-changed.radius-maxIndexedRadius>=firstZ+side)continue;
        prepareSelectedChunk(cx,cz,true);captureWorldResourcePreview(takePreparedChunkData());}
      preparePropNavigation({changed},true);}
    return 1;
  }
  removedPropGeometry().insert_or_assign({group,gx,gz},changed);
  removedProps().insert({group,gx,gz});
  refreshRemovedPropChunks(&changed);
  spatialIntentPropsCommitted(ticket,1);
  return 1;
}
int spatial_removed_prop_count(){return int(removedProps().size());}
int32_t* spatial_removed_prop_state_ptr(){
  std::vector<PropKey> ordered(removedProps().begin(),removedProps().end());
  std::sort(ordered.begin(),ordered.end(),[](const PropKey& a,const PropKey& b){
    if(a.group!=b.group)return a.group<b.group;
    if(a.gx!=b.gx)return a.gx<b.gx;
    return a.gz<b.gz;
  });
  removedPropState.clear();removedPropState.reserve(ordered.size()*3);
  for(const PropKey& key:ordered){
    removedPropState.push_back(key.group);
    removedPropState.push_back(key.gx);
    removedPropState.push_back(key.gz);
  }
  return removedPropState.data();
}
int32_t* spatial_removed_prop_restore_ptr(int count){
  if(count<0||count>100000)return nullptr;
  removedPropState.resize(size_t(count)*3);
  return removedPropState.data();
}
int spatial_restore_removed_props(int count){
  if(count<0||count>100000||removedPropState.size()<size_t(count)*3)return 0;
  std::unordered_set<PropKey,PropKeyHash> replacement;
  for(int i=0;i<count;i++){
    const PropKey key={removedPropState[i*3],removedPropState[i*3+1],removedPropState[i*3+2]};
    if(key.group<0||key.group>5||!replacement.insert(key).second)return 0;
  }
  if(replacement==removedProps())return 1;
  if(spatialIntentPropsProtected())return restoreProtectedProps(replacement);
  std::vector<Prop> changed;
  std::vector<PropKey> restored;
  bool local=true;
  const auto visible=[](const PropKey& key)->const Prop*{
    for(const auto& [chunk,props]:residentVisibleProps()){
      const auto found=std::find_if(props.begin(),props.end(),[&](const Prop& prop){
        return prop.group==key.group&&prop.gx==key.gx&&prop.gz==key.gz;
      });
      if(found!=props.end())return &*found;
    }
    return nullptr;
  };
  for(const PropKey& key:replacement)if(!removedProps().count(key)){
    if(const Prop* prop=visible(key)){
      changed.push_back(*prop);
      removedPropGeometry().insert_or_assign(key,*prop);
    }else local=false;
  }
  for(const PropKey& key:removedProps())if(!replacement.count(key)){
    const auto found=removedPropGeometry().find(key);
    if(found!=removedPropGeometry().end())changed.push_back(found->second);
    else local=false;
    restored.push_back(key);
  }
  removedProps().swap(replacement);
  if(local&&changed.size()<=64){
    std::sort(changed.begin(),changed.end(),[](const Prop& a,const Prop& b){
      if(a.group!=b.group)return a.group<b.group;
      if(a.gx!=b.gx)return a.gx<b.gx;
      return a.gz<b.gz;
    });
    refreshRemovedPropChunksBatch(changed);
  }else refreshRemovedPropChunks(nullptr);
  for(const PropKey& key:restored)removedPropGeometry().erase(key);
  return 1;
}
int spatial_sector_slots(){return lazy_sector_slots();}
float spatial_surface(float x,float z){
  if(!std::isfinite(x)||!std::isfinite(z)||!residentSample(x,z))
    return std::numeric_limits<float>::quiet_NaN();
  return float(surface(x,z));
}
float spatial_surface_anywhere(float x,float z){
  if(!chunkRasters||!std::isfinite(x)||!std::isfinite(z))
    return std::numeric_limits<float>::quiet_NaN();
  if(residentSample(x,z))return float(surface(x,z));
  const ScopedTerrainSample context(x,z);
  return float(surface(x,z));
}
// Read-only Canyon presentation query. Cache repeated integer interpolation
// corners within one call, never across world edits. All scratch is main-owned.
float* spatial_surface_grid(double minX,double minZ,double width,double height,int nx,int nz){
  if(worldBiome!=5||!chunkRasters||nx<2||nz<2||nx>513||nz>513||
     !std::isfinite(minX)||!std::isfinite(minZ)||!std::isfinite(width)||!std::isfinite(height)||
     width<=0||height<=0||width>4096||height>4096||std::abs(minX)>1e7||std::abs(minZ)>1e7)return nullptr;
  const int x0=int(std::floor(float(minX))),z0=int(std::floor(float(minZ)));
  const int columns=int(std::floor(float(minX+width)))-x0+2,rows=int(std::floor(float(minZ+height)))-z0+2;
  const size_t cells=size_t(columns)*rows;
  if(cells>524288)return nullptr;
  surfaceGridOutput.resize(size_t(nx)*nz);surfaceGridCorners.resize(cells);surfaceGridValid.assign(cells,0);
  HorizonSampler sampler;
  auto corner=[&](int x,int z){
    const size_t index=size_t(z-z0)*columns+(x-x0);
    if(!surfaceGridValid[index]){surfaceGridCorners[index]=latticeHeight(x,z);surfaceGridValid[index]=1;}
    return surfaceGridCorners[index];
  };
  for(int j=0;j<nz;j++)for(int i=0;i<nx;i++){
    // Match the scalar JS -> float WASM API's rounding for each query point.
    const float x=float(minX+double(i)/double(nx-1)*width),z=float(minZ+double(j)/double(nz-1)*height);
    double result;
    if(residentSample(x,z))result=surface(x,z);
    else{
      sampler.select(x,z);
      const int ix=int(std::floor(x)),iz=int(std::floor(z));const double fx=double(x)-ix,fz=double(z)-iz;
      if(fx+fz<=1){const double a=corner(ix,iz);result=a+(corner(ix+1,iz)-a)*fx+(corner(ix,iz+1)-a)*fz;}
      else {const double c=corner(ix+1,iz+1);result=c+(corner(ix,iz+1)-c)*(1-fx)+(corner(ix+1,iz)-c)*(1-fz);}
    }
    surfaceGridOutput[size_t(j)*nx+i]=float(result);
  }
  return surfaceGridOutput.data();
}
float spatial_fluid_level(float x,float z){
  if(!std::isfinite(x)||!std::isfinite(z))
    return std::numeric_limits<float>::quiet_NaN();
  const ChunkSpatialSample* sample=residentSample(x,z);
  return sample?float(fluidLevelFor(x,z,sample->ponds)):
    std::numeric_limits<float>::quiet_NaN();
}
float spatial_fluid_level_anywhere(float x,float z){
  if(!chunkRasters||!std::isfinite(x)||!std::isfinite(z))
    return std::numeric_limits<float>::quiet_NaN();
  if(const ChunkSpatialSample* sample=residentSample(x,z))
    return float(fluidLevelFor(x,z,sample->ponds));
  const ScopedTerrainSample context(x,z);
  return float(fluidLevel(x,z));
}
float spatial_water_shore_anywhere(float x,float z){
  if(!chunkRasters||!std::isfinite(x)||!std::isfinite(z))
    return std::numeric_limits<float>::quiet_NaN();
  if(const ChunkSpatialSample* sample=residentSample(x,z))
    return float(waterShore(x,z,sample->ponds));
  const ScopedTerrainSample context(x,z);
  return float(waterShore(x,z,ponds));
}
float spatial_river_center(float z){
  if(!chunkRasters||!std::isfinite(z)||worldBiome==1||worldBiome==4)
    return std::numeric_limits<float>::quiet_NaN();
  return float(riverX(z));
}
float spatial_river_edge(float z,int direction){
  if(!chunkRasters||!std::isfinite(z)||(direction!=-1&&direction!=1)||
     worldBiome==1||worldBiome==4)
    return std::numeric_limits<float>::quiet_NaN();
  const double center=riverX(z);
  const ScopedTerrainSample context(center,z);
  return float(riverWetEdge(z,direction));
}
float spatial_river_level(){
  return chunkRasters&&worldBiome!=1&&worldBiome!=4?float(mainRiverLevel()):
    std::numeric_limits<float>::quiet_NaN();
}
float spatial_fluid_surface_level(){
  if(!chunkRasters)return std::numeric_limits<float>::quiet_NaN();
  return worldBiome==1?0:worldBiome==4?3.34f:float(mainRiverLevel());
}
float spatial_wetland_mask_anywhere(float x,float z){
  if(!chunkRasters||worldBiome!=4||!std::isfinite(x)||!std::isfinite(z))
    return std::numeric_limits<float>::quiet_NaN();
  const ScopedTerrainSample context(x,z);
  return float(wetlandMask(x,z));
}
float spatial_wetland_mask_resident(float x,float z){
  if(!chunkRasters||worldBiome!=4||!std::isfinite(x)||!std::isfinite(z)||
      !residentSample(x,z))return std::numeric_limits<float>::quiet_NaN();
  return float(wetlandMask(x,z));
}
float spatial_wetland_mask_lipschitz(){
  if(worldBiome!=4)return std::numeric_limits<float>::quiet_NaN();
  // noise() has slope <= 1.5 per coordinate. The steepest channel in
  // legacy wetlandMask() is < 0.72 per metre. The estuary warp has
  // Jacobian norm <= 1+2*1.5*(86*.015+18*.042) < 7.14;
  // the two nearest-distance gap has slope <= 2 in warped space.
  // Smoothstep over 7 m plus width noise stays below 3.1; use 8
  // conservatively. A settlement smoothstep adds <= 1.5 / waterFalloff.
  double bound=mangroveNetwork?8.0:1.0;
  for(const auto& site:settlements)bound+=1.5/site.waterFalloff;
  return float(bound);
}
// Certify an entire one-metre cut face from the same continuous terrain used
// by movement. The river bound uses the analytic maximum derivative of
// riverX() (0.48 m/m) and canyonWaterHalf() (0.0243 m/m). The height test is
// exact for the piecewise-linear terrain mesh: each triangle is a convex
// combination of its lattice vertices. A wet midpoint alone is not proof.
int spatial_canyon_river_face(int x,int z,int nx,int nz){
  if(worldBiome!=5||std::abs(x-nx)+std::abs(z-nz)!=1)return 0;
  const double mx=(x+nx)*.5,mz=(z+nz)*.5;
  const double ax=x!=nx?mx:mx-.5,az=x!=nx?mz-.5:mz;
  const double bx=x!=nx?mx:mx+.5,bz=x!=nx?mz+.5:mz;
  if(!residentSample(ax,az)||!residentSample(bx,bz)||
     !residentSample(mx,mz))return -1;
  const double lateral=std::abs(mx-riverX(mz));
  if(lateral+.5*1.01>=mainRiverReach(mz)-.5*.0243-.02)return 0;
  const int minX=int(std::floor(std::min(ax,bx)));
  const int maxX=int(std::ceil(std::max(ax,bx)));
  const int minZ=int(std::floor(std::min(az,bz)));
  const int maxZ=int(std::ceil(std::max(az,bz)));
  for(int zz=minZ;zz<=maxZ;zz++)for(int xx=minX;xx<=maxX;xx++){
    if(!residentSample(xx,zz)||latticeHeight(xx,zz)>=3.274)return 0;
  }
  return 1;
}
// A cliff is certified only where the *whole* face fails the real terrain
// slope predicate. Bound surface variation from the actual resident lattice
// triangles, then bisect uncertain intervals. This is a local proof, not a
// grid-centre or finite angular sample.
int spatial_canyon_cliff_face(int x,int z,int nx,int nz){
  if(worldBiome!=5||std::abs(x-nx)+std::abs(z-nz)!=1)return 0;
  const double mx=(x+nx)*.5,mz=(z+nz)*.5;
  const double ax=x!=nx?mx:mx-.5,az=x!=nx?mz-.5:mz;
  const double bx=x!=nx?mx:mx+.5,bz=x!=nx?mz+.5:mz;
  if(!residentSample(ax,az)||!residentSample(bx,bz))return -1;
  const int minX=int(std::floor(std::min(ax,bx)-.8))-1;
  const int maxX=int(std::ceil(std::max(ax,bx)+.8))+1;
  const int minZ=int(std::floor(std::min(az,bz)-.8))-1;
  const int maxZ=int(std::ceil(std::max(az,bz)+.8))+1;
  double gradient=0;
  for(int zz=minZ;zz<maxZ;zz++)for(int xx=minX;xx<maxX;xx++){
    if(!residentSample(xx,zz)||!residentSample(xx+1,zz+1))return -1;
    const double a=latticeHeight(xx,zz),b=latticeHeight(xx+1,zz);
    const double c=latticeHeight(xx,zz+1),d=latticeHeight(xx+1,zz+1);
    gradient=std::max({gradient,std::hypot(b-a,c-a),
      std::hypot(d-c,d-b)});
  }
  const auto blocked=[&](auto&& self,double px,double pz,double qx,
      double qz,int depth)->bool{
    const double cx=(px+qx)*.5,cz=(pz+qz)*.5;
    const double half=std::hypot(qx-px,qz-pz)*.5;
    const double sx=std::abs(surface(cx+.8,cz)-surface(cx-.8,cz));
    const double sz=std::abs(surface(cx,cz+.8)-surface(cx,cz-.8));
    if(std::max(sx,sz)>.8001+2*gradient*half)return true;
    if(depth>=12)return false;
    return self(self,px,pz,cx,cz,depth+1)&&
      self(self,cx,cz,qx,qz,depth+1);
  };
  return blocked(blocked,ax,az,bx,bz,0)?1:0;
}
float* spatial_ground_color_input_ptr(int count){
  if(count<=0||count>50000)return nullptr;
  groundQueryInput.resize(size_t(count)*2);
  groundQueryOutput.resize(size_t(count)*3);
  return groundQueryInput.data();
}
int spatial_ground_color_batch(int count){
  if(!chunkRasters||count<=0||count>50000||
     groundQueryInput.size()<size_t(count)*2||groundQueryOutput.size()<size_t(count)*3)
    return 0;
  for(int i=0;i<count;i++){
    const float x=groundQueryInput[i*2],z=groundQueryInput[i*2+1];
    if(!std::isfinite(x)||!std::isfinite(z)||std::floor(x)!=x||std::floor(z)!=z||
       std::abs(x)>1.0e8f||std::abs(z)>1.0e8f)return 0;
  }
  std::optional<ScopedTerrainSample> context;
  int previousCx=std::numeric_limits<int>::min(),previousCz=previousCx;
  for(int i=0;i<count;i++){
    const float x=groundQueryInput[i*2],z=groundQueryInput[i*2+1];
    const int cx=int(std::floor((x+24)/side)),cz=int(std::floor((z+24)/side));
    if(cx!=previousCx||cz!=previousCz){
      context.reset();context.emplace(x,z);
      previousCx=cx;previousCz=cz;
    }
    groundColorAt(x,z,groundQueryOutput.data()+i*3);
  }
  return count;
}
float* spatial_ground_color_result_ptr(){return groundQueryOutput.data();}
int spatial_build_horizon(int cx,int cz,int minX,int minZ,int maxX,int maxZ,
                          int river,float waterR,float waterG,float waterB){
  if(!chunkRasters||(worldBiome!=1&&worldBiome!=5)||minX>=maxX||minZ>=maxZ||
     std::abs(cx)>1000000||std::abs(cz)>1000000)return 0;
  const bool canyon=worldBiome==5;
  const int radius=canyon?384:576,dx=canyon?4:8,dz=8;
  const int cols=radius*2/dx,rows=radius*2/dz;
  const int ox=cx*side,oz=cz*side;
  std::vector<HorizonPoint> points;
  std::vector<HorizonColor> colors;
  points.reserve((cols+1)*(rows+1));colors.reserve(points.capacity());
  horizonTerrain.clear();horizonWater.clear();
  horizonTerrain.reserve((canyon?103212:128016)*9);
  HorizonSampler sampler;
  for(int j=0;j<=rows;j++)for(int i=0;i<=cols;i++){
    const int x=ox-radius+i*dx,z=oz-radius+j*dz;
    points.push_back(sampler.point(x,z,ox,oz));colors.push_back(sampler.color(x,z));
  }
  for(int j=0;j<rows;j++)for(int i=0;i<cols;i++){
    const int x=ox-radius+i*dx,z=oz-radius+j*dz;
    if(x>=minX&&z>=minZ&&x+dx<=maxX&&z+dz<=maxZ)continue;
    const int a=j*(cols+1)+i,b=a+1,d=a+cols+1,c=d+1;
    const bool touches=((x+dx==minX||x==maxX)&&z>=minZ&&z+dz<=maxZ)||
      ((z+dz==minZ||z==maxZ)&&x>=minX&&x+dx<=maxX);
    if(!touches){
      horizonTri(horizonTerrain,points[a],points[d],points[b],colors[a],colors[d],colors[b]);
      horizonTri(horizonTerrain,points[b],points[d],points[c],colors[b],colors[d],colors[c]);
      continue;
    }
    const std::array<std::array<int,2>,4> corners={{{x,z},{x,z+dz},{x+dx,z+dz},{x+dx,z}}};
    std::vector<std::array<int,2>> ring;
    ring.reserve(2*(dx+dz));
    for(int k=0;k<4;k++){
      const auto& p=corners[k];const auto& q=corners[(k+1)%4];
      const bool edge=(p[0]==q[0]&&(p[0]==minX||p[0]==maxX)&&p[1]>=minZ&&q[1]>=minZ&&p[1]<=maxZ&&q[1]<=maxZ)||
        (p[1]==q[1]&&(p[1]==minZ||p[1]==maxZ)&&p[0]>=minX&&q[0]>=minX&&p[0]<=maxX&&q[0]<=maxX);
      const int steps=edge?std::abs(p[0]-q[0])+std::abs(p[1]-q[1]):1;
      for(int t=0;t<steps;t++)ring.push_back({p[0]+(q[0]-p[0])*t/steps,p[1]+(q[1]-p[1])*t/steps});
    }
    const auto center=sampler.point(x+dx*.5,z+dz*.5,ox,oz);
    const auto centerColor=sampler.color(x+dx*.5,z+dz*.5);
    for(size_t k=0;k<ring.size();k++){
      const auto& p=ring[k];const auto& q=ring[(k+1)%ring.size()];
      horizonTri(horizonTerrain,center,sampler.point(p[0],p[1],ox,oz),
        sampler.point(q[0],q[1],ox,oz),centerColor,sampler.color(p[0],p[1]),sampler.color(q[0],q[1]));
    }
  }
  if(canyon&&river){
    const float level=float(mainRiverLevel());
    const HorizonColor color={waterR,waterG,waterB};
    for(int z=oz-radius;z<oz+radius;z++){
      const float left=sampler.riverEdge(z,-1)-1.2f,right=sampler.riverEdge(z,1)+1.2f;
      const float nextLeft=sampler.riverEdge(z+1,-1)-1.2f,nextRight=sampler.riverEdge(z+1,1)+1.2f;
      const HorizonPoint a={left-ox,level,float(z-oz)},b={right-ox,level,float(z-oz)};
      const HorizonPoint d={nextLeft-ox,level,float(z+1-oz)},c={nextRight-ox,level,float(z+1-oz)};
      horizonTri(horizonWater,a,d,b,color,color,color);
      horizonTri(horizonWater,b,d,c,color,color,color);
    }
  }
  if(!canyon){
    const auto apron=[&](int axis,int value,int from,int to){
      const auto p=[&](int t,double offset){
        const double x=axis==0?value+offset:t,z=axis==0?t:value+offset;
        auto result=sampler.point(x,z,ox,oz);result.y-=.012f;return result;
      };
      for(int t=from;t<to;t++){
        const auto a=p(t,-.10),b=p(t,.10),c=p(t+1,.10),d=p(t+1,-.10);
        const auto color=sampler.color(axis==0?value:t,axis==0?t:value);
        horizonTri(horizonTerrain,a,b,d,color,color,color);
        horizonTri(horizonTerrain,b,c,d,color,color,color);
      }
    };
    apron(0,minX,minZ,maxZ);apron(0,maxX,minZ,maxZ);
    apron(1,minZ,minX,maxX);apron(1,maxZ,minX,maxX);
    horizonDesertNormals(sampler,ox,oz);
  }
  return int(horizonTerrain.size()/9);
}
float* spatial_horizon_terrain_ptr(){return horizonTerrain.data();}
int spatial_horizon_water_count(){return int(horizonWater.size()/9);}
float* spatial_horizon_water_ptr(){return horizonWater.data();}
float* spatial_heights_ptr(){ensureSelectedVisual();return heights.data();}
float* spatial_colors_ptr(){ensureSelectedVisual();return colors.data();}
uint8_t* spatial_water_ptr(){ensureSelectedVisual();return water.data();}
uint8_t* spatial_ground_mask_ptr(){ensureSelectedVisual();return groundMask.data();}
float* spatial_water_levels_ptr(){ensureSelectedVisual();return waterLevels.data();}
float* spatial_water_triangles_ptr(){ensureSelectedVisual();return waterTriangles.data();}
int spatial_water_vertex_count(){ensureSelectedVisual();return int(waterTriangles.size()/3);}
Prop* spatial_props_ptr(){return props.data();}
int spatial_prop_count(){return int(props.size());}
int spatial_halo_prop_count(){return haloPropCount;}
// One bounded request reads the authoritative world without changing live
// residency, navigation or selection. A caller can combine chunks only if
// their revisions match and discard results after a later structural change.
int spatial_far_query_chunk(int cx,int cz,uint32_t slotMask){
  if(!chunkRasters||cx<-1000000||cx>1000000||cz<-1000000||cz>1000000||!slotMask||(slotMask&~((1u<<20)-1)))return -1;
  farVisualProps.clear();
  const auto key=chunkKey(cx,cz);
  const auto resident=residentVisibleProps().find(key);
  if(resident!=residentVisibleProps().end()){
    for(const auto& prop:resident->second)if(prop.slot>=0&&prop.slot<20&&(slotMask&(1u<<prop.slot)))farVisualProps.push_back(prop);
  }else{
    ScopedVisualQueryChunk previous;
    prepareSelectedChunk(cx,cz,false);
    for(const auto& prop:props)if(prop.slot>=0&&prop.slot<20&&(slotMask&(1u<<prop.slot)))farVisualProps.push_back(prop);
  }
  farVisualRevision=terrainInputRevision;
  return int(farVisualProps.size());
}
Prop* spatial_far_query_ptr(){return farVisualProps.data();}
double spatial_far_query_revision(){return double(farVisualRevision);}
double spatial_far_world_revision(){return double(terrainInputRevision);}
int spatial_pending_nav_chunks(int index,float radius,int worker){
  if(index<0||index>=navigationProfiles||(index==1)!=(worker!=0))return 0;
  auto& profile=navProfile(index);
  if(profile.ready&&profile.radius==radius)return 0;
  const auto& d=profile.draft;
  return int(loadedChunks.size())-(d.matches(radius,worker!=0)?int(d.rasters.size()):0);
}
// At most one chunk per call, in synchronous border order.
// Publish nothing until the requested movement profile is actually needed.
int spatial_prepare_nav_chunk(int index,float radius,int worker,int slices){
#ifdef WILD_PROFILE_TWO_PASS
  return 0;
#else
  if(index<0||index>=navigationProfiles||(index==1)!=(worker!=0)||
     loadedChunks.empty()||radius<=0||radius>maxIndexedRadius)return 0;
  auto& profile=navProfile(index);
  if(profile.ready&&profile.radius==radius)return 0;
  auto& draft=profile.draft;
  if(!draft.matches(radius,worker!=0))
    draft={terrainInputRevision,residencyRevision,overlayRevision,radius,worker!=0,{},{}};
  if(draft.rasters.size()>=loadedChunks.size())return 0;
  const auto [cx,cz]=loadedChunks[draft.rasters.size()];
  const auto key=chunkKey(cx,cz);
  if(!residentSpatial().count(key)||!residentSolidProps().count(key)||!residentVisibleProps().count(key))return 0;
  ScopedVisualQueryChunk selection;
  struct Restore {
    float radius;bool worker;decltype(chunkRasters) rasters;
    ~Restore(){radiusNow=radius;workerNow=worker;chunkRasters=rasters;}
  } restore{radiusNow,workerNow,chunkRasters};
  radiusNow=radius;workerNow=worker!=0;chunkRasters=&draft.rasters;
  selectResidentChunk(cx,cz);
  const int parts=std::clamp(slices,1,4);
  const int end=std::min(side,draft.rows+(side+parts-1)/parts);
  prepareRasterRows(draft.partial,draft.rows,end);
  draft.rows=end;
  if(end<side)return 1;
  installPreparedRaster(std::move(draft.partial));
  draft.rows=0;
  const auto tiles=prepareChunkAndNeighborSectors(cx,cz);
  draft.sectors.insert(draft.sectors.end(),tiles.begin(),tiles.end());
  return 1;
#endif
}
int spatial_build_nav_profile(int index,float radius,int worker){
  if(index<0||index>=navigationProfiles||(index==1)!=(worker!=0))return 0;
  if(loadedChunks.empty()||!chunkRasters||radius<=0||radius>maxIndexedRadius)return 0;
  selectProfile(index);
  if(navReady&&radiusNow==radius)return lazy_loaded_sectors();
  radiusNow=radius;workerNow=worker!=0;
  if(!lazy_init(sector))return 0;
  // All movement profiles see the same resident relief and obstacle samples.
  // Keep the selected chunk intact, including any pending visual refresh.
  ScopedVisualQueryChunk preserve;
  chunkRasters->clear();
#ifdef WILD_PROFILE_TWO_PASS
  for(const auto& [cx,cz]:loadedChunks){
    SPATIAL_TICK(profilePopulate);selectResidentChunk(cx,cz);SPATIAL_TOCK(14,profilePopulate);
    SPATIAL_TICK(profileRaster);buildActiveRaster();SPATIAL_TOCK(15,profileRaster);
  }
  for(const auto& [cx,cz]:loadedChunks){
#ifndef WILD_PROFILE_TWO_PASS_DIRECT_COMMIT
    SPATIAL_TICK(profilePopulate);selectResidentChunk(cx,cz);SPATIAL_TOCK(14,profilePopulate);
    SPATIAL_TICK(profileCommit);commitActiveSectors();SPATIAL_TOCK(16,profileCommit);
#else
    // Experimental: sector overlay reads resident rasters and obstacle
    // indexes by coordinates; it does not require selecting this chunk again.
    SPATIAL_TICK(profileCommit);commitChunkSectors(cx,cz);SPATIAL_TOCK(16,profileCommit);
#endif
  }
#ifdef WILD_PROFILE_TWO_PASS_COMPAT_REVISION
  // The old one-pass builder recommits four sectors for each shared border.
  // Preserve its externally visible revision tokens without rebuilding them.
  uint32_t omittedCommits=0;
  for(const auto& [cx,cz]:loadedChunks){
    if(chunkRasters->count(chunkKey(cx+1,cz)))omittedCommits+=4;
    if(chunkRasters->count(chunkKey(cx,cz+1)))omittedCommits+=4;
  }
  lazy_profile_compat_revisions(omittedCommits);
#endif
#else
  auto& draft=navProfile(index).draft;
  if(draft.matches(radius,worker!=0)){
    chunkRasters->swap(draft.rasters);
    installPreparedSectors(draft.sectors);
  }
  draft={};
  for(const auto& [cx,cz]:loadedChunks){
    if(chunkRasters->count(chunkKey(cx,cz)))continue;
    SPATIAL_TICK(profilePopulate);selectResidentChunk(cx,cz);SPATIAL_TOCK(14,profilePopulate);
    SPATIAL_TICK(profileRaster);buildActiveRaster();SPATIAL_TOCK(15,profileRaster);
    SPATIAL_TICK(profileCommit);commitActiveSectors();SPATIAL_TOCK(16,profileCommit);
    SPATIAL_TICK(profileBorder);refreshNeighborBorders(cx,cz);SPATIAL_TOCK(17,profileBorder);
  }
#endif
  navReady=true;
  saveProfile();
  return lazy_loaded_sectors();
}
int spatial_build_nav(float radius,int worker){return spatial_build_nav_profile(worker?1:0,radius,worker);}
int spatial_select_nav_profile_index(int index){
  if(index<0||index>=navigationProfiles)return 0;
  selectProfile(index);
  return navReady?lazy_loaded_sectors():0;
}
float spatial_min_animal_radius(){
  saveProfile();
  float radius=std::numeric_limits<float>::infinity();
  for(const int profile:{0,2,3,4,5}){
    if(!navProfiles[profile]||!navProfiles[profile]->ready||
        !(navProfiles[profile]->radius>0))
      return std::numeric_limits<float>::quiet_NaN();
    radius=std::min(radius,navProfiles[profile]->radius);
  }
  return radius;
}
int spatial_select_nav_profile(int worker){
  return spatial_select_nav_profile_index(worker?1:0);
}
int spatial_add_wall(float x,float z,float halfX,float halfZ){
  return addBarrier(x,z,halfX,halfZ,0);
}
static int removeWall(int id,bool fixedGateRemoval=false){
  if(!spatialIntentGateProxyRetirementAllowed(id))return 0;
  auto& index=barrierIndex();
  const auto it=index.byId.find(id);
  if(it==index.byId.end()||it->second.fixedGate[2]&&!fixedGateRemoval)return 0;
  const Barrier barrier=it->second;
  const auto ticket=spatialIntentStaticBefore(nullptr,0);
  indexBarrier(barrier,false);
  index.byId.erase(it);
  refreshBarrier(barrier);
  spatialIntentStaticCommitted(ticket);
  return 1;
}
int spatial_remove_wall(int id){return removeWall(id);}
int spatial_remove_barrier(int id){return spatial_remove_wall(id);}
float* spatial_polygon_input_ptr(int count){
  if(count<3||count>maxPolygonVertices)return nullptr;
  polygonInput.resize(size_t(count)*2);
  return polygonInput.data();
}
bool checkedPolygon(const float* vertices,int count,int mask,int id,PolygonObstacle& out){
  if(count<3||count>maxPolygonVertices||mask<0||mask>3)return false;
  float minX=std::numeric_limits<float>::infinity(),minZ=minX;
  float maxX=-minX,maxZ=-minX;
  double area=0;
  for(int i=0;i<count;i++){
    const float x=vertices[i*2],z=vertices[i*2+1];
    const int next=(i+1)%count;
    constexpr float limit=2147483000.0f;
    if(!std::isfinite(x)||!std::isfinite(z)||std::abs(x)>limit||std::abs(z)>limit)return false;
    minX=std::min(minX,x);maxX=std::max(maxX,x);
    minZ=std::min(minZ,z);maxZ=std::max(maxZ,z);
    area+=double(x)*vertices[next*2+1]-double(z)*vertices[next*2];
  }
  if(maxX-minX>100||maxZ-minZ>100||!std::isfinite(area)||std::abs(area)<1e-4)return false;
  out={id,uint8_t(mask),minX,minZ,maxX,maxZ,std::vector<float>(vertices,vertices+count*2)};
  return true;
}
int spatial_add_polygon(int count,int passMask){
  PolygonObstacle polygon;
  if(polygonInput.size()<size_t(count)*2||nextPolygonId==std::numeric_limits<int>::max()||
     !checkedPolygon(polygonInput.data(),count,passMask,nextPolygonId,polygon))return 0;
  const auto shape=polygonMutation(polygon);const auto ticket=spatialIntentStaticBefore(&shape,1);
  if(!ticket.allowed)return 0;
  nextPolygonId++;
  polygonIndex().byId.emplace(polygon.id,polygon);
  indexPolygon(polygon,true);refreshPolygon(polygon);
  spatialIntentStaticCommitted(ticket);
  return polygon.id;
}
bool workCenterAvailable(int center){
  if(center<=0)return false;
  const auto& index=polygonIndex().byId;
  return std::none_of(index.begin(),index.end(),[&](const auto& item){return item.second.workCenter==center;});
}
// Tag only a newly installed work-center footprint, never a resident polygon by ID.
EMSCRIPTEN_KEEPALIVE int spatial_install_work_center_polygon(int count,int center){
  if(!workCenterAvailable(center))return 0;
  const int id=spatial_add_polygon(count,0);
  if(id>0)polygonIndex().byId.at(id).workCenter=center;
  return id;
}
int spatial_remove_polygon(int id){
  auto& index=polygonIndex();
  const auto it=index.byId.find(id);
  if(it==index.byId.end())return 0;
  const PolygonObstacle polygon=it->second;
  const auto ticket=spatialIntentStaticBefore(nullptr,0);
  if(!ticket.allowed)return 0;
  indexPolygon(polygon,false);index.byId.erase(it);refreshPolygon(polygon);
  spatialIntentStaticCommitted(ticket);
  return 1;
}
int spatial_add_barrier(float x,float z,float halfX,float halfZ,int passMask){
  return addBarrier(x,z,halfX,halfZ,passMask);
}
int spatial_add_oriented_barrier(float x,float z,float halfX,float halfZ,float yaw,int passMask){
  return addBarrier(x,z,halfX,halfZ,passMask,yaw);
}
EMSCRIPTEN_KEEPALIVE int spatial_barrier_proposal_stage(float x,float z,float halfX,float halfZ,float yaw,int passMask){
  if(!std::isfinite(x)||!std::isfinite(z)||!std::isfinite(halfX)||!std::isfinite(halfZ)||!std::isfinite(yaw)||
     halfX<=0||halfZ<=0||halfX>100||halfZ>100||passMask<0||passMask>3||nextBarrierId==std::numeric_limits<int>::max())return -1;
  const Barrier barrier={nextBarrierId,x,z,halfX,halfZ,yaw,float(std::cos(yaw)),float(std::sin(yaw)),uint8_t(passMask)};
  return spatialIntentStageBarrier({x,z,halfX,halfZ,yaw,passMask},barrierMutation(barrier));
}
EMSCRIPTEN_KEEPALIVE int spatial_barrier_proposal_commit(double session,double ticket,double sequence,double time,double clockSequence){
  SpatialBarrierProposalInput input{};const int valid=spatialIntentTakeBarrier(session,ticket,sequence,time,clockSequence,input);
  if(valid!=1)return valid;
  const int id=addBarrier(input.x,input.z,input.halfX,input.halfZ,input.passMask,input.yaw);
  return id>0?id:-6;
}
float* spatial_barrier_batch_ptr(int count){
  if(count<1||count>1024)return nullptr;
  barrierBatch.resize(size_t(count)*6);
  return barrierBatch.data();
}
int* spatial_barrier_batch_ids_ptr(){return barrierBatchIds.data();}
int spatial_add_barriers_batch(int count){
  if(count<1||count>1024||barrierBatch.size()<size_t(count)*6||
     count>std::numeric_limits<int>::max()-nextBarrierId)return 0;
  for(int i=0;i<count;i++){
    const float x=barrierBatch[i*6],z=barrierBatch[i*6+1];
    const float halfX=barrierBatch[i*6+2],halfZ=barrierBatch[i*6+3];
    const float yaw=barrierBatch[i*6+4],passMask=barrierBatch[i*6+5];
    if(!std::isfinite(x)||!std::isfinite(z)||!std::isfinite(halfX)||!std::isfinite(halfZ)||
       !std::isfinite(yaw)||
       halfX<=0||halfZ<=0||halfX>100||halfZ>100||
       !std::isfinite(passMask)||passMask<0||passMask>3||std::floor(passMask)!=passMask)return 0;
  }
  if(!barrierBatchPreflight(count))return 0;
  barrierBatchIds.resize(count);
  batchingBarriers=true;
  for(int i=0;i<count;i++)barrierBatchIds[i]=addBarrier(
    barrierBatch[i*6],barrierBatch[i*6+1],barrierBatch[i*6+2],barrierBatch[i*6+3],
    int(barrierBatch[i*6+5]),barrierBatch[i*6+4]);
  batchingBarriers=false;
  flushBarrierBatch();
  return count;
}
int* spatial_barrier_removal_ptr(int count){
  if(count<1||count>1024)return nullptr;
  barrierRemovalIds.resize(count);
  return barrierRemovalIds.data();
}
// Retire and add authorized rigid pieces as one local sector refresh. This is
// needed when the game converts an existing wall into an automatic gate.
static int applyBarrierBatch(int removeCount,int addCount,int fixedGateCount=0,bool fixedGateRemoval=false){
  if(removeCount<0||removeCount>1024||addCount<0||addCount>1024||
     removeCount+addCount==0||barrierRemovalIds.size()<size_t(removeCount)||
     barrierBatch.size()<size_t(addCount)*6||
     addCount>std::numeric_limits<int>::max()-nextBarrierId)return 0;
  std::unordered_set<int> unique;
  for(int i=0;i<removeCount;i++){
    const int id=barrierRemovalIds[i];
    if(!unique.insert(id).second||!barrierIndex().byId.count(id)||!spatialIntentGateProxyRetirementAllowed(id))return 0;
  }
  for(int id:unique){
    const auto& group=barrierIndex().byId.at(id).fixedGate;
    if(group[2]&&((!fixedGateRemoval&&spatialIntentStaticProtectionActive())||
       !std::all_of(group.begin(),group.end(),[&](int member){return unique.count(member); })))return 0;
  }
  for(int i=0;i<addCount;i++){
    const float x=barrierBatch[i*6],z=barrierBatch[i*6+1];
    const float halfX=barrierBatch[i*6+2],halfZ=barrierBatch[i*6+3];
    const float yaw=barrierBatch[i*6+4],passMask=barrierBatch[i*6+5];
    if(!std::isfinite(x)||!std::isfinite(z)||!std::isfinite(halfX)||!std::isfinite(halfZ)||
       !std::isfinite(yaw)||halfX<=0||halfZ<=0||halfX>100||halfZ>100||
       !std::isfinite(passMask)||passMask<0||passMask>3||std::floor(passMask)!=passMask)return 0;
  }
  if(!barrierBatchPreflight(addCount,fixedGateCount))return 0;
  barrierBatchIds.resize(addCount);
  batchingBarriers=true;
  for(int i=0;i<removeCount;i++)removeWall(barrierRemovalIds[i],true);
  const int first=nextBarrierId;
  for(int i=0;i<addCount;i++){
    const int left=first+i-i%3;
    const std::array<int,3> group=i<3*fixedGateCount?std::array<int,3>{left,left+1,left+2}:std::array<int,3>{};
    barrierBatchIds[i]=addBarrier(barrierBatch[i*6],barrierBatch[i*6+1],barrierBatch[i*6+2],barrierBatch[i*6+3],
      int(barrierBatch[i*6+5]),barrierBatch[i*6+4],group);
  }
  batchingBarriers=false;
  flushBarrierBatch();
  return 1;
}
int spatial_apply_barrier_batch(int removeCount,int addCount){return applyBarrierBatch(removeCount,addCount);}
// Bootstrap has already matched these IDs to the complete Game wall geometry.
// Once bodies or gate proofs exist, only a typed world commit can install them.
EMSCRIPTEN_KEEPALIVE int spatial_register_fixed_gate(int left,int right,int passage){
  if(spatialIntentStaticProtectionActive()||left<=0||right<=0||passage<=0||left==right||left==passage||right==passage)return 0;
  const std::array<int,3> ids{left,right,passage};auto& barriers=barrierIndex().byId;
  for(size_t i=0;i<ids.size();i++){
    const auto found=barriers.find(ids[i]);
    if(found==barriers.end()||found->second.passMask!=(i==2?1:0)||
       found->second.fixedGate[2]&&found->second.fixedGate!=ids)return 0;
  }
  for(int id:ids)barriers.at(id).fixedGate=ids;
  return 1;
}
uint32_t spatial_world_seed(){return worldSeed;}
int spatial_world_biome(){return mangroveNetwork?8:mangroveChannels?7:worldBiome;}
int spatial_next_barrier_id(){return nextBarrierId;}
float spatial_settlement_water_falloff(int index){return index>=0&&index<int(settlements.size())?float(settlements[index].waterFalloff):-1;}
int spatial_settlement_state_count(){return int(settlements.size());}
SettlementStateRecord* spatial_settlement_state_ptr(){
  settlementState.clear();settlementState.reserve(settlements.size());
  for(const Settlement& site:settlements)settlementState.push_back({float(site.x),float(site.z),float(site.hx),float(site.hz)});
  return settlementState.data();
}
int spatial_barrier_state_count(){return int(barrierIndex().byId.size());}
BarrierStateRecord* spatial_barrier_state_ptr(){
  barrierState.clear();barrierState.reserve(barrierIndex().byId.size());
  for(const auto& [id,barrier]:barrierIndex().byId)
    barrierState.push_back({id,barrier.x,barrier.z,barrier.halfX,barrier.halfZ,barrier.yaw,int(barrier.passMask)});
  std::sort(barrierState.begin(),barrierState.end(),[](const auto& a,const auto& b){return a.id<b.id;});
  return barrierState.data();
}
BarrierStateRecord* spatial_barrier_restore_ptr(int count){
  if(count<0||count>100000)return nullptr;
  barrierState.resize(count);
  return barrierState.data();
}
int spatial_restore_barriers(int count,int nextId){
  if(count<0||count>100000||barrierState.size()!=size_t(count)||
      nextId<1||!barrierIndex().byId.empty())return 0;
  if(!spatialIntentStaticRestorationAllowed())return 0;
  int previousId=0;
  for(const BarrierStateRecord& item:barrierState){
    if(item.id<=previousId||item.id>=nextId||item.passMask<0||item.passMask>3||
       !std::isfinite(item.x)||!std::isfinite(item.z)||
       !std::isfinite(item.halfX)||!std::isfinite(item.halfZ)||!std::isfinite(item.yaw)||
       item.halfX<=0||item.halfZ<=0||item.halfX>100||item.halfZ>100)return 0;
    previousId=item.id;
  }
  batchingBarriers=true;
  for(const BarrierStateRecord& item:barrierState){
    const Barrier barrier={item.id,item.x,item.z,item.halfX,item.halfZ,item.yaw,
      float(std::cos(item.yaw)),float(std::sin(item.yaw)),uint8_t(item.passMask)};
    barrierIndex().byId.emplace(item.id,barrier);
    indexBarrier(barrier,true);
    refreshBarrier(barrier);
  }
  batchingBarriers=false;
  nextBarrierId=nextId;
  flushBarrierBatch();
  return 1;
}
int spatial_next_polygon_id(){return nextPolygonId;}
int spatial_polygon_state_count(){return int(polygonIndex().byId.size());}
PolygonStateRecord* spatial_polygon_state_ptr(){
  polygonState.clear();polygonState.reserve(polygonIndex().byId.size());
  for(const auto& [id,polygon]:polygonIndex().byId){
    PolygonStateRecord item{};
    item.id=id;item.count=int(polygon.xy.size()/2);item.passMask=polygon.passMask;item.workCenter=polygon.workCenter;
    std::copy(polygon.xy.begin(),polygon.xy.end(),item.xy);
    polygonState.push_back(item);
  }
  std::sort(polygonState.begin(),polygonState.end(),[](const auto& a,const auto& b){return a.id<b.id;});
  return polygonState.data();
}
PolygonStateRecord* spatial_polygon_restore_ptr(int count){
  if(count<0||count>100000)return nullptr;
  polygonState.resize(count);
  return polygonState.data();
}
int spatial_restore_polygons(int count,int nextId){
  if(count<0||count>100000||polygonState.size()!=size_t(count)||
      nextId<1||!polygonIndex().byId.empty())return 0;
  if(!spatialIntentStaticRestorationAllowed())return 0;
  int previousId=0;
  std::set<int> centerOwners;
  for(const PolygonStateRecord& item:polygonState){
    if(item.id<=previousId||item.id>=nextId||item.count<3||
       item.count>maxPolygonVertices||item.passMask<0||item.passMask>3||item.workCenter<0||
       item.workCenter>0&&(item.passMask!=0||!centerOwners.insert(item.workCenter).second))return 0;
    float minX=std::numeric_limits<float>::infinity(),minZ=minX,maxX=-minX,maxZ=-minX;
    double area=0;
    for(int i=0;i<item.count;i++){
      const float x=item.xy[i*2],z=item.xy[i*2+1];
      if(!std::isfinite(x)||!std::isfinite(z))return 0;
      minX=std::min(minX,x);maxX=std::max(maxX,x);
      minZ=std::min(minZ,z);maxZ=std::max(maxZ,z);
      const int next=(i+1)%item.count;
      area+=double(x)*item.xy[next*2+1]-double(z)*item.xy[next*2];
    }
    if(maxX-minX>100||maxZ-minZ>100||!std::isfinite(area)||std::abs(area)<1e-4)return 0;
    previousId=item.id;
  }
  for(const PolygonStateRecord& item:polygonState){
    PolygonObstacle polygon={item.id,uint8_t(item.passMask),
      std::numeric_limits<float>::infinity(),std::numeric_limits<float>::infinity(),
      -std::numeric_limits<float>::infinity(),-std::numeric_limits<float>::infinity(),
      std::vector<float>(item.xy,item.xy+item.count*2),item.workCenter};
    for(int i=0;i<item.count;i++){
      polygon.minX=std::min(polygon.minX,item.xy[i*2]);
      polygon.maxX=std::max(polygon.maxX,item.xy[i*2]);
      polygon.minZ=std::min(polygon.minZ,item.xy[i*2+1]);
      polygon.maxZ=std::max(polygon.maxZ,item.xy[i*2+1]);
    }
    polygonIndex().byId.emplace(item.id,polygon);
    indexPolygon(polygon,true);refreshPolygon(polygon);
  }
  nextPolygonId=nextId;
  return 1;
}
int spatial_set_barrier_passability(int id,int passMask){
  if(passMask<0||passMask>3)return 0;
  auto& index=barrierIndex();
  const auto it=index.byId.find(id);
  if(it==index.byId.end())return 0;
  Barrier& barrier=it->second;
  if(barrier.passMask!=passMask){
    if(barrier.fixedGate[2])return 0;
    Barrier proposed=barrier;proposed.passMask=uint8_t(passMask);
    const int tightened=int(barrier.passMask)&~passMask;
    const auto shape=barrierMutation(proposed,tightened);
    const auto ticket=spatialIntentStaticBefore(tightened?&shape:nullptr,tightened?1:0);
    if(!ticket.allowed)return 0;
    barrier.passMask=uint8_t(passMask);
    refreshBarrier(barrier);
    spatialIntentStaticCommitted(ticket);
  }
  return 1;
}
// One temporary input view for a staged mutation. The intent authority owns the
// immutable copy after staging; these buffers are not a live obstacle store.
static WILD_SAMPLING_LOCAL std::vector<float> worldProposalFloatInput;
static WILD_SAMPLING_LOCAL std::vector<int32_t> worldProposalIntInput,worldProposalResult;
// Do not overwrite another caller's uncommitted legacy input buffers while
// preparing or applying this immutable proposal.
struct ScopedWorldProposalInputs {
  std::vector<float> barriers,polygon;
  std::vector<int> removals;
  std::vector<int32_t> props,chunks;
  std::array<float,256*5> settlements;
  ScopedWorldProposalInputs(){
    barriers.swap(barrierBatch);polygon.swap(polygonInput);removals.swap(barrierRemovalIds);
    props.swap(removedPropState);chunks.swap(chunkRemovalInput);
    std::copy_n(settlementBatchInput,settlements.size(),settlements.begin());
  }
  ~ScopedWorldProposalInputs(){
    barriers.swap(barrierBatch);polygon.swap(polygonInput);removals.swap(barrierRemovalIds);
    props.swap(removedPropState);chunks.swap(chunkRemovalInput);
    std::copy(settlements.begin(),settlements.end(),settlementBatchInput);
  }
};
bool appendResidentSuppressions(const std::vector<int32_t>& ids,size_t start,
    std::unordered_set<PropKey,PropKeyHash>& replacement){
  if(start>ids.size()||(ids.size()-start)%3)return false;
  std::unordered_set<PropKey,PropKeyHash> pending;
  for(size_t i=start;i<ids.size();i+=3){
    const PropKey key{ids[i],ids[i+1],ids[i+2]};
    if(key.group<0||key.group>5||!replacement.insert(key).second)return false;
    pending.insert(key);
  }
  for(const auto& [chunk,props]:residentVisibleProps()){
    for(const auto& prop:props)pending.erase({prop.group,prop.gx,prop.gz});
    if(pending.empty())return true;
  }
  return pending.empty();
}
bool applyVillageFoundation(const SpatialWorldProposalInput& input,bool local=false,bool inspectOnly=false){
  const auto& floats=input.floats;
  const auto& ids=input.integers;
  const int count=input.mode;
  if(count<1||count>256||floats.size()<size_t(count)*5||ids.empty())return false;
  const int polygonCount=ids.front();
  if(polygonCount<1||polygonCount>256||size_t(polygonCount)+1>ids.size()||
     polygonCount>std::numeric_limits<int>::max()-nextPolygonId)return false;
  std::vector<Settlement> incoming;incoming.reserve(count);
  for(int i=0;i<count;i++){
    const auto* p=floats.data()+i*5;
    if(!std::all_of(p,p+5,[](float x){return std::isfinite(x);})||
       p[2]<=0||p[3]<=0||p[2]>100||p[3]>100||p[4]<.25||p[4]>6||
       std::abs(double(p[0]))+p[2]+64>=2147482000.0||std::abs(double(p[1]))+p[3]+64>=2147482000.0)return false;
    const int cx=int(std::floor((double(p[0])+24)/side)),cz=int(std::floor((double(p[1])+24)/side));
    if(!spatial_has_chunk(cx,cz))return false;
    incoming.push_back(makeSettlement(p[0],p[1],p[2],p[3]));
    incoming.back().waterFalloff=p[4];
  }
  VillageTerrainAdditions additions;
  additions.polygons.reserve(polygonCount);
  size_t cursor=size_t(count)*5;
  for(int i=0;i<polygonCount;i++){
    const int vertices=ids[i+1],id=nextPolygonId+i;
    if(vertices<3||vertices>maxPolygonVertices||size_t(vertices)*2>floats.size()-cursor||
       polygonIndex().byId.count(id))return false;
    PolygonObstacle polygon;
    if(!checkedPolygon(floats.data()+cursor,vertices,0,id,polygon))return false;
    additions.polygons.push_back(std::move(polygon));
    cursor+=size_t(vertices)*2;
  }
  if(cursor!=floats.size())return false;
  additions.suppression=removedProps();
  if(!appendResidentSuppressions(ids,size_t(polygonCount)+1,additions.suppression))return false;
  auto proposed=settlements;
  proposed.insert(proposed.end(),incoming.begin(),incoming.end());
  if(!applyProtectedTerrain(proposed,incoming,&additions,local,inspectOnly))return false;
  if(local)return true;
  for(const auto& polygon:additions.polygons)worldProposalResult.push_back(polygon.id);
  return true;
}
int applyWorldProposalInput(const SpatialWorldProposalInput& input){
  ScopedWorldProposalInputs scratch;int result=0;
  if(input.kind==2){
    barrierBatch=input.floats;barrierRemovalIds.assign(input.integers.begin(),input.integers.end());
    result=applyBarrierBatch(input.mode,int(input.floats.size()/6),input.fixedGateCount,input.requiresBoundBarrier&&input.mode==3);
    if(result==1)worldProposalResult.assign(barrierBatchIds.begin(),barrierBatchIds.end());
  }else if(input.kind==3){
    polygonInput=input.floats;
    if(input.integers.empty())result=spatial_add_polygon(int(input.floats.size()/2),input.mode);
    else {
      const int center=input.integers[0];
      if(input.integers.size()>1){
        auto replacement=removedProps();
        if(!appendResidentSuppressions(input.integers,1,replacement)||!restoreProtectedProps(replacement))return 0;
      }
      // Install the polygon after the prepared prop rasters. The two
      // preflights share this commit: removing props adds no new obstacle.
      result=spatial_install_work_center_polygon(int(input.floats.size()/2),center);
    }
    if(result>0){worldProposalResult.push_back(result);result=1;}
  }else if(input.kind==4)result=spatial_remove_polygon(input.integers[0]);
  else if(input.kind==5)result=spatial_set_barrier_passability(input.integers[0],input.mode);
  else if(input.kind==6){
    const int added=spatial_add_chunk(input.integers[0],input.integers[1]);result=added>0?1:0;
    if(result)worldProposalResult={input.integers[0],input.integers[1],added-1};
  }
  else if(input.kind==7){
    std::vector<int32_t> removed;std::unordered_set<uint64_t> seen;
    for(size_t i=0;i<input.integers.size();i+=2){const int x=input.integers[i],z=input.integers[i+1];
      if(spatial_has_chunk(x,z)&&seen.insert(chunkKey(x,z)).second)removed.insert(removed.end(),{x,z});}
    chunkRemovalInput=input.integers;const int count=removeChunksNative(int(input.integers.size()/2),input.mode==1);
    result=count>0?1:0;if(result)worldProposalResult=std::move(removed);
  }else if(input.kind==8)result=spatial_remove_prop(input.integers[0],input.integers[1],input.integers[2]);
  else if(input.kind==9){removedPropState=input.integers;result=spatial_restore_removed_props(int(input.integers.size()/3));}
  else if(input.kind==10){
    std::copy(input.floats.begin(),input.floats.end(),settlementBatchInput);
    result=spatial_apply_settlement_batch(int(input.floats.size()/5),input.mode)>=0?1:0;
  }
  else if(input.kind==spatialVillageFoundationKind)result=applyVillageFoundation(input)?1:0;
#ifdef __EMSCRIPTEN_PTHREADS__
  else if(input.kind==11){
    const int x=preparationReadable()&&preparationJob->id==input.integers[0]?preparationJob->cx:0,
      z=preparationReadable()&&preparationJob->id==input.integers[0]?preparationJob->cz:0,
      added=spatial_prepare_publish(input.integers[0]);result=added>0?1:0;
    if(result)worldProposalResult={x,z,added-1};
  }
#endif
  if(input.kind==12||input.kind==24||input.kind==25)result=spatialIntentStopWorkerRoute(input);
  return result;
}
EMSCRIPTEN_KEEPALIVE float* spatial_world_proposal_float_ptr(int count){
  if(count<0||count>500000)return nullptr;worldProposalFloatInput.resize(size_t(count));return worldProposalFloatInput.data();
}
EMSCRIPTEN_KEEPALIVE int32_t* spatial_world_proposal_int_ptr(int count){
  if(count<0||count>300000)return nullptr;worldProposalIntInput.resize(size_t(count));return worldProposalIntInput.data();
}
EMSCRIPTEN_KEEPALIVE const int32_t* spatial_world_proposal_result_ptr(){return worldProposalResult.data();}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_result_count(){return int(worldProposalResult.size());}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_version(){return 1;}
EMSCRIPTEN_KEEPALIVE int spatial_world_resource_version(){return 1;}
EMSCRIPTEN_KEEPALIVE int spatial_world_resource_snapshot(){
  if(!worldResourcePublication||!worldResourcePublication->valid)return 0;
  const auto& h=worldResourcePublication->header;
  return h[6]==double(terrainInputRevision)&&h[7]==double(overlayRevision)&&h[8]==double(residencyRevision)?1:-1;
}
EMSCRIPTEN_KEEPALIVE const double* spatial_world_resource_header_ptr(){return worldResourcePublication?worldResourcePublication->header.data():nullptr;}
EMSCRIPTEN_KEEPALIVE const int32_t* spatial_world_resource_changes_ptr(){return worldResourcePublication?worldResourcePublication->changes.data():nullptr;}
// 2â€“5 overlays; 6/7 residency; 8/9 props; 10 terrain; 11 pthread publication;
// 12/24/25 explicitly stop a native Idle stroll/Farm arrival/Task route without changing world geometry.
int stageWorldProposal(int kind,int mode,int floatCount,int intCount,bool captureResources,const SpatialShieldCropRoute* crop=nullptr,int fixedGateCount=0,const std::array<double,3>* area=nullptr){
  if(captureResources&&kind<6&&kind!=2&&kind!=3&&kind!=4)return -2;
  // A solid prepared polygon needs a work-center owner. Its optional input
  // triples are the resident props suppressed by the same placement.
  const bool centerAddition=captureResources&&kind==3&&mode==0&&intCount>0;
  if(captureResources&&kind==3&&mode!=1&&!centerAddition)return -2;
  if(captureResources&&kind==2&&(mode||intCount||floatCount<6||floatCount>768*6||
     fixedGateCount<0||fixedGateCount>floatCount/18||floatCount/6-2*fixedGateCount>256))return -1;
  WorldResourcePreview candidate;
  struct CaptureGuard {WorldResourcePreview* previous;
    CaptureGuard(WorldResourcePreview* target):previous(worldResourcePreviewCapture){worldResourcePreviewCapture=target;}
    ~CaptureGuard(){worldResourcePreviewCapture=previous;}
  } capture(captureResources?&candidate:nullptr);
  if(floatCount<0||intCount<0||size_t(floatCount)!=worldProposalFloatInput.size()||
     size_t(intCount)!=worldProposalIntInput.size())return -1;
  const auto& f=worldProposalFloatInput;const auto& ids=worldProposalIntInput;
  std::vector<SpatialStaticMutation> shapes;std::vector<PolygonObstacle> polygons;
  if(kind==2){
    if(mode<0||mode>1024||mode!=intCount||floatCount%6||floatCount/6>1024||
       !mode&&!floatCount||floatCount/6>std::numeric_limits<int>::max()-nextBarrierId)return -1;
    std::unordered_set<int> unique;
    for(int id:ids)if(id<=0||!unique.insert(id).second||!barrierIndex().byId.count(id))return -1;
    for(int i=0;i<floatCount;i+=6){
      if(!std::isfinite(f[i])||!std::isfinite(f[i+1])||!std::isfinite(f[i+2])||!std::isfinite(f[i+3])||
         !std::isfinite(f[i+4])||!std::isfinite(f[i+5])||f[i+2]<=0||f[i+3]<=0||f[i+2]>100||f[i+3]>100||
         f[i+5]<0||f[i+5]>3||std::floor(f[i+5])!=f[i+5])return -1;
      // Fixed passages contribute two rigid frames and one worker-passable
      // envelope before the ordinary solid rows of the same paid chain.
      const int row=i/6;
      const bool passage=fixedPassageRow(row,fixedGateCount);
      if((captureResources||fixedGateCount)&&f[i+5]!=(passage?1:0))return -1;
      const float yaw=f[i+4];const Barrier barrier={0,f[i],f[i+1],f[i+2],f[i+3],yaw,
        float(std::cos(yaw)),float(std::sin(yaw)),uint8_t(f[i+5])};shapes.push_back(barrierMutation(barrier,passage?2:3));
    }
  }else if(kind==3){
    if(centerAddition){if((intCount-1)%3||!workCenterAvailable(ids[0]))return -1;}
    else if(intCount)return -1;
    PolygonObstacle polygon;
    if(floatCount%2||nextPolygonId==std::numeric_limits<int>::max()||
       !checkedPolygon(f.data(),floatCount/2,mode,0,polygon))return -1;
    polygons.push_back(std::move(polygon));shapes.push_back(polygonMutation(polygons.back()));
  }else if(kind==4){
    if(floatCount||intCount!=1||mode)return -1;
    const auto found=polygonIndex().byId.find(ids[0]);
    if(found==polygonIndex().byId.end())return -1;
    if(captureResources&&found->second.passMask!=1)return -2;
  }else if(kind==5){
    if(floatCount||intCount!=1||mode<0||mode>3)return -1;
    const auto found=barrierIndex().byId.find(ids[0]);if(found==barrierIndex().byId.end()||found->second.passMask==mode)return -1;
    Barrier proposed=found->second;const int tightened=int(proposed.passMask)&~mode;proposed.passMask=uint8_t(mode);
    if(tightened)shapes.push_back(barrierMutation(proposed,tightened));
  }else if(kind==6){
    if(floatCount||intCount!=2||mode||std::abs(double(ids[0]))>44739000||std::abs(double(ids[1]))>44739000||
       spatial_has_chunk(ids[0],ids[1]))return -1;
  }else if(kind==7){
    if(floatCount||intCount<2||intCount%2||intCount>8192||(mode!=0&&mode!=1))return -1;
    for(int v:ids)if(std::abs(double(v))>44739000)return -1;
  }else if(kind==8){
    if(floatCount||intCount!=3||mode||ids[0]<0||ids[0]>5)return -1;
  }else if(kind==9){
    if(floatCount||intCount%3||intCount>300000||mode)return -1;
  }else if(kind==10){
    if(intCount||floatCount%5||floatCount>256*5||(mode!=0&&mode!=1))return -1;
  }else if(kind==11){
    if(floatCount||intCount!=1||mode||ids[0]<=0)return -1;
#ifndef __EMSCRIPTEN_PTHREADS__
    return -1;
#endif
  }else if(kind==12||kind==24||kind==25){
    const bool carryFlight=kind==25&&mode==spatialCarryFlightStopMode;
    if((carryFlight?!captureResources:mode!=0)||floatCount||intCount!=(carryFlight?12:8))return -1;
    for(int i:{1,3,7})if(ids[i]<0||ids[i]>0x1fffff)return -1;
    if((!ids[0]&&!ids[1])||(!ids[2]&&!ids[3])||!ids[5]||(!ids[6]&&!ids[7]))return -1;
  }else if(kind==spatialVillageFoundationKind){
    if(!captureResources)return -1;
  }else return -1;
  const SpatialWorldProposalInput input{kind,mode,f,ids,{},fixedGateCount>0,fixedGateCount};
  if(centerAddition&&intCount>1){
    auto replacement=removedProps();
    if(!appendResidentSuppressions(ids,1,replacement))return -1;
    const int ready=spatialIntentBeginWorldPreview();if(ready!=1)return ready;
    struct PreviewGuard {~PreviewGuard(){spatialIntentEndWorldPreview();}} guard;
    if(!restoreProtectedProps(replacement))return 0;
  }else if(kind>=6){
    const int ready=spatialIntentBeginWorldPreview();if(ready!=1)return ready;
    struct PreviewGuard {~PreviewGuard(){spatialIntentEndWorldPreview();}} guard;
    const int result=applyWorldProposalInput(input);worldProposalResult.clear();
    if(result!=1)return 0;
  }
  const bool requireRetained=captureResources&&(kind>=2&&kind<=4||kind==spatialVillageFoundationKind);
  const int staged=(crop||area)?spatialIntentStageShieldCrop(input,shapes.empty()?nullptr:&shapes.front(),crop,area):
    spatialIntentStageWorld(input,kind<=5?shapes.data():nullptr,kind<=5?int(shapes.size()):-1,requireRetained,centerAddition);
  if(staged==1&&captureResources){
    std::array<double,6> identity{};
    if(spatialIntentWorldProposalSnapshot(identity)!=1)return -2;
    if(candidate.publishChunks)for(const auto& [point,data]:candidate.chunks)candidate.changes.insert(candidate.changes.end(),{1,point.first,point.second});
    for(const auto& point:candidate.removed)candidate.changes.insert(candidate.changes.end(),{2,point.first,point.second});
    if(kind==2){candidate.barrierAdditions=f;candidate.fixedGateCount=fixedGateCount;}
    if(centerAddition)candidate.workCenter=ids[0];
    candidate.header={1,identity[0],identity[1],identity[3],double(kind),double(candidate.changes.size()/3),
      double(terrainInputRevision),double(overlayRevision),double(residencyRevision)};
    worldResourcePreview=std::make_shared<WorldResourcePreview>(std::move(candidate));
  }
  return staged;
}
// This removal is authorized only for the resident center's exact footprint.
static int stageCenterRuinResources(int center,int polygon,double actor,double body,double slot,
    double generation,double assignment,double resourceTicket,double attackId,double end,bool wave=false){
  const auto it=polygonIndex().byId.find(polygon);
  if(center<=0||it==polygonIndex().byId.end()||it->second.workCenter!=center||it->second.passMask!=0||
     worldProposalFloatInput.empty()||it->second.xy!=worldProposalFloatInput)return -2;
  const SpatialWorldProposalInput input{4,0,{}, {polygon}};
  const auto shape=polygonMutation(it->second);
  const int ok=wave?stageCenterRuinWave(input,shape,center,end):
    attackId==0?stageCenterRuin(input,shape,center,actor,body,slot,generation,assignment,resourceTicket,end):
    stageCenterRuinStrike(input,shape,center,actor,body,assignment,resourceTicket,attackId,end);
  if(ok!=1)return ok;
  std::array<double,6> id{};if(spatialIntentWorldProposalSnapshot(id)!=1)return -2;
  WorldResourcePreview preview;preview.collapse=WorldResourcePreview::Collapse::Center;preview.header={1,id[0],id[1],id[3],4,0,
    double(terrainInputRevision),double(overlayRevision),double(residencyRevision)};
  worldResourcePreview=std::make_shared<WorldResourcePreview>(std::move(preview));return 1;
}
EMSCRIPTEN_KEEPALIVE int spatial_center_ruin_stage(int center,int polygon,double actor,double body,double slot,
    double generation,double assignment,double routeTicket,double end){
  return stageCenterRuinResources(center,polygon,actor,body,slot,generation,assignment,routeTicket,0,end);
}
EMSCRIPTEN_KEEPALIVE int spatial_center_ruin_stage_strike(int center,int polygon,double actor,double body,
    double assignment,double strikeTicket,double attackId,double end){
  if(!(attackId>0))return -1;
  return stageCenterRuinResources(center,polygon,actor,body,0,0,assignment,strikeTicket,attackId,end);
}
EMSCRIPTEN_KEEPALIVE int spatial_center_ruin_stage_wave(int center,int polygon,double end){
  return stageCenterRuinResources(center,polygon,0,0,0,0,0,0,0,end,true);
}
// The native session owns the resident polygon. Resolve that exact owner
// instead of reconstructing a second copy of the authored footprint.
int spatial_remove_work_center(int center,double end,int wave){
  if(center<=0)return -1;
  int id=0;
  for(const auto& item:polygonIndex().byId)if(item.second.workCenter==center){
    if(id)return -2;
    id=item.first;
  }
  if(!id)return -2;
  if(!wave)return spatial_remove_polygon(id);
  worldProposalFloatInput=polygonIndex().byId.at(id).xy;
  return spatial_center_ruin_stage_wave(center,id,end);
}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_stage(int kind,int mode,int floatCount,int intCount){return stageWorldProposal(kind,mode,floatCount,intCount,false);}
EMSCRIPTEN_KEEPALIVE int spatial_shield_contacts_stage_resources(int kind,int count,double x,double z,double radius){
  if(kind!=3&&kind!=4)return -1;
  const std::array<double,3> area{x,z,radius};
  return stageWorldProposal(kind,kind==3,count,kind==4,true,nullptr,0,&area);
}
EMSCRIPTEN_KEEPALIVE int spatial_shield_crop_stage_resources(int count,double actor,double body,double slot,double generation,double assignment,double routeTicket){
  const SpatialShieldCropRoute crop{actor,body,slot,generation,assignment,routeTicket};
  return stageWorldProposal(3,1,count,0,true,&crop);
}
EMSCRIPTEN_KEEPALIVE int spatial_shield_protected_crop_stage_resources(int floatCount,double actor,double body,
    double slot,double generation,double assignment,double routeTicket,double x,double z,double radius){
  const SpatialShieldCropRoute crop{actor,body,slot,generation,assignment,routeTicket,std::array<double,3>{x,z,radius}};
  return stageWorldProposal(3,1,floatCount,0,true,&crop);
}
EMSCRIPTEN_KEEPALIVE int spatial_shield_crop_expiry_stage(double actor,double body,double slot,double generation,
    double assignment,double routeTicket,double x,double z,double radius){
  const SpatialShieldCropRoute crop{actor,body,slot,generation,assignment,routeTicket,std::array<double,3>{x,z,radius}};
  return stageWorldProposal(4,0,0,1,true,&crop);
}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_stage_resources(int kind,int mode,int floatCount,int intCount){return stageWorldProposal(kind,mode,floatCount,intCount,true);}
EMSCRIPTEN_KEEPALIVE int spatial_world_fixed_gate_stage(int gateCount,int floatCount){
  if(gateCount<1)return -1;
  return stageWorldProposal(2,0,floatCount,0,true,nullptr,gateCount);
}
EMSCRIPTEN_KEEPALIVE int spatial_world_fixed_gate_inspect(int gateCount,int floatCount){
  if(gateCount<1)return -1;
  return stageWorldProposal(2,0,floatCount,0,false,nullptr,gateCount);
}
static int stageStaticBarrierRemoval(const std::array<int,3>& ids,int count,double wall=0,double end=0,double rate=1){
  // Removing an obstacle opens the graph. Retain every acquired route and
  // bind this exact removal to its prepared draw at the current world stamp.
  const SpatialWorldProposalInput input{2,count,{},std::vector<int32_t>(ids.begin(),ids.begin()+count),{},true};
  const int staged=wall==0?spatialIntentStageWorld(input,nullptr,0,true):
    stageSolidWallRuin(input,wall,worldProposalFloatInput.data(),end,rate);
  if(staged!=1)return staged;
  std::array<double,6> identity{};if(spatialIntentWorldProposalSnapshot(identity)!=1)return -2;
  WorldResourcePreview preview;preview.staticBarrierRemoval=true;preview.gateRemovalIds=ids;
  if(wall!=0)preview.collapse=WorldResourcePreview::Collapse::SolidWall;
  preview.header={1,identity[0],identity[1],identity[3],2,0,double(terrainInputRevision),double(overlayRevision),double(residencyRevision)};
  worldResourcePreview=std::make_shared<WorldResourcePreview>(std::move(preview));return 1;
}
static bool solidWallRemovalMatches(int id,const float* expected){
  if(id<=0)return false;
  const auto found=barrierIndex().byId.find(id);
  if(found==barrierIndex().byId.end()||!spatialIntentGateProxyRetirementAllowed(id))return false;
  const auto& barrier=found->second;
  return !barrier.fixedGate[2]&&!barrier.passMask&&expected[5]==0&&barrier.x==expected[0]&&barrier.z==expected[1]&&
     barrier.halfX==expected[2]&&barrier.halfZ==expected[3]&&barrier.yaw==expected[4];
}
static int stageSolidWallRemoval(int id,double wall,double end,double rate=1){
  if(id<=0||worldProposalFloatInput.size()!=6)return -1;
  if(!solidWallRemovalMatches(id,worldProposalFloatInput.data()))return -2;
  return stageStaticBarrierRemoval({id,0,0},1,wall,end,rate);
}
EMSCRIPTEN_KEEPALIVE int spatial_world_solid_wall_removal_stage(int id){
  return stageSolidWallRemoval(id,0,0);
}
EMSCRIPTEN_KEEPALIVE int spatial_solid_wall_ruin_stage(double wall,int id,double end,double rate){
  if(!std::isfinite(wall)||wall<=0)return -1;
  return stageSolidWallRemoval(id,wall,end,rate);
}
static int stageSolidWallRuins(int count,double end,std::optional<SpatialWallShieldExpiry> shield,double rate=1){
  if(count<(shield?1:2)||count>1024||worldProposalIntInput.size()!=size_t(count)*3||
     worldProposalFloatInput.size()!=size_t(count)*6)return -1;
  std::vector<uint64_t> walls;
  SpatialWorldProposalInput input{2,count,{}, {},{},true};
  std::unordered_set<int> unique;
  for(int i=0;i<count;++i){
    const uint64_t wall=uint64_t(uint32_t(worldProposalIntInput[3*i]))|(uint64_t(uint32_t(worldProposalIntInput[3*i+1]))<<32);
    const int proxy=worldProposalIntInput[3*i+2];
    if(!wall||wall>9007199254740991ULL||!unique.insert(proxy).second||
       !solidWallRemovalMatches(proxy,worldProposalFloatInput.data()+6*i))return -2;
    walls.push_back(wall);input.integers.push_back(proxy);
  }
  const int staged=stageSolidWallRuinBatch(input,walls,worldProposalFloatInput.data(),end,shield,rate);
  if(staged!=1)return staged;
  std::array<double,6> identity{};
  if(spatialIntentWorldProposalSnapshot(identity)!=1)return -2;
  WorldResourcePreview preview;
  preview.collapse=WorldResourcePreview::Collapse::SolidWallBatch;
  preview.header={1,identity[0],identity[1],identity[3],2,0,double(terrainInputRevision),double(overlayRevision),double(residencyRevision)};
  worldResourcePreview=std::make_shared<WorldResourcePreview>(std::move(preview));
  return 1;
}
EMSCRIPTEN_KEEPALIVE int spatial_solid_wall_ruin_batch_stage(int count,double end,double rate){
  return stageSolidWallRuins(count,end,std::nullopt,rate);
}
EMSCRIPTEN_KEEPALIVE int spatial_solid_wall_shield_expiry_stage(int count,double end,int polygon,double x,double z,double radius,double rate){
  return stageSolidWallRuins(count,end,SpatialWallShieldExpiry{polygon,x,z,radius},rate);
}
EMSCRIPTEN_KEEPALIVE int spatial_world_fixed_gate_removal_stage(int left,int right,int passage){
  const std::array<int,3> ids{left,right,passage};
  if(left<=0||right<=0||passage<=0||left==right||left==passage||right==passage||worldProposalFloatInput.size()!=18)return -1;
  for(size_t i=0;i<ids.size();i++){
    const auto found=barrierIndex().byId.find(ids[i]);
    if(found==barrierIndex().byId.end()||!spatialIntentGateProxyRetirementAllowed(ids[i]))return -2;
    const auto& barrier=found->second;const auto* expected=worldProposalFloatInput.data()+6*i;
    const int mask=i==2?1:0;
    if(barrier.fixedGate!=ids||barrier.passMask!=mask||expected[5]!=mask||barrier.x!=expected[0]||barrier.z!=expected[1]||
       barrier.halfX!=expected[2]||barrier.halfZ!=expected[3]||barrier.yaw!=expected[4])return -2;
  }
  return stageStaticBarrierRemoval(ids,3);
}
// The original world preview for kinds12/24/25 owns no terrain buffers. Refresh its
// receipt only after native recomputation; other families keep exact snapshots.
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_revalidate_stop(double session,double ticket){
  if(!worldResourcePreview||(worldResourcePreview->header[4]!=12&&worldResourcePreview->header[4]!=24&&worldResourcePreview->header[4]!=25)||worldResourcePreview->header[1]!=session||worldResourcePreview->header[2]!=ticket)return -1;
  std::array<double,8> translation{};const int result=spatialIntentRevalidateWorkerRouteStop(session,ticket,translation);
  if(result!=1){if(result!=-1)worldResourcePreview.reset();return result;}
  std::array<double,6> identity{};if(spatialIntentWorldProposalSnapshot(identity)!=1){worldResourcePreview.reset();return -2;}
  auto& h=worldResourcePreview->header;h[2]=identity[1];h[3]=identity[3];return 1;
}
EMSCRIPTEN_KEEPALIVE int spatial_gate_ruin_stage(double gate,double mechanism,double actor,double body,double slot,double generation,
                                                   double assignment,double routeTicket,double end){
 WorldResourcePreview preview;preview.collapse=WorldResourcePreview::Collapse::Gate;
 const int result=stageGateRuin(gate,mechanism,actor,body,slot,generation,assignment,routeTicket,end,preview.gateRemovalIds);
 if(result!=1)return result;
 std::array<double,6> identity{};if(spatialIntentWorldProposalSnapshot(identity)!=1)return -2;
 preview.header={1,identity[0],identity[1],identity[3],2,0,double(terrainInputRevision),double(overlayRevision),double(residencyRevision)};
 worldResourcePreview=std::make_shared<WorldResourcePreview>(std::move(preview));return 1;
}
EMSCRIPTEN_KEEPALIVE int spatial_gate_ruin_stationary_stage(double gate,double mechanism,double actor,double body,
                                                            double attack,double strikeTicket,double end){
 WorldResourcePreview preview;preview.collapse=WorldResourcePreview::Collapse::Gate;
 const int result=stageStationaryGateRuin(gate,mechanism,actor,body,attack,strikeTicket,end,preview.gateRemovalIds);
 if(result!=1)return result;
 std::array<double,6> identity{};if(spatialIntentWorldProposalSnapshot(identity)!=1)return -2;
 preview.header={1,identity[0],identity[1],identity[3],2,0,double(terrainInputRevision),double(overlayRevision),double(residencyRevision)};
 worldResourcePreview=std::make_shared<WorldResourcePreview>(std::move(preview));return 1;
}
EMSCRIPTEN_KEEPALIVE int spatial_gate_ruin_consume(double session,double ticket,double gate,double mechanism,double end){
 if(!worldResourcePreview||worldResourcePreview->collapse!=WorldResourcePreview::Collapse::Gate||
    worldResourcePreview->header[1]!=session||worldResourcePreview->header[2]!=ticket)return -1;
 const auto& h=worldResourcePreview->header;
 if(h[6]!=double(terrainInputRevision)||h[7]!=double(overlayRevision)||h[8]!=double(residencyRevision))return -2;
 std::array<int,3> ids{};
 const int result=consumeGateRuin(session,ticket,gate,mechanism,end,ids,applyWorldProposalInput);
 if(result!=1)return result;
 worldProposalResult.assign(ids.begin(),ids.end());
 spatialRecordMotionResourceBoundary(session,ticket,end,2);
 return 1;
}
EMSCRIPTEN_KEEPALIVE int spatial_world_gate_removal_version(){return 4;}
EMSCRIPTEN_KEEPALIVE int spatial_world_gate_removal_stage(double id){
 WorldResourcePreview preview;preview.gateRemoval=true;
 const int result=spatialIntentStageGateRemoval(id,preview.gateRemovalIds);if(result!=1)return result;
 std::array<double,6> identity{};if(spatialIntentWorldProposalSnapshot(identity)!=1)return -2;
 preview.header={1,identity[0],identity[1],identity[3],2,0,double(terrainInputRevision),double(overlayRevision),double(residencyRevision)};
 worldResourcePreview=std::make_shared<WorldResourcePreview>(std::move(preview));return 1;
}
EMSCRIPTEN_KEEPALIVE const int* spatial_world_gate_removal_ids_ptr(double session,double ticket){
 if(!worldResourcePreview||(!worldResourcePreview->gateRemoval&&!worldResourcePreview->staticBarrierRemoval)||worldResourcePreview->header[1]!=session||worldResourcePreview->header[2]!=ticket)return nullptr;
 return worldResourcePreview->gateRemovalIds.data();
}
EMSCRIPTEN_KEEPALIVE int spatial_world_gate_removal_revalidate(double session,double ticket){
 if(!worldResourcePreview||!worldResourcePreview->gateRemoval||worldResourcePreview->header[1]!=session||worldResourcePreview->header[2]!=ticket)return -1;
 const int result=spatialIntentRevalidateGateRemoval(session,ticket);if(result!=1){if(result!=-1)worldResourcePreview.reset();return result;}
 std::array<double,6> identity{};if(spatialIntentWorldProposalSnapshot(identity)!=1){worldResourcePreview.reset();return -2;}
 auto& h=worldResourcePreview->header;h[2]=identity[1];h[3]=identity[3];return 1;
}
EMSCRIPTEN_KEEPALIVE int spatial_world_gate_addition_version(){return 1;}
static int stageGateAdditions(const std::vector<std::array<double,8>>& gates,const std::vector<float>& solids){
 WorldResourcePreview preview;preview.gateAddition=true;
 const int result=spatialIntentStageGateAdditions(gates,nextBarrierId,solids,preview.barrierAdditions);if(result!=1)return result;
 std::array<double,6> identity{};if(spatialIntentWorldProposalSnapshot(identity)!=1)return -2;
 preview.header={1,identity[0],identity[1],identity[3],2,0,double(terrainInputRevision),double(overlayRevision),double(residencyRevision)};
 worldResourcePreview=std::make_shared<WorldResourcePreview>(std::move(preview));return 1;
}
EMSCRIPTEN_KEEPALIVE int spatial_world_gate_addition_stage(double id,int model,double x,double z,double yaw,double sx,double sz){
 return stageGateAdditions({{id,double(model),x,z,yaw,sx,sz,0}},{});
}
static std::vector<std::array<double,8>> worldGateAdditionInputs;
EMSCRIPTEN_KEEPALIVE double* spatial_world_gate_additions_input(int count){
 if(count<1||count>256)return nullptr;
 worldGateAdditionInputs.resize(count);return worldGateAdditionInputs.front().data();
}
static bool enclosedGateSolidInputValid(int floatCount){
 if(floatCount<0||floatCount%6||size_t(floatCount)!=worldProposalFloatInput.size())return false;
 for(int i=0;i<floatCount;i+=6){
  const auto* p=worldProposalFloatInput.data()+i;
  if(!std::all_of(p,p+5,[](float v){return std::isfinite(v);})||p[2]<=0||p[2]>100||p[3]<=0||p[3]>100||p[5]!=0)return false;
 }
 return true;
}
EMSCRIPTEN_KEEPALIVE int spatial_world_gate_enclosure_travel(double id,int model,double x,double z,double yaw,double sx,double sz,int floatCount){
 if(floatCount>255*6||!enclosedGateSolidInputValid(floatCount))return 0;
 return spatialIntentGateEnclosureTravel({id,double(model),x,z,yaw,sx,sz},worldProposalFloatInput);
}
EMSCRIPTEN_KEEPALIVE int spatial_world_gate_additions_stage(int count,int floatCount){
 if(count<1||size_t(count)!=worldGateAdditionInputs.size()||count+floatCount/6>256||!enclosedGateSolidInputValid(floatCount)||
    std::any_of(worldGateAdditionInputs.begin(),worldGateAdditionInputs.end(),[](const auto& gate){return gate[7]==0;}))return -1;
 return stageGateAdditions(worldGateAdditionInputs,worldProposalFloatInput);
}
EMSCRIPTEN_KEEPALIVE const float* spatial_world_gate_addition_proxies_ptr(double session,double ticket){
 if(!worldResourcePreview||!worldResourcePreview->gateAddition||worldResourcePreview->header[1]!=session||worldResourcePreview->header[2]!=ticket)return nullptr;
 return worldResourcePreview->barrierAdditions.data();
}
EMSCRIPTEN_KEEPALIVE int spatial_world_barrier_addition_version(){return 1;}
static int revalidateBarrierResources(double session,double ticket,bool gateAddition){
  if(!worldResourcePreview||worldResourcePreview->gateAddition!=gateAddition)return -1;
  if(worldResourcePreview->header[4]!=2||worldResourcePreview->header[1]!=session||worldResourcePreview->header[2]!=ticket||
     (worldResourcePreview->barrierAdditions.empty()&&!worldResourcePreview->staticBarrierRemoval))return -1;
  const auto& f=worldResourcePreview->barrierAdditions;std::vector<SpatialStaticMutation> shapes;
  for(size_t i=0;i<f.size();i+=6){const float yaw=f[i+4];const Barrier b={0,f[i],f[i+1],f[i+2],f[i+3],yaw,float(std::cos(yaw)),float(std::sin(yaw)),uint8_t(f[i+5])};shapes.push_back(barrierMutation(b,fixedPassageRow(int(i/6),worldResourcePreview->fixedGateCount)?2:3));}
  std::array<double,8> translation{};const int result=spatialIntentRevalidateBarrierAddition(session,ticket,shapes.data(),int(shapes.size()),translation);
  if(result!=1){if(result!=-1)worldResourcePreview.reset();return result;}
  std::array<double,6> identity{};if(spatialIntentWorldProposalSnapshot(identity)!=1){worldResourcePreview.reset();return -2;}
  auto& h=worldResourcePreview->header;h[2]=identity[1];h[3]=identity[3];return 1;
}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_revalidate_barriers(double session,double ticket){return revalidateBarrierResources(session,ticket,false);}
EMSCRIPTEN_KEEPALIVE int spatial_world_gate_addition_revalidate(double session,double ticket){return revalidateBarrierResources(session,ticket,true);}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_resource_version(){return 1;}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_resource_snapshot(double session,double ticket){
  if(!worldResourcePreview)return 0;
  const auto& h=worldResourcePreview->header;
  if(h[1]!=session||h[2]!=ticket||worldResourcePreview->addition&&!preparedNavigationCurrent(*worldResourcePreview->addition)||worldResourcePreview->propChange&&!preparedNavigationCurrent(*worldResourcePreview->propChange)||worldResourcePreview->terrainChange&&!preparedNavigationCurrent(worldResourcePreview->terrainChange->navigation))return -1;
  std::array<double,6> identity{};
  if(spatialIntentWorldProposalSnapshot(identity)!=1||identity[0]!=session||identity[1]!=ticket||identity[3]!=h[3]||identity[5]!=h[4]||
     h[6]!=double(terrainInputRevision)||h[7]!=double(overlayRevision)||h[8]!=double(residencyRevision))return -1;
  return 1;
}
EMSCRIPTEN_KEEPALIVE const double* spatial_world_proposal_resource_header_ptr(){return worldResourcePreview?worldResourcePreview->header.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_center_owner(double session,double ticket){
  return spatial_world_proposal_resource_snapshot(session,ticket)==1?worldResourcePreview->workCenter:0;
}
EMSCRIPTEN_KEEPALIVE const int32_t* spatial_world_proposal_resource_changes_ptr(){return worldResourcePreview?worldResourcePreview->changes.data():nullptr;}
extern "C++" {
std::pair<void*,size_t> worldResourceBuffer(WorldResourcePreview* owner,int index,int field){
  if(!owner||index<0||size_t(index)*3+2>=owner->changes.size())return {nullptr,0};
  const auto& rows=owner->changes;const size_t at=size_t(index)*3;
  if(rows[at]!=1)return {nullptr,0};
  const auto found=owner->chunks.find({rows[at+1],rows[at+2]});if(found==owner->chunks.end())return {nullptr,0};
  auto& d=found->second;
  switch(field){
    case 0:return {d.heights.data(),d.heights.size()*sizeof(float)};
    case 1:return {d.colors.data(),d.colors.size()*sizeof(float)};
    case 2:return {d.groundMask.data(),d.groundMask.size()};
    case 3:return {d.water.data(),d.water.size()};
    case 4:return {d.waterLevels.data(),d.waterLevels.size()*sizeof(float)};
    case 5:return {d.waterTriangles.data(),d.waterTriangles.size()*sizeof(float)};
    case 6:return {d.props.data(),d.props.size()*sizeof(Prop)};
  }
  return {nullptr,0};
}
}
EMSCRIPTEN_KEEPALIVE void* spatial_world_proposal_resource_buffer_ptr(int index,int field){return worldResourceBuffer(worldResourcePreview.get(),index,field).first;}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_resource_buffer_bytes(int index,int field){return int(worldResourceBuffer(worldResourcePreview.get(),index,field).second);}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_resource_release(double session,double ticket){
  if(!worldResourcePreview||worldResourcePreview->header[1]!=session||worldResourcePreview->header[2]!=ticket)return 0;
  worldResourcePreview.reset();return 1;
}
EMSCRIPTEN_KEEPALIVE int spatial_world_resource_prepared_snapshot(double session,double ticket){
  if(spatial_world_resource_snapshot()!=1)return -1;
  const auto& p=*worldResourcePublication;if(p.header[1]!=session||p.header[2]!=ticket)return -1;
  return p.prepared?1:0;
}
EMSCRIPTEN_KEEPALIVE void* spatial_world_resource_buffer_ptr(int index,int field){return worldResourceBuffer(worldResourcePublication?worldResourcePublication->prepared.get():nullptr,index,field).first;}
EMSCRIPTEN_KEEPALIVE int spatial_world_resource_buffer_bytes(int index,int field){return int(worldResourceBuffer(worldResourcePublication?worldResourcePublication->prepared.get():nullptr,index,field).second);}
int commitWorldProposal(double session,double ticket,double sequence,double time,double clockSequence,bool stopBound,double preparedTicket,bool barrierBound=false,bool gateBound=false,bool removalBound=false,WorldResourcePreview::Collapse collapse=WorldResourcePreview::Collapse::None,double wall=0){
  const bool hasPrepared=worldResourcePreview&&worldResourcePreview->header[1]==session&&worldResourcePreview->header[2]==ticket;
  if(removalBound&&(!hasPrepared||!worldResourcePreview->gateRemoval)||hasPrepared&&worldResourcePreview->gateRemoval&&!removalBound)return -1;
  if(gateBound&&(!hasPrepared||!worldResourcePreview->gateAddition)||hasPrepared&&worldResourcePreview->gateAddition&&!gateBound)return -1;
  const auto preparedCollapse=hasPrepared?worldResourcePreview->collapse:WorldResourcePreview::Collapse::None;
  if(collapse!=preparedCollapse)return -1;
  if(collapse!=WorldResourcePreview::Collapse::None){
    const auto& h=worldResourcePreview->header;
    if(h[6]!=double(terrainInputRevision)||h[7]!=double(overlayRevision)||h[8]!=double(residencyRevision))return -2;
  }else if(hasPrepared&&spatial_world_proposal_resource_snapshot(session,ticket)!=1)return -2;
  struct ApplyingGuard {WorldResourcePreview* previous;~ApplyingGuard(){worldResourcePreviewApplying=previous;}} applyingGuard{worldResourcePreviewApplying};
  // The legacy restoration without native bodies has different halo/revision
  // semantics. Keep its canonical path until that owner uses protected commits.
  const bool villagePrepared=hasPrepared&&worldResourcePreview->header[4]==spatialVillageFoundationKind&&worldResourcePreview->terrainChange;
  const bool installingPrepared=hasPrepared&&(villagePrepared||worldResourcePreview->workCenter||worldResourcePreview->header[4]==6||worldResourcePreview->header[4]==8||worldResourcePreview->header[4]==9&&spatialIntentPropsProtected()||worldResourcePreview->header[4]==10&&spatialIntentTerrainProtected());
  worldResourcePreviewApplying=installingPrepared?worldResourcePreview.get():nullptr;
  std::array<double,5> stopBinding{},barrierBinding{};SpatialWorldProposalInput input;
  const int valid=collapse==WorldResourcePreview::Collapse::Center?takeCenterRuin(session,ticket,time,input):
    collapse==WorldResourcePreview::Collapse::SolidWall?takeSolidWallRuin(session,ticket,wall,time,input):
    collapse==WorldResourcePreview::Collapse::WorkdayShield?takeWorkdayShieldExpiry(session,ticket,time,input):
    (gateBound||removalBound)?1:
    barrierBound?spatialIntentTakeBarrierAddition(session,ticket,sequence,time,clockSequence,preparedTicket,input,barrierBinding):
    stopBound?spatialIntentTakeWorkerRouteStop(session,ticket,sequence,time,clockSequence,preparedTicket,input,stopBinding):
    spatialIntentTakeWorld(session,ticket,sequence,time,clockSequence,input);

  if(valid!=1)return valid;
  if(input.kind==spatialVillageFoundationKind&&!villagePrepared)return -2;
  if(input.kind==3&&!input.integers.empty()&&(!hasPrepared||worldResourcePreview->workCenter!=input.integers[0]))return -2;
  if(!input.shieldCrops.empty()&&!spatialIntentCaptureShieldCropStops(input.shieldCrops))return -2;
  worldProposalResult.clear();
  if(!stopBound&&(input.kind==12||input.kind==24||input.kind==25))stopBinding={1,ticket,time,ticket,time};
  std::map<std::pair<int,int>,int> resources;
  struct ResourceGuard {
    std::map<std::pair<int,int>,int>* previous;
    explicit ResourceGuard(std::map<std::pair<int,int>,int>& target):previous(worldResourceCapture){worldResourceCapture=&target;}
    ~ResourceGuard(){worldResourceCapture=previous;}
  } recording(resources);
  const int result=removalBound?spatialIntentCommitGateRemoval(session,ticket,sequence,time,clockSequence,preparedTicket,input,barrierBinding,applyWorldProposalInput):gateBound?spatialIntentCommitGateAddition(session,ticket,sequence,time,clockSequence,preparedTicket,nextBarrierId,input,barrierBinding,applyWorldProposalInput):applyWorldProposalInput(input);

  if(!input.shieldCrops.empty())spatialIntentCompleteShieldCropStops(
    result!=1?0:input.kind==4?input.integers[0]:worldProposalResult.size()==1?worldProposalResult.front():0);
  if((gateBound||removalBound)&&result!=1)return result;
  if(result==1&&(removalBound||hasPrepared&&worldResourcePreview->staticBarrierRemoval))
    worldProposalResult.assign(input.integers.begin(),input.integers.end());
  if(result==1){
    if(input.kind==4&&hasPrepared)worldProposalResult.push_back(input.integers[0]);
    if(input.kind==6||input.kind==11)recordWorldResourceChunk(worldProposalResult[0],worldProposalResult[1]);
    if(input.kind==7)for(size_t i=0;i<worldProposalResult.size();i+=2)
      resources.insert_or_assign({worldProposalResult[i],worldProposalResult[i+1]},2);
    if(!worldResourcePublication)worldResourcePublication=new WorldResourcePublication();
    auto& publication=*worldResourcePublication;publication.changes.clear();
    for(const auto& [point,operation]:resources)publication.changes.insert(publication.changes.end(),{operation,point.first,point.second});
    publication.header={1,session,ticket,time,double(input.kind),double(resources.size()),
      double(terrainInputRevision),double(overlayRevision),double(residencyRevision)};
    publication.prepared.reset();
    if(hasPrepared&&(installingPrepared||input.kind==11)&&worldResourcePreview->changes==publication.changes)publication.prepared=worldResourcePreview;
    publication.stopBinding=stopBinding;publication.barrierBinding=barrierBinding;publication.stopSource.fill(0);
    if(input.kind==12||input.kind==24||input.kind==25){
      const auto& ids=input.integers;const auto id=[&](int offset){return uint64_t(uint32_t(ids[offset]))|(uint64_t(uint32_t(ids[offset+1]))<<32);};
      const bool carryFlight=input.kind==25&&input.mode==spatialCarryFlightStopMode;
      publication.stopSource={carryFlight?2.:1.,double(id(0)),double(id(2)),double(uint32_t(ids[4])),double(uint32_t(ids[5])),double(id(6)),
        carryFlight?double(id(8)):0.,carryFlight?double(id(10)):0.};
    }
    publication.valid=true;
  }
  return result==1?1:-6;
}
EMSCRIPTEN_KEEPALIVE int spatial_center_ruin_consume(double session,double ticket,double end){
 return commitWorldProposal(session,ticket,0,end,0,false,0,false,false,false,WorldResourcePreview::Collapse::Center);
}
EMSCRIPTEN_KEEPALIVE int spatial_solid_wall_ruin_consume(double session,double ticket,double wall,double end){
 return commitWorldProposal(session,ticket,0,end,0,false,0,false,false,false,WorldResourcePreview::Collapse::SolidWall,wall);
}
EMSCRIPTEN_KEEPALIVE int spatial_solid_wall_ruin_batch_consume(double session,double ticket,double wall,double end){
  if(!worldResourcePreview||worldResourcePreview->collapse!=WorldResourcePreview::Collapse::SolidWallBatch||
     worldResourcePreview->header[1]!=session||worldResourcePreview->header[2]!=ticket)return -1;
  int32_t proxy=0;
  const int valid=takeSolidWallRuinBatchStep(session,ticket,wall,end,proxy);
  if(valid!=1)return valid;
  const SpatialWorldProposalInput input{2,1,{},{proxy},{},true};
  if(applyWorldProposalInput(input)!=1)return -6;
  worldProposalResult.clear();
  const int completed=finishSolidWallRuinBatchStep(worldProposalResult);
  if(completed==1)spatialRecordMotionResourceBoundary(session,ticket,end,2);
  return completed;
}
EMSCRIPTEN_KEEPALIVE int spatial_solid_wall_shield_expiry_consume(double session,double ticket,double end){
  if(!worldResourcePreview||worldResourcePreview->collapse!=WorldResourcePreview::Collapse::SolidWallBatch||
     worldResourcePreview->header[1]!=session||worldResourcePreview->header[2]!=ticket)return -1;
  SpatialWorldProposalInput input;
  std::vector<int32_t> owners;
  const int valid=takeSolidWallShieldExpiry(session,ticket,end,input,owners);
  if(valid!=1)return valid;
  if(applyWorldProposalInput(input)!=1)return -6;
  worldProposalResult=std::move(owners);
  spatialRecordMotionResourceBoundary(session,ticket,end,2);
  return 1;
}

static int publishReservedShieldExpiry(int status){
  if(status!=1)return status;
  std::array<double,6> id{};
  if(spatialIntentWorldProposalSnapshot(id)!=1)return -2;
  WorldResourcePreview preview;
  preview.collapse=WorldResourcePreview::Collapse::WorkdayShield;
  preview.header={1,id[0],id[1],id[3],4,0,double(terrainInputRevision),double(overlayRevision),double(residencyRevision)};
  worldResourcePreview=std::make_shared<WorldResourcePreview>(std::move(preview));
  return 1;
}
EMSCRIPTEN_KEEPALIVE int spatial_workday_shield_expiry_stage(int polygon,double x,double z,double radius,
    double actor,double body,double cycle,double end,double village,double homeX,double homeZ,double rate){
  const auto it=polygonIndex().byId.find(polygon);
  if(it==polygonIndex().byId.end()||it->second.passMask!=1)return -2;
  const SpatialWorldProposalInput input{4,0,{}, {polygon},{},true};
  const int status=stageWorkdayShieldExpiry(input,polygonMutation(it->second),{polygon,x,z,radius},actor,body,cycle,end,village,homeX,homeZ,rate);
  return publishReservedShieldExpiry(status);
}
EMSCRIPTEN_KEEPALIVE int spatial_protected_strike_shield_expiry_stage(int polygon,double x,double z,double radius,
    double actor,double body,double assignment,double strikeTicket,double attack,double end){
  const auto it=polygonIndex().byId.find(polygon);
  if(it==polygonIndex().byId.end()||it->second.passMask!=1)return -2;
  const SpatialWorldProposalInput input{4,0,{}, {polygon},{},true};
  const int status=stageProtectedStrikeShieldExpiry(input,polygonMutation(it->second),{polygon,x,z,radius},actor,body,assignment,strikeTicket,attack,end);
  return publishReservedShieldExpiry(status);
}
EMSCRIPTEN_KEEPALIVE int spatial_guardian_shield_expiry_stage(int polygon,double x,double z,double radius,
    double actor,double body,double revocation,double end){
  const auto it=polygonIndex().byId.find(polygon);
  if(it==polygonIndex().byId.end()||it->second.passMask!=1)return -2;
  const SpatialWorldProposalInput input{4,0,{}, {polygon},{},true};
  return publishReservedShieldExpiry(stageGuardianShieldExpiry(input,polygonMutation(it->second),
    {polygon,x,z,radius},actor,body,revocation,end));
}
EMSCRIPTEN_KEEPALIVE int spatial_workday_shield_expiry_consume(double session,double ticket,double end){
  return commitWorldProposal(session,ticket,0,end,0,false,0,false,false,false,WorldResourcePreview::Collapse::WorkdayShield);
}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_commit(double session,double ticket,double sequence,double time,double clockSequence){return commitWorldProposal(session,ticket,sequence,time,clockSequence,false,0);}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_stop_commit_bound(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket){return commitWorldProposal(session,ticket,sequence,time,clockSequence,true,preparedTicket);}
EMSCRIPTEN_KEEPALIVE int spatial_world_proposal_barriers_commit_bound(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket){return commitWorldProposal(session,ticket,sequence,time,clockSequence,false,preparedTicket,true);}
EMSCRIPTEN_KEEPALIVE int spatial_world_gate_addition_commit_bound(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket){return commitWorldProposal(session,ticket,sequence,time,clockSequence,false,preparedTicket,true,true);}
EMSCRIPTEN_KEEPALIVE int spatial_world_gate_removal_commit_bound(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket){return commitWorldProposal(session,ticket,sequence,time,clockSequence,false,preparedTicket,true,false,true);}
EMSCRIPTEN_KEEPALIVE const double* spatial_world_barrier_binding_ptr(){
  if(spatial_world_resource_snapshot()!=1)return nullptr;const auto& p=*worldResourcePublication;
  return p.header[4]==2&&p.header[5]==0&&p.barrierBinding[0]==1&&p.barrierBinding[3]==p.header[2]&&p.barrierBinding[4]==p.header[3]?p.barrierBinding.data():nullptr;
}
// One receipt on the existing last committed world publication, not a history
// of permissions. The authority attests the prepared/current frontier pair.
EMSCRIPTEN_KEEPALIVE const double* spatial_world_stop_binding_ptr(){
  if(spatial_world_resource_snapshot()!=1)return nullptr;
  const auto& p=*worldResourcePublication;const auto kind=p.header[4];
  if(kind!=12&&kind!=24&&kind!=25)return nullptr;
  return p.stopBinding[0]==1&&p.stopBinding[3]==p.header[2]&&p.stopBinding[4]==p.header[3]?p.stopBinding.data():nullptr;
}
// Selected source on the same last committed publication. A dependency stopped
// by its held-disc closure cannot impersonate the source instruction's actor.
EMSCRIPTEN_KEEPALIVE const double* spatial_world_stop_source_ptr(){
  if(!spatial_world_stop_binding_ptr()||!worldResourcePublication->stopSource[0])return nullptr;
  return worldResourcePublication->stopSource.data();
}
int spatial_walkable(int x,int z){return walkable(x,z);}
int spatial_edge(int x,int z,int nx,int nz){return std::abs(x-nx)+std::abs(z-nz)==1&&edge(x,z,nx,nz);}
// A short continuous connector from an actor to the discrete graph (or back).
// The same terrain, prop and barrier predicates used to rasterize navigation
// validate the actual swept segment. Longer routes belong to the sector graph.
int spatial_local_clear_except(float x,float z,float nx,float nz,int ignore0,int ignore1,int ignore2,int ignore3){
  if(!navReady||!std::isfinite(x)||!std::isfinite(z)||!std::isfinite(nx)||!std::isfinite(nz))return 0;
  const int ignored[]={ignore0,ignore1,ignore2,ignore3};
  const double distance=std::hypot(double(nx)-x,double(nz)-z);
  if(distance>1.5)return 0;
  if(!wallSegmentClear(x,z,nx,nz,ignored,4))return 0;
  const int steps=std::max(1,int(std::ceil(distance/.2)));
  for(int i=0;i<=steps;i++){
    const double t=double(i)/steps,px=x+(nx-x)*t,pz=z+(nz-z)*t;
    const int cx=int(std::floor((px+24)/side)),cz=int(std::floor((pz+24)/side));
    if(!rasterAt(int(std::round(px)),int(std::round(pz)))||
       !terrainValid(px,pz,radiusNow,workerNow)||residentPropBlocked(px,pz,cx,cz)||
       !barrierClear(px,pz,ignored,4))return 0;
  }
  return 1;
}
int spatial_local_clear(float x,float z,float nx,float nz){
  return spatial_local_clear_except(x,z,nx,nz,0,0,0,0);
}
// Read-only local physical query for a hypothetical wall stroke or gate.
// Existing barriers named in the removal buffer are ignored and proposed
// barriers are tested without changing occupancy, sectors or graph revisions.
// -1 means the query is unavailable and the caller must use its full proof.
std::vector<int32_t> overlayRemovedProps;
constexpr int overlayPolygonStride=2+maxPolygonVertices*2;
std::vector<float> overlayPolygonInput;
float* spatial_overlay_polygon_ptr(int count){
  if(count<0||count>32)return nullptr;
  overlayPolygonInput.resize(size_t(count)*overlayPolygonStride);
  return overlayPolygonInput.data();
}
bool prepareOverlayPolygons(int count,std::vector<PolygonObstacle>& polygons){
  if(count<0||count>32||overlayPolygonInput.size()<size_t(count)*overlayPolygonStride)
    return false;
  polygons.clear();polygons.reserve(count);
  for(int i=0;i<count;i++){
    const float* input=overlayPolygonInput.data()+i*overlayPolygonStride;
    if(!std::isfinite(input[0])||!std::isfinite(input[1]))return false;
    const int vertices=int(input[0]),mask=int(input[1]);
    if(
       vertices<3||vertices>maxPolygonVertices||input[0]!=vertices||
       mask<0||mask>3||input[1]!=mask)return false;
    PolygonObstacle polygon{};
    polygon.passMask=uint8_t(mask);
    polygon.minX=polygon.minZ=std::numeric_limits<float>::infinity();
    polygon.maxX=polygon.maxZ=-std::numeric_limits<float>::infinity();
    polygon.xy.reserve(size_t(vertices)*2);
    for(int j=0;j<vertices;j++){
      const float x=input[2+j*2],z=input[3+j*2];
      if(!std::isfinite(x)||!std::isfinite(z))return false;
      polygon.xy.push_back(x);polygon.xy.push_back(z);
      polygon.minX=std::min(polygon.minX,x);
      polygon.minZ=std::min(polygon.minZ,z);
      polygon.maxX=std::max(polygon.maxX,x);
      polygon.maxZ=std::max(polygon.maxZ,z);
    }
    polygons.push_back(std::move(polygon));
  }
  return true;
}
int32_t* spatial_overlay_prop_ptr(int count){
  if(count<0||count>128)return nullptr;
  overlayRemovedProps.resize(size_t(count)*3);
  return overlayRemovedProps.data();
}
bool overlayPropBlocked(double x,double z,int cx,int cz,int propCount){
  if(!propCount)return residentPropBlocked(x,z,cx,cz);
  const auto& resident=residentSolidProps();
  const auto found=resident.find(chunkKey(cx,cz));
  if(found==resident.end())return true;
  for(const Prop& p:found->second){
    bool removed=false;
    for(int i=0;i<propCount;i++)if(p.group==overlayRemovedProps[i*3]&&
       p.gx==overlayRemovedProps[i*3+1]&&p.gz==overlayRemovedProps[i*3+2]){
      removed=true;break;
    }
    if(removed)continue;
    const double dx=p.x-x,dz=p.z-z,r=p.radius+radiusNow;
    if(dx*dx+dz*dz<r*r)return true;
  }
  return false;
}
bool prepareOverlayBarriers(int addCount,std::array<Barrier,128>& proposed){
  for(int i=0;i<addCount;i++){
    const float* b=barrierBatch.data()+i*6;
    if(!std::isfinite(b[0])||!std::isfinite(b[1])||!std::isfinite(b[2])||
       !std::isfinite(b[3])||!std::isfinite(b[4])||!std::isfinite(b[5])||
       b[2]<=0||b[3]<=0||b[5]<0||b[5]>3||std::floor(b[5])!=b[5])return false;
    proposed[i]={0,b[0],b[1],b[2],b[3],b[4],float(std::cos(b[4])),
      float(std::sin(b[4])),uint8_t(b[5])};
  }
  return true;
}
using OverlayBarrierBuckets=std::unordered_map<uint64_t,std::vector<int>>;
static OverlayBarrierBuckets indexOverlayBarriers(const std::array<Barrier,128>& proposed,int count){
  OverlayBarrierBuckets buckets;
  buckets.reserve(size_t(count)*3);
  for(int i=0;i<count;i++){
    const Barrier& barrier=proposed[i];
    const float extentX=barrierExtentX(barrier),extentZ=barrierExtentZ(barrier);
    const int minX=int(std::floor((barrier.x-extentX-maxIndexedRadius)/barrierBucketWidth));
    const int maxX=int(std::floor((barrier.x+extentX+maxIndexedRadius)/barrierBucketWidth));
    const int minZ=int(std::floor((barrier.z-extentZ-maxIndexedRadius)/barrierBucketWidth));
    const int maxZ=int(std::floor((barrier.z+extentZ+maxIndexedRadius)/barrierBucketWidth));
    for(int bz=minZ;bz<=maxZ;bz++)for(int bx=minX;bx<=maxX;bx++)
      buckets[barrierKey(bx,bz)].push_back(i);
  }
  return buckets;
}
int overlaySegmentClear(float x,float z,float nx,float nz,int removeCount,int addCount,
  int propCount,const std::array<Barrier,128>& proposed,
  const std::vector<PolygonObstacle>& overlayPolygons,
  const OverlayBarrierBuckets& proposedBuckets){
  if(!std::isfinite(x)||!std::isfinite(z)||!std::isfinite(nx)||!std::isfinite(nz))return -1;
  const double distance=std::hypot(double(nx)-x,double(nz)-z);
  if(distance>32)return -1;
  const int segments=std::max(1,int(std::ceil(distance/1.25)));
  const uint8_t profileBit=workerNow?1:2;
  for(int segment=0;segment<segments;segment++){
    const double ax=x+(nx-x)*double(segment)/segments,
      az=z+(nz-z)*double(segment)/segments;
    const double bx=x+(nx-x)*double(segment+1)/segments,
      bz=z+(nz-z)*double(segment+1)/segments;
    const int steps=std::max(1,int(std::ceil(std::hypot(bx-ax,bz-az)/.2)));
    for(int i=0;i<=steps;i++){
      const double t=double(i)/steps,px=ax+(bx-ax)*t,pz=az+(bz-az)*t;
      const int cx=int(std::floor((px+24)/side)),cz=int(std::floor((pz+24)/side));
      if(!rasterAt(int(std::round(px)),int(std::round(pz))))return -1;
      if(!terrainValid(px,pz,radiusNow,workerNow)||overlayPropBlocked(px,pz,cx,cz,propCount)||
         !barrierClear(px,pz,barrierRemovalIds.data(),removeCount))return 0;
      for(const auto& polygon:overlayPolygons)
        if(polygonBlocks(polygon,px,pz,profileBit))return 0;
      const int bucketX=int(std::floor(px/barrierBucketWidth));
      const int bucketZ=int(std::floor(pz/barrierBucketWidth));
      if(const auto candidates=proposedBuckets.find(barrierKey(bucketX,bucketZ));
         candidates!=proposedBuckets.end())
        for(const int j:candidates->second){
          const Barrier& b=proposed[j];
          if(b.passMask&profileBit)continue;
          const double dx=px-b.x,dz=pz-b.z;
          if(std::abs(dx*b.c-dz*b.s)<b.halfX+radiusNow&&
             std::abs(dx*b.s+dz*b.c)<b.halfZ+radiusNow)return 0;
        }
    }
  }
  return 1;
}
int spatial_overlay_local_clear(float x,float z,float nx,float nz,int removeCount,int addCount,
  int propCount,int polygonCount){
  if(!navReady||removeCount<0||removeCount>4||addCount<0||addCount>128||
     propCount<0||propCount>128||overlayRemovedProps.size()<size_t(propCount)*3||
     barrierRemovalIds.size()<size_t(removeCount)||barrierBatch.size()<size_t(addCount)*6)
    return -1;
  for(int i=0;i<removeCount;i++)if(!barrierIndex().byId.count(barrierRemovalIds[i]))return -1;
  std::array<Barrier,128> proposed;
  std::vector<PolygonObstacle> polygons;
  if(!prepareOverlayBarriers(addCount,proposed)||
     !prepareOverlayPolygons(polygonCount,polygons))return -1;
  const auto buckets=indexOverlayBarriers(proposed,addCount);
  return overlaySegmentClear(x,z,nx,nz,removeCount,addCount,propCount,
    proposed,polygons,buckets);
}
// Positive-only reachability proof for several worker witnesses of one
// village. The confirmed sector graph and barrier index are never modified.
// An unresolved target remains -1 (unknown), including a bounded search that
// exhausts its local window; callers must never interpret it as blocked.
std::vector<float> overlayReachInput;
std::vector<float> overlayReachPortals;
std::vector<int32_t> overlayReachOutput;
std::vector<float> overlayReachCosts;
float* spatial_overlay_reach_input_ptr(int count){
  if(count<1||count>256)return nullptr;
  overlayReachInput.resize(size_t(count)*2);
  return overlayReachInput.data();
}
int32_t* spatial_overlay_reach_result_ptr(){return overlayReachOutput.data();}
float* spatial_overlay_reach_cost_ptr(){return overlayReachCosts.data();}
float* spatial_overlay_reach_portal_ptr(int count){
  if(count<0||count>128)return nullptr;
  overlayReachPortals.resize(size_t(count)*4);
  return overlayReachPortals.data();
}
int spatial_overlay_reach_batch(float x,float z,int count,int removeCount,
  int addCount,int propCount,int portalCount,int reverse,int margin,int polygonCount,
  int recordCost){
  if(!navReady||!std::isfinite(x)||!std::isfinite(z)||count<1||count>256||
     overlayReachInput.size()<size_t(count)*2||removeCount<0||removeCount>4||
     addCount<0||addCount>128||propCount<0||propCount>128||
     portalCount<0||portalCount>128||
     overlayReachPortals.size()<size_t(portalCount)*4||
     (reverse!=0&&reverse!=1)||(recordCost!=0&&recordCost!=1)||
     margin<0||margin>48)
    return -1;
  std::array<Barrier,128> proposed;
  std::vector<PolygonObstacle> polygons;
  if(barrierRemovalIds.size()<size_t(removeCount)||
     barrierBatch.size()<size_t(addCount)*6||
     overlayRemovedProps.size()<size_t(propCount)*3||
     !prepareOverlayBarriers(addCount,proposed)||
     !prepareOverlayPolygons(polygonCount,polygons))return -1;
  for(int i=0;i<removeCount;i++)if(!barrierIndex().byId.count(barrierRemovalIds[i]))return -1;
  const auto buckets=indexOverlayBarriers(proposed,addCount);
  std::array<Barrier,128> removed;
  for(int i=0;i<removeCount;i++)removed[i]=barrierIndex().byId.at(barrierRemovalIds[i]);
  const auto removedBuckets=indexOverlayBarriers(removed,removeCount);
  std::vector<Prop> removedFootprints;
  if(propCount){
    for(const auto& [key,props]:residentSolidProps())for(const Prop& prop:props)
      for(int i=0;i<propCount;i++)if(prop.group==overlayRemovedProps[i*3]&&
        prop.gx==overlayRemovedProps[i*3+1]&&prop.gz==overlayRemovedProps[i*3+2]){
        removedFootprints.push_back(prop);break;
      }
  }
  const auto probe=[&](float ax,float az,float bx,float bz){
    return overlaySegmentClear(ax,az,bx,bz,removeCount,addCount,propCount,
      proposed,polygons,buckets);
  };
  const auto gridEdge=[&](int ax,int az,int bx,int bz){
    const auto nearby=[&](const OverlayBarrierBuckets& index,int px,int pz){
      return index.count(barrierKey(int(std::floor(double(px)/barrierBucketWidth)),
        int(std::floor(double(pz)/barrierBucketWidth))))!=0;
    };
    // A removed wall changes only edges near its former swept footprint.
    // The bucket padding covers the largest physical profile and a grid edge.
    bool changed=nearby(removedBuckets,ax,az)||nearby(removedBuckets,bx,bz)||
      nearby(buckets,ax,az)||nearby(buckets,bx,bz);
    if(!changed)for(const auto& polygon:polygons)
      if(std::max(ax,bx)>=polygon.minX-radiusNow&&
         std::min(ax,bx)<=polygon.maxX+radiusNow&&
         std::max(az,bz)>=polygon.minZ-radiusNow&&
         std::min(az,bz)<=polygon.maxZ+radiusNow){changed=true;break;}
    if(!changed)for(const Prop& prop:removedFootprints){
      const double reach=prop.radius+radiusNow+2;
      if(std::hypot(double(ax)-prop.x,double(az)-prop.z)<reach||
         std::hypot(double(bx)-prop.x,double(bz)-prop.z)<reach){changed=true;break;}
    }
    if(!changed)return lazy_grid_edge(ax,az,bx,bz);
    return probe(float(ax),float(az),float(bx),float(bz));
  };
  overlayReachOutput.assign(size_t(count),-1);
  if(recordCost)overlayReachCosts.assign(size_t(count),-1.f);
  double minX=x,maxX=x,minZ=z,maxZ=z;
  for(int i=0;i<count;i++){
    const float tx=overlayReachInput[i*2],tz=overlayReachInput[i*2+1];
    if(!std::isfinite(tx)||!std::isfinite(tz))return -1;
    minX=std::min(minX,double(tx));maxX=std::max(maxX,double(tx));
    minZ=std::min(minZ,double(tz));maxZ=std::max(maxZ,double(tz));
  }
  const int loX=int(std::floor(minX))-margin,hiX=int(std::ceil(maxX))+margin;
  const int loZ=int(std::floor(minZ))-margin,hiZ=int(std::ceil(maxZ))+margin;
  const int width=hiX-loX+1,height=hiZ-loZ+1;
  if(width<1||height<1||width>256||height>256||
     uint64_t(width)*height>65536)return -1;
  const auto index=[&](int px,int pz){return (pz-loZ)*width+px-loX;};
  std::unordered_map<int,std::vector<int>> targetsByCell;
  for(int i=0;i<count;i++){
    const float tx=overlayReachInput[i*2],tz=overlayReachInput[i*2+1];
    for(int cz=int(std::floor(tz))-1;cz<=int(std::ceil(tz))+1;cz++)
      for(int cx=int(std::floor(tx))-1;cx<=int(std::ceil(tx))+1;cx++){
        if(cx<loX||cx>hiX||cz<loZ||cz>hiZ||
           std::hypot(double(cx)-tx,double(cz)-tz)>1.5)continue;
        targetsByCell[index(cx,cz)].push_back(i);
      }
  }
  struct Crossing {float fromX,fromZ,toX,toZ;};
  std::vector<Crossing> crossings;
  std::unordered_map<int,std::vector<int>> crossingsByCell;
  const int nativePortalCount=lazy_portal_count();
  for(int id=0;id<nativePortalCount+portalCount;id++)for(int direction=0;direction<2;direction++){
    float points[4];
    if(id<nativePortalCount){
      if(!lazy_portal_world_points(id*2+direction,points))continue;
    }else{
      const float* proposed=overlayReachPortals.data()+(id-nativePortalCount)*4;
      for(int j=0;j<4;j++)points[j]=proposed[j];
      if(direction){std::swap(points[0],points[2]);std::swap(points[1],points[3]);}
    }
    if(!std::isfinite(points[0])||!std::isfinite(points[1])||
       !std::isfinite(points[2])||!std::isfinite(points[3]))return -1;
    if(reverse){std::swap(points[0],points[2]);std::swap(points[1],points[3]);}
    const int crossing=int(crossings.size());
    crossings.push_back({points[0],points[1],points[2],points[3]});
    for(int cz=int(std::floor(points[1]))-1;cz<=int(std::ceil(points[1]))+1;cz++)
      for(int cx=int(std::floor(points[0]))-1;cx<=int(std::ceil(points[0]))+1;cx++){
        if(cx<loX||cx>hiX||cz<loZ||cz>hiZ||
           std::hypot(double(cx)-points[0],double(cz)-points[1])>1.5)continue;
        crossingsByCell[index(cx,cz)].push_back(crossing);
      }
  }
  std::vector<uint8_t> seen(size_t(width)*height,0);
  std::vector<float> reachCost;
  if(recordCost)reachCost.assign(size_t(width)*height,0.f);
  std::vector<int> queue;
  queue.reserve(std::min(width*height,8192));
  for(int cz=int(std::floor(z))-1;cz<=int(std::ceil(z))+1;cz++)
    for(int cx=int(std::floor(x))-1;cx<=int(std::ceil(x))+1;cx++){
      if(cx<loX||cx>hiX||cz<loZ||cz>hiZ||
         std::hypot(double(cx)-x,double(cz)-z)>1.5)continue;
      const int cell=index(cx,cz);
      if(seen[cell])continue;
      const int clear=reverse?
        probe(float(cx),float(cz),x,z):
        probe(x,z,float(cx),float(cz));
      if(clear==1){seen[cell]=1;
        if(recordCost)reachCost[cell]=std::hypot(float(cx)-x,float(cz)-z);
        queue.push_back(cell);}
    }
  int found=0;
  constexpr int dx[4]={1,-1,0,0},dz[4]={0,0,1,-1};
  for(size_t head=0;head<queue.size()&&head<50000&&found<count;head++){
    const int cell=queue[head],cx=loX+cell%width,cz=loZ+cell/width;
    if(const auto it=targetsByCell.find(cell);it!=targetsByCell.end())
      for(const int target:it->second){
        if(overlayReachOutput[target]==1)continue;
        const float tx=overlayReachInput[target*2],tz=overlayReachInput[target*2+1];
        const int clear=reverse?
          probe(tx,tz,float(cx),float(cz)):
          probe(float(cx),float(cz),tx,tz);
        if(clear==1){overlayReachOutput[target]=1;
          if(recordCost)overlayReachCosts[target]=reachCost[cell]+
            std::hypot(float(cx)-tx,float(cz)-tz);
          found++;}
      }
    if(const auto it=crossingsByCell.find(cell);it!=crossingsByCell.end())
      for(const int crossingId:it->second){
        const Crossing& crossing=crossings[crossingId];
        const int entry=reverse?
          probe(crossing.fromX,crossing.fromZ,float(cx),float(cz)):
          probe(float(cx),float(cz),crossing.fromX,crossing.fromZ);
        if(entry!=1)continue;
        const int through=reverse?
          probe(crossing.toX,crossing.toZ,crossing.fromX,crossing.fromZ):
          probe(crossing.fromX,crossing.fromZ,crossing.toX,crossing.toZ);
        if(through!=1)continue;
        for(int pz=int(std::floor(crossing.toZ))-1;pz<=int(std::ceil(crossing.toZ))+1;pz++)
          for(int px=int(std::floor(crossing.toX))-1;px<=int(std::ceil(crossing.toX))+1;px++){
            if(px<loX||px>hiX||pz<loZ||pz>hiZ||
               std::hypot(double(px)-crossing.toX,double(pz)-crossing.toZ)>1.5)continue;
            const int destination=index(px,pz);
            if(seen[destination])continue;
            const int exit=reverse?
              probe(float(px),float(pz),crossing.toX,crossing.toZ):
              probe(crossing.toX,crossing.toZ,float(px),float(pz));
            if(exit==1){seen[destination]=1;
              if(recordCost)reachCost[destination]=reachCost[cell]+
                std::hypot(float(cx)-crossing.fromX,float(cz)-crossing.fromZ)+
                std::hypot(crossing.fromX-crossing.toX,
                  crossing.fromZ-crossing.toZ)+
                std::hypot(float(px)-crossing.toX,float(pz)-crossing.toZ);
              queue.push_back(destination);}
          }
      }
    for(int d=0;d<4;d++){
      const int nx=cx+dx[d],nz=cz+dz[d];
      if(nx<loX||nx>hiX||nz<loZ||nz>hiZ)continue;
      const int next=index(nx,nz);
      if(seen[next])continue;
      const int clear=reverse?
        gridEdge(nx,nz,cx,cz):gridEdge(cx,cz,nx,nz);
      if(clear==1){seen[next]=1;
        if(recordCost)reachCost[next]=reachCost[cell]+1.f;
        queue.push_back(next);}
    }
  }
  return found;
}
extern "C++" {
#include "spatial-site.inl"
}
// Crop placement advice is separate from movement passability: a worker may
// cross an automatic gate, but a seed cannot be placed on that wall. -1 means
// the resident prop/terrain data is missing; callers must not claim no space.
int spatial_crop_placement_valid(float x,float z){
  return wild::spatial::diskAvailable(x,z,.4);
}
// One JS->WASM call classifies many actor/crop positions. Each output row is
// [unknown, component0..3]; -1 denotes an unused component slot. Keep every
// reachable anchor: a fractional position may straddle two components.
float* spatial_region_batch_input_ptr(int count){
  if(count<1||count>4096)return nullptr;
  regionBatchInput.resize(size_t(count)*2);
  return regionBatchInput.data();
}
int32_t* spatial_region_batch_output_ptr(){return regionBatchOutput.data();}
int spatial_region_batch(int count){
  if(count<1||count>4096||regionBatchInput.size()<size_t(count)*2)return 0;
  regionBatchOutput.assign(size_t(count)*5,-1);
  for(int i=0;i<count;i++){
    const float x=regionBatchInput[i*2],z=regionBatchInput[i*2+1];
    if(!std::isfinite(x)||!std::isfinite(z))return 0;
    const int xs[2]={int(std::floor(x)),int(std::ceil(x))};
    const int zs[2]={int(std::floor(z)),int(std::ceil(z))};
    int found=0;
    regionBatchOutput[i*5]=0;
    for(int xi=0;xi<2;xi++)for(int zi=0;zi<2;zi++){
      if((xi&&xs[xi]==xs[0])||(zi&&zs[zi]==zs[0]))continue;
      const int ax=xs[xi],az=zs[zi],component=lazy_component(ax,az);
      if(component==-1){regionBatchOutput[i*5]=1;continue;}
      if(component<0)continue;
      bool duplicate=false;
      for(int slot=0;slot<found;slot++)if(regionBatchOutput[i*5+1+slot]==component){duplicate=true;break;}
      if(duplicate||!spatial_local_clear(x,z,float(ax),float(az)))continue;
      regionBatchOutput[i*5+1+found++]=component;
    }
    std::sort(regionBatchOutput.begin()+i*5+1,regionBatchOutput.begin()+i*5+1+found);
  }
  return count;
}
int spatial_prop_blocked(float x,float z){return propBlocked(x,z);}
// Read-only exact clearance to the existing animal-solid object surfaces.
// The resident prop list includes a halo; barriers and polygons use the same
// indexed geometry as movement. Terrain/water is deliberately excluded, so a
// distant-object answer never certifies a natural-border join on its own.
float staticObjectClearance(float x,float z,float limit,int removeCount,
  int addCount,int propCount,const std::array<Barrier,128>* proposed){
  if(!std::isfinite(x)||!std::isfinite(z)||!std::isfinite(limit)||
     limit<=0||limit>8)return std::numeric_limits<float>::quiet_NaN();
  int cx=0,cz=0;
  if(!residentSample(x,z,&cx,&cz))return std::numeric_limits<float>::quiet_NaN();
  const auto props=residentSolidProps().find(chunkKey(cx,cz));
  if(props==residentSolidProps().end())return std::numeric_limits<float>::quiet_NaN();
  double best=double(limit)+1;
  for(const Prop& prop:props->second){
    bool removed=false;
    for(int i=0;i<propCount;i++)if(prop.group==overlayRemovedProps[i*3]&&
       prop.gx==overlayRemovedProps[i*3+1]&&
       prop.gz==overlayRemovedProps[i*3+2]){removed=true;break;}
    if(removed)continue;
    const double distance=std::max(0.0,std::hypot(double(x)-prop.x,
      double(z)-prop.z)-prop.radius);
    best=std::min(best,distance);
  }
  const int bx0=int(std::floor((x-limit)/barrierBucketWidth));
  const int bx1=int(std::floor((x+limit)/barrierBucketWidth));
  const int bz0=int(std::floor((z-limit)/barrierBucketWidth));
  const int bz1=int(std::floor((z+limit)/barrierBucketWidth));
  std::unordered_set<int> seenBarriers,seenPolygons;
  const auto& barriers=barrierIndex();
  for(int bz=bz0;bz<=bz1;bz++)for(int bx=bx0;bx<=bx1;bx++){
    const auto key=barrierKey(bx,bz);
    if(const auto bucket=barriers.buckets.find(key);bucket!=barriers.buckets.end())
      for(const int id:bucket->second){
        if(!seenBarriers.insert(id).second)continue;
        if(std::find(barrierRemovalIds.begin(),
          barrierRemovalIds.begin()+removeCount,id)!=
          barrierRemovalIds.begin()+removeCount)continue;
        const Barrier& solid=barriers.byId.at(id);
        if(solid.passMask&2)continue;
        const double dx=x-solid.x,dz=z-solid.z;
        const double u=dx*solid.c-dz*solid.s;
        const double v=dx*solid.s+dz*solid.c;
        best=std::min(best,std::hypot(std::max(0.0,std::abs(u)-solid.halfX),
          std::max(0.0,std::abs(v)-solid.halfZ)));
      }
    if(!polygonRegistry)continue;
    const auto& polygons=*polygonRegistry;
    if(const auto bucket=polygons.buckets.find(key);bucket!=polygons.buckets.end())
      for(const int id:bucket->second){
        if(!seenPolygons.insert(id).second)continue;
        const PolygonObstacle& solid=polygons.byId.at(id);
        if(solid.passMask&2||x<solid.minX-limit||x>solid.maxX+limit||
           z<solid.minZ-limit||z>solid.maxZ+limit)continue;
        bool inside=false;
        double nearest=std::numeric_limits<double>::infinity();
        const int count=int(solid.xy.size()/2);
        for(int i=0,j=count-1;i<count;j=i++){
          const double ax=solid.xy[i*2],az=solid.xy[i*2+1];
          const double ex=solid.xy[j*2],ez=solid.xy[j*2+1];
          if((az>z)!=(ez>z)&&x<(ex-ax)*(z-az)/(ez-az)+ax)inside=!inside;
          const double dx=ex-ax,dz=ez-az,length=dx*dx+dz*dz;
          const double t=length?std::clamp(((x-ax)*dx+(z-az)*dz)/length,0.0,1.0):0;
          nearest=std::min(nearest,std::hypot(x-ax-dx*t,z-az-dz*t));
        }
        best=std::min(best,inside?0.0:nearest);
      }
  }
  if(proposed)for(int i=0;i<addCount;i++){
    const Barrier& solid=(*proposed)[i];
    if(solid.passMask&2)continue;
    const double dx=x-solid.x,dz=z-solid.z;
    const double u=dx*solid.c-dz*solid.s;
    const double v=dx*solid.s+dz*solid.c;
    best=std::min(best,std::hypot(std::max(0.0,std::abs(u)-solid.halfX),
      std::max(0.0,std::abs(v)-solid.halfZ)));
  }
  return float(std::min(best,double(limit)+1));
}
float spatial_static_object_clearance(float x,float z,float limit){
  return staticObjectClearance(x,z,limit,0,0,0,nullptr);
}
float spatial_overlay_static_object_clearance(float x,float z,float limit,
  int removeCount,int addCount,int propCount){
  if(removeCount<0||removeCount>4||addCount<0||addCount>128||
     propCount<0||propCount>128||barrierRemovalIds.size()<size_t(removeCount)||
     barrierBatch.size()<size_t(addCount)*6||
     overlayRemovedProps.size()<size_t(propCount)*3)
    return std::numeric_limits<float>::quiet_NaN();
  for(int i=0;i<removeCount;i++)if(!barrierIndex().byId.count(barrierRemovalIds[i]))
    return std::numeric_limits<float>::quiet_NaN();
  std::array<Barrier,128> proposed;
  if(!prepareOverlayBarriers(addCount,proposed))
    return std::numeric_limits<float>::quiet_NaN();
  return staticObjectClearance(x,z,limit,removeCount,addCount,propCount,&proposed);
}
std::vector<int32_t> overlayCutFaces;
std::vector<uint8_t> overlayCutResults;
int32_t* spatial_overlay_cut_face_ptr(int count){
  if(count<1||count>4096)return nullptr;
  overlayCutFaces.resize(size_t(count)*4);
  return overlayCutFaces.data();
}
uint8_t* spatial_overlay_cut_result_ptr(){return overlayCutResults.data();}
int spatial_overlay_cut_solid_faces(int count,int removeCount,int addCount,
  int propCount,float radius){
  if(count<1||count>4096||overlayCutFaces.size()<size_t(count)*4||
     removeCount<0||removeCount>4||addCount<0||addCount>128||
     propCount<0||propCount>128||barrierRemovalIds.size()<size_t(removeCount)||
     barrierBatch.size()<size_t(addCount)*6||
     overlayRemovedProps.size()<size_t(propCount)*3||
     !(radius>.0001f)||radius+1>8||!std::isfinite(radius))return -1;
  for(int i=0;i<removeCount;i++)if(!barrierIndex().byId.count(barrierRemovalIds[i]))
    return -1;
  std::array<Barrier,128> proposed;
  if(!prepareOverlayBarriers(addCount,proposed))return -1;
  overlayCutResults.assign(size_t(count),0);
  const float safe=radius-.0001f;
  for(int face=0;face<count;face++){
    const int32_t* edge=overlayCutFaces.data()+face*4;
    const int x=edge[0],z=edge[1],nx=edge[2],nz=edge[3];
    if(std::abs(x-nx)+std::abs(z-nz)!=1)return -1;
    const float middleX=(x+nx)*.5f,middleZ=(z+nz)*.5f;
    const float ax=x!=nx?middleX:middleX-.5f;
    const float az=x!=nx?middleZ-.5f:middleZ;
    const float bx=x!=nx?middleX:middleX+.5f;
    const float bz=x!=nx?middleZ+.5f:middleZ;
    const auto clearance=[&](float px,float pz){
      return staticObjectClearance(px,pz,radius+1,removeCount,addCount,
        propCount,&proposed);
    };
    const auto covered=[&](auto&& self,float px,float pz,float qx,float qz,
      float a,float b,int depth)->bool{
      if(!std::isfinite(a)||!std::isfinite(b)||a<0||b<0||
         a>=safe||b>=safe)return false;
      const float length=std::hypot(qx-px,qz-pz);
      if((a+b+length)*.5f<safe)return true;
      if(depth>=12)return false;
      const float mx=(px+qx)*.5f,mz=(pz+qz)*.5f;
      const float mid=clearance(mx,mz);
      return self(self,px,pz,mx,mz,a,mid,depth+1)&&
        self(self,mx,mz,qx,qz,mid,b,depth+1);
    };
    overlayCutResults[face]=covered(covered,ax,az,bx,bz,
      clearance(ax,az),clearance(bx,bz),0)?1:0;
  }
  return count;
}
}
