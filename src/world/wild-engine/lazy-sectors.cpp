#include <functional>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <limits>
#include <set>
#include <tuple>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>
#include "local-enclosure-cut.h"

extern "C" float spatial_static_object_clearance(float,float,float);
extern "C" float spatial_min_animal_radius();
extern "C" int spatial_world_biome();
extern "C" float spatial_fluid_level(float,float);
extern "C" float spatial_wetland_mask_resident(float,float);
extern "C" float spatial_wetland_mask_lipschitz();
extern "C" int spatial_canyon_river_face(int,int,int,int);
extern "C" int spatial_canyon_cliff_face(int,int,int,int);
extern "C" int lazy_portal_world_points(int,float*);
// Optional native intent owner. Standalone graph laboratories do not link it.
extern "C" void nav_intent_sector_changed(int,int,int,int) __attribute__((weak));

// Sparse sector/route proof. Unknown sectors are never classified as blocked.
// The movement engine remains responsible for physical motion.
namespace {
constexpr int dx[4]={1,-1,0,0},dz[4]={0,0,1,-1};
struct Arc {int32_t to,fromCell,toCell,portal=-1;};
struct Portal {int fromX,fromZ,toX,toZ;float fromWorldX,fromWorldZ,toWorldX,toWorldZ;};
struct RejectedEdge {int x,z,nx,nz;
  bool operator==(const RejectedEdge& other)const{
    return x==other.x&&z==other.z&&nx==other.nx&&nz==other.nz;
  }
};
struct RejectedEdgeHash {size_t operator()(const RejectedEdge& edge)const{
  uint64_t value=uint32_t(edge.x);
  value=(value*0x9e3779b185ebca87ULL)^uint32_t(edge.z);
  value=(value*0x9e3779b185ebca87ULL)^uint32_t(edge.nx);
  return size_t((value*0x9e3779b185ebca87ULL)^uint32_t(edge.nz));
}};
struct Sector {
  int sx,sz,id,components=0;
  std::vector<uint8_t> pass,steps,inbound;
  std::vector<int16_t> component;
  std::vector<std::vector<Arc>> edges;
  std::vector<Arc> localPortals;
  std::vector<uint8_t> unknown,weakUnknown;
  std::vector<std::vector<std::pair<int,int>>> frontiers;
};
#ifdef WILD_ROUTE_TRACE
std::vector<int32_t> routeTrace;
std::vector<int32_t> localRouteTrace;
std::vector<int32_t> localSearchTrace;
#endif
struct Context {
  int sectorSize=0,updates=0;
  uint32_t routeRevision=1;
  int connectivityReason=0,weakFailure=0;
  int frontierX=0,frontierZ=0;
  bool frontierValid=false;
  std::vector<uint8_t> stagedPass,stagedSteps,stagedInbound;
  std::unordered_map<uint64_t,Sector>* sectors=nullptr;
  std::vector<Sector*> byId;
  std::vector<int> freeIds;
  std::vector<int32_t> queueBuffer;
  std::vector<uint32_t> visited;
  uint32_t visitGeneration=0;
  std::vector<int32_t> previousNode,localParent,localPortal,routePoints;
  std::vector<int32_t> cutSeeds,cutEdges,cutBoundary;
  std::vector<float> cutAttackPoints;
  int cutFlow=0,cutCells=0;
  std::vector<Arc> previousArc,arcChain;
  std::vector<Portal> portals;
  std::vector<Portal> committedPortals;
  std::unordered_set<RejectedEdge,RejectedEdgeHash> rejectedRouteEdges;
  std::vector<int32_t> weakHead,weakTo,weakNext;
  std::vector<uint8_t> weakOpen;
  std::vector<int32_t> weakRegion;
  std::vector<uint8_t> weakRegionOpen;
  bool weakDirty=true;
};
// Standalone no-entry WASM does not run global C++ constructors. Construct
// each profile on first use instead of relying on zeroed vector internals.
constexpr int navigationProfiles=6;
Context* contexts[navigationProfiles]={};
int selectedContext=0;
#ifdef WILD_SECTOR_CHANGE_TRACE
// Diagnostic only: capture changes across all navigation profiles. A global
// record means that sector-local dependency information is insufficient.
std::vector<int32_t>* sectorChangeTrace=nullptr;
void traceSectorChange(int kind,int x=0,int z=0){
  if(!sectorChangeTrace)sectorChangeTrace=new std::vector<int32_t>();
  sectorChangeTrace->insert(sectorChangeTrace->end(),{selectedContext,kind,x,z});
}
#endif
Context& active(){
  Context*& context=contexts[selectedContext];
  if(!context)context=new Context();
  return *context;
}
void notifyIntentSector(int sx,int sz,bool global=false){
  if(nav_intent_sector_changed)
    nav_intent_sector_changed(selectedContext,sx,sz,global?1:0);
}
// Keep the existing sector algorithm scoped to the selected movement profile.
#define sectorSize (active().sectorSize)
#define updates (active().updates)
#define stagedPass (active().stagedPass)
#define stagedSteps (active().stagedSteps)
#define stagedInbound (active().stagedInbound)
#define sectors (active().sectors)
#define byId (active().byId)
#define freeIds (active().freeIds)
#define queueBuffer (active().queueBuffer)
#define visited (active().visited)
#define visitGeneration (active().visitGeneration)
#define previousNode (active().previousNode)
#define localParent (active().localParent)
#define routePoints (active().routePoints)
#define cutSeeds (active().cutSeeds)
#define cutEdges (active().cutEdges)
#define cutBoundary (active().cutBoundary)
#define cutAttackPoints (active().cutAttackPoints)
#define previousArc (active().previousArc)
#define arcChain (active().arcChain)
#define portals (active().portals)
#define rejectedRouteEdges (active().rejectedRouteEdges)
#define weakHead (active().weakHead)
#define weakTo (active().weakTo)
#define weakNext (active().weakNext)
#define weakOpen (active().weakOpen)
#define weakRegion (active().weakRegion)
#define weakRegionOpen (active().weakRegionOpen)
#define weakDirty (active().weakDirty)
#define connectivityReason (active().connectivityReason)
#define weakFailure (active().weakFailure)
#define frontierX (active().frontierX)
#define frontierZ (active().frontierZ)
#define frontierValid (active().frontierValid)
uint64_t key(int sx,int sz){return (static_cast<uint64_t>(static_cast<uint32_t>(sx))<<32)|static_cast<uint32_t>(sz);}
Sector* get(int sx,int sz){const auto it=sectors->find(key(sx,sz));return it==sectors->end()?nullptr:&it->second;}
int floorDiv(int n,int d){return n>=0?n/d:-((-n+d-1)/d);}
void clearRejectedInSector(int sx,int sz){
  for(auto it=rejectedRouteEdges.begin();it!=rejectedRouteEdges.end();){
    const RejectedEdge& edge=*it;
    if((floorDiv(edge.x,sectorSize)==sx&&floorDiv(edge.z,sectorSize)==sz)||
      (floorDiv(edge.nx,sectorSize)==sx&&floorDiv(edge.nz,sectorSize)==sz))
      it=rejectedRouteEdges.erase(it);
    else ++it;
  }
}
int cellIndex(int x,int z){return z*sectorSize+x;}
uint32_t beginVisit(int maxNodes){
  visited.resize(maxNodes,0);
  if(++visitGeneration==0){
    std::fill(visited.begin(),visited.end(),0);
    visitGeneration=1;
  }
  return visitGeneration;
}
void flood(Sector& sector){
  const int n=sectorSize*sectorSize;
  sector.component.assign(n,-1);sector.components=0;
  for(int seed=0;seed<n;seed++){
    if(!sector.pass[seed]||sector.component[seed]>=0)continue;
    const int id=sector.components++;
    queueBuffer.clear();queueBuffer.push_back(seed);sector.component[seed]=id;
    for(size_t q=0;q<queueBuffer.size();q++){
      const int at=queueBuffer[q],x=at%sectorSize,z=at/sectorSize;
      for(int d=0;d<4;d++){
        const int nx=x+dx[d],nz=z+dz[d];
        if(nx<0||nz<0||nx>=sectorSize||nz>=sectorSize)continue;
        const int next=cellIndex(nx,nz);
        if(!sector.pass[next]||sector.component[next]>=0)continue;
        if(!(sector.steps[at]&(1<<d))&&!(sector.steps[next]&(1<<(d^1))))continue;
        sector.component[next]=id;queueBuffer.push_back(next);
      }
    }
  }
}
void rebuildEdges(Sector& sector){
  sector.edges.assign(sector.components,{});sector.unknown.assign(sector.components,0);
  sector.localPortals.clear();
  sector.weakUnknown.assign(sector.components,0);
  sector.frontiers.assign(sector.components,{});
  for(int z=0;z<sectorSize;z++)for(int x=0;x<sectorSize;x++){
    const int at=cellIndex(x,z),component=sector.component[at];
    if(component<0)continue;
    for(int d=0;d<4;d++){
      const int nx=x+dx[d],nz=z+dz[d];
      if(nx>=0&&nz>=0&&nx<sectorSize&&nz<sectorSize)continue;
      const bool outbound=sector.steps[at]&(1<<d),inbound=sector.inbound[at]&(1<<d);
      if(!outbound&&!inbound)continue;
      const int neighborX=sector.sx+(nx<0?-1:nx>=sectorSize?1:0);
      const int neighborZ=sector.sz+(nz<0?-1:nz>=sectorSize?1:0);
      const Sector* neighbor=get(neighborX,neighborZ);
      if(!neighbor){
        if(outbound){
          sector.unknown[component]=1;
          sector.frontiers[component].push_back({neighborX,neighborZ});
        }
        sector.weakUnknown[component]=1;continue;
      }
      if(!outbound)continue;
      const int lx=(nx+sectorSize)%sectorSize,lz=(nz+sectorSize)%sectorSize;
      const int target=neighbor->component[cellIndex(lx,lz)];
      if(target<0)continue;
      const int32_t node=neighbor->id*sectorSize*sectorSize+target;
      auto& edges=sector.edges[component];
      edges.push_back({node,at,cellIndex(lx,lz)});
    }
  }
  for(size_t id=0;id<portals.size();id++){
    const Portal& portal=portals[id];
    for(int direction=0;direction<2;direction++){
      const int fromX=direction?portal.toX:portal.fromX,fromZ=direction?portal.toZ:portal.fromZ;
      const int toX=direction?portal.fromX:portal.toX,toZ=direction?portal.fromZ:portal.toZ;
      if(floorDiv(fromX,sectorSize)!=sector.sx||floorDiv(fromZ,sectorSize)!=sector.sz)continue;
      const Sector* targetSector=get(floorDiv(toX,sectorSize),floorDiv(toZ,sectorSize));
      if(!targetSector)continue;
      const int fromCell=cellIndex(fromX-sector.sx*sectorSize,fromZ-sector.sz*sectorSize);
      const int toCell=cellIndex(toX-targetSector->sx*sectorSize,toZ-targetSector->sz*sectorSize);
      const int fromComponent=sector.component[fromCell],toComponent=targetSector->component[toCell];
      if(fromComponent<0||toComponent<0)continue;
      const int32_t node=targetSector->id*sectorSize*sectorSize+toComponent;
      const Arc arc{node,fromCell,toCell,static_cast<int>(id)*2+direction};
      if(targetSector==&sector&&fromComponent==toComponent)sector.localPortals.push_back(arc);
      else sector.edges[fromComponent].push_back(arc);
    }
  }
  for(auto& componentFrontiers:sector.frontiers){
    std::sort(componentFrontiers.begin(),componentFrontiers.end());
    componentFrontiers.erase(std::unique(componentFrontiers.begin(),
      componentFrontiers.end()),componentFrontiers.end());
  }
}
void rebuildWeakGraph(){
  const int nodes=static_cast<int>(byId.size())*sectorSize*sectorSize;
  weakHead.assign(nodes,-1);weakOpen.assign(nodes,0);weakTo.clear();weakNext.clear();
  auto add=[&](int from,int to){
    weakTo.push_back(to);weakNext.push_back(weakHead[from]);weakHead[from]=static_cast<int>(weakTo.size())-1;
  };
  for(const Sector* sector:byId){
    if(!sector)continue;
    for(int component=0;component<sector->components;component++){
      const int from=sector->id*sectorSize*sectorSize+component;
      weakOpen[from]=sector->weakUnknown[component];
      for(const Arc& arc:sector->edges[component]){add(from,arc.to);add(arc.to,from);}
    }
  }
  weakRegion.assign(nodes,-1);weakRegionOpen.clear();
  for(const Sector* sector:byId){
    if(!sector)continue;
    for(int component=0;component<sector->components;component++){
      const int seed=sector->id*sectorSize*sectorSize+component;
      if(weakRegion[seed]>=0)continue;
      const int region=static_cast<int>(weakRegionOpen.size());
      weakRegionOpen.push_back(0);queueBuffer.clear();queueBuffer.push_back(seed);
      weakRegion[seed]=region;
      for(size_t q=0;q<queueBuffer.size();q++){
        const int node=queueBuffer[q];
        if(weakOpen[node])weakRegionOpen[region]=1;
        for(int edge=weakHead[node];edge>=0;edge=weakNext[edge]){
          const int next=weakTo[edge];
          if(weakRegion[next]<0){weakRegion[next]=region;queueBuffer.push_back(next);}
        }
      }
    }
  }
  weakDirty=false;
}
bool targetSealed(int source,int target){
  if(weakDirty)rebuildWeakGraph();
  if(weakRegion[target]==weakRegion[source]){weakFailure=1;return false;}
  if(weakRegionOpen[weakRegion[target]]){weakFailure=2;return false;}
  weakFailure=0;return true;
}
// An enclosure is certified only if its weak component cannot reach any
// unloaded frontier. This is independent of the querying animal's position.
int enclosureAt(int target){
  if(target<0)return target==-1?-1:0;
  if(weakDirty)rebuildWeakGraph();
  return weakRegionOpen[weakRegion[target]]?-1:1;
}
int32_t nodeAt(int worldX,int worldZ){
  const int sx=floorDiv(worldX,sectorSize),sz=floorDiv(worldZ,sectorSize);
  const Sector* sector=get(sx,sz);if(!sector)return -1;
  const int x=worldX-sx*sectorSize,z=worldZ-sz*sectorSize;
  const int component=sector->component[cellIndex(x,z)];
  return component<0?-2:sector->id*sectorSize*sectorSize+component;
}
void appendPoint(const Sector& sector,int cell){
  routePoints.push_back(sector.sx*sectorSize+cell%sectorSize);
  routePoints.push_back(sector.sz*sectorSize+cell/sectorSize);
}
using RouteEdgeClear=std::function<bool(double,double,double,double,double)>;

bool portalEdgeClear(const Sector& from,const Sector& to,const Arc& arc,const RouteEdgeClear& clear,double radius){
  if(!clear)return true;
  float points[4];
  if(!lazy_portal_world_points(arc.portal,points))return false;
  const int x=from.sx*sectorSize+arc.fromCell%sectorSize;
  const int z=from.sz*sectorSize+arc.fromCell/sectorSize;
  const int nx=to.sx*sectorSize+arc.toCell%sectorSize;
  const int nz=to.sz*sectorSize+arc.toCell/sectorSize;
  return clear(x,z,points[0],points[1],radius)&&
    clear(points[0],points[1],points[2],points[3],radius)&&
    clear(points[2],points[3],nx,nz,radius);
}

bool localPath(const Sector& sector,int from,int to,const RouteEdgeClear& clear,double radius,bool usePortals=false){
#ifdef WILD_ROUTE_TRACE
  localSearchTrace.insert(localSearchTrace.end(),{sector.sx,sector.sz,from,to,int32_t(localRouteTrace.size()/2)});
#endif
  if(from==to)return true;
  if(from<0||to<0||sector.component[from]<0||sector.component[from]!=sector.component[to])return false;
  localParent.assign(sectorSize*sectorSize,-1);
  auto& portalParent=active().localPortal;
  if(usePortals)portalParent.assign(sectorSize*sectorSize,-1);
  queueBuffer.clear();queueBuffer.push_back(from);localParent[from]=from;
  for(size_t q=0;q<queueBuffer.size();q++){
    const int at=queueBuffer[q];
#ifdef WILD_ROUTE_TRACE
    localRouteTrace.push_back(sector.sx*sectorSize+at%sectorSize);
    localRouteTrace.push_back(sector.sz*sectorSize+at/sectorSize);
#endif
    if(at==to)break;
    const int x=at%sectorSize,z=at/sectorSize;
    for(int d=0;d<4;d++){
      if(!(sector.steps[at]&(1<<d)))continue;
      const int nx=x+dx[d],nz=z+dz[d];
      if(nx<0||nz<0||nx>=sectorSize||nz>=sectorSize)continue;
      const int next=cellIndex(nx,nz);
      if(localParent[next]>=0||sector.component[next]!=sector.component[from])continue;
      const RejectedEdge edge{sector.sx*sectorSize+x,sector.sz*sectorSize+z,
        sector.sx*sectorSize+nx,sector.sz*sectorSize+nz};
      if(rejectedRouteEdges.count(edge)||(clear&&!clear(edge.x,edge.z,edge.nx,edge.nz,radius)))continue;
      localParent[next]=at;queueBuffer.push_back(next);
    }
    if(usePortals){
      for(const Arc& portal:sector.localPortals){
        if(portal.fromCell!=at||localParent[portal.toCell]>=0||
           !portalEdgeClear(sector,sector,portal,clear,radius))continue;
        localParent[portal.toCell]=at;
        portalParent[portal.toCell]=portal.portal;
        queueBuffer.push_back(portal.toCell);
      }
    }
  }
  // The graph already represents these cells as one weak component. Retry
  // the directed local path with its sub-grid links if grid edges fail.
  if(localParent[to]<0)
    return !usePortals&&!sector.localPortals.empty()&&localPath(sector,from,to,clear,radius,true);
  queueBuffer.clear();for(int at=to;at!=from;at=localParent[at])queueBuffer.push_back(at);
  for(auto it=queueBuffer.rbegin();it!=queueBuffer.rend();++it){
    if(usePortals&&portalParent[*it]>=0){
      routePoints.push_back(INT32_MIN);
      routePoints.push_back(portalParent[*it]);
    }
    appendPoint(sector,*it);
  }
  return true;
}
}

extern "C" {
#ifdef WILD_SECTOR_CHANGE_TRACE
void lazy_sector_change_trace_clear(){
  if(!sectorChangeTrace)sectorChangeTrace=new std::vector<int32_t>();
  sectorChangeTrace->clear();
}
int lazy_sector_change_trace_count(){return sectorChangeTrace?int(sectorChangeTrace->size()/4):0;}
const int32_t* lazy_sector_change_trace_ptr(){return sectorChangeTrace?sectorChangeTrace->data():nullptr;}
#endif
int lazy_select_context(int profile){
  if(profile<0||profile>=navigationProfiles)return 0;
  selectedContext=profile;return 1;
}
int lazy_selected_context(){return selectedContext;}
int lazy_sector_size(){return sectorSize;}
uint32_t lazy_route_revision(){return active().routeRevision;}
#ifdef WILD_PROFILE_TWO_PASS_COMPAT_REVISION
// Experimental compatibility counter for omitted border recommits. This does
// not claim those commits occurred; it preserves the existing revision tokens.
void lazy_profile_compat_revisions(uint32_t count){
  active().routeRevision+=count;
  if(count)notifyIntentSector(0,0,true);
  updates+=static_cast<int>(count);
}
#endif
// A physical movement rejection is a route-search overlay, not a change to
// confirmed world topology. It is scoped to the current movement profile and
// cleared when that profile's graph changes. A cached route cannot hide it.
int lazy_reject_route_edge(int x,int z,int nx,int nz){
  if(std::abs(x-nx)+std::abs(z-nz)!=1||!sectorSize)return -1;
  if(rejectedRouteEdges.size()>=256)return -2;
  if(!rejectedRouteEdges.insert({x,z,nx,nz}).second)return 0;
#ifdef WILD_SECTOR_CHANGE_TRACE
  traceSectorChange(0);
#endif
  active().routeRevision++;
  notifyIntentSector(floorDiv(x,sectorSize),floorDiv(z,sectorSize));
  notifyIntentSector(floorDiv(nx,sectorSize),floorDiv(nz,sectorSize));
  return 1;
}
int lazy_init(int size){
  if(size<2||size>32)return 0;
#ifdef WILD_SECTOR_CHANGE_TRACE
  traceSectorChange(0);
#endif
  sectorSize=size;updates=0;
  active().routeRevision++;
  notifyIntentSector(0,0,true);
  rejectedRouteEdges.clear();
  if(!sectors)sectors=new std::unordered_map<uint64_t,Sector>();else sectors->clear();
  byId.clear();freeIds.clear();
  stagedPass.assign(size*size,0);stagedSteps.assign(size*size,0);
  stagedInbound.assign(size*size,0);weakDirty=true;
  portals.clear();
  active().committedPortals.clear();
  queueBuffer.reserve(size*size);return 1;
}
uint8_t* lazy_pass_ptr(){return stagedPass.data();}
uint8_t* lazy_steps_ptr(){return stagedSteps.data();}
uint8_t* lazy_inbound_ptr(){return stagedInbound.data();}
// Internal spatial-authority helper: reuse the current overlay when only a
// residency boundary changes. No graph mutation until lazy_commit_sector.
int lazy_stage_sector(int sx,int sz){
  const Sector* current=get(sx,sz);
  if(!current)return 0;
  stagedPass=current->pass;stagedSteps=current->steps;stagedInbound=current->inbound;
  return 1;
}
int lazy_commit_sector(int sx,int sz){
  if(!sectorSize)return -1;
#ifdef WILD_SECTOR_CHANGE_TRACE
  traceSectorChange(1,sx,sz);
#endif
  auto [it,inserted]=sectors->try_emplace(key(sx,sz));
  Sector& sector=it->second;
  if(inserted){
    if(freeIds.empty()){sector.id=static_cast<int>(byId.size());byId.push_back(&sector);}
    else {sector.id=freeIds.back();freeIds.pop_back();byId[sector.id]=&sector;}
    sector.sx=sx;sector.sz=sz;
  }
  sector.pass=stagedPass;sector.steps=stagedSteps;sector.inbound=stagedInbound;
  flood(sector);updates++;
  active().routeRevision++;
  notifyIntentSector(sx,sz);
  clearRejectedInSector(sx,sz);
  rebuildEdges(sector);
  for(int d=0;d<4;d++)if(Sector* neighbor=get(sx+dx[d],sz+dz[d]))rebuildEdges(*neighbor);
  for(const Portal& portal:portals){
    const int ax=floorDiv(portal.fromX,sectorSize),az=floorDiv(portal.fromZ,sectorSize);
    const int bx=floorDiv(portal.toX,sectorSize),bz=floorDiv(portal.toZ,sectorSize);
    if(ax==sx&&az==sz){if(Sector* other=get(bx,bz);other&&other!=&sector)rebuildEdges(*other);}
    if(bx==sx&&bz==sz){if(Sector* other=get(ax,az);other&&other!=&sector)rebuildEdges(*other);}
  }
  weakDirty=true;
  return sector.id;
}
int lazy_remove_sector(int sx,int sz){
  if(!sectorSize)return 0;
  const auto it=sectors->find(key(sx,sz));
  if(it==sectors->end())return 0;
#ifdef WILD_SECTOR_CHANGE_TRACE
  traceSectorChange(2,sx,sz);
#endif
  const int id=it->second.id;
  byId[id]=nullptr;freeIds.push_back(id);sectors->erase(it);
  for(int d=0;d<4;d++)if(Sector* neighbor=get(sx+dx[d],sz+dz[d]))rebuildEdges(*neighbor);
  for(const Portal& portal:portals){
    const int ax=floorDiv(portal.fromX,sectorSize),az=floorDiv(portal.fromZ,sectorSize);
    const int bx=floorDiv(portal.toX,sectorSize),bz=floorDiv(portal.toZ,sectorSize);
    if(ax==sx&&az==sz){if(Sector* other=get(bx,bz))rebuildEdges(*other);}
    if(bx==sx&&bz==sz){if(Sector* other=get(ax,az))rebuildEdges(*other);}
  }
  weakDirty=true;updates++;
  active().routeRevision++;
  notifyIntentSector(sx,sz);
  clearRejectedInSector(sx,sz);
  return 1;
}
void lazy_clear_portals(){portals.clear();}
int lazy_add_portal(int fromX,int fromZ,int toX,int toZ){
  portals.push_back({fromX,fromZ,toX,toZ,float(fromX),float(fromZ),float(toX),float(toZ)});
  return static_cast<int>(portals.size())-1;
}
// World-space gate points are registered once when portals change. Route
// reconstruction can then remain entirely native, including the crossing.
int lazy_add_portal_world(int fromX,int fromZ,int toX,int toZ,
  float fromWorldX,float fromWorldZ,float toWorldX,float toWorldZ){
  portals.push_back({fromX,fromZ,toX,toZ,fromWorldX,fromWorldZ,toWorldX,toWorldZ});
  return static_cast<int>(portals.size())-1;
}
int lazy_portal_world_points(int encoded,float* out){
  if(encoded<0||!out)return 0;
  const int id=encoded/2;
  if(id>=static_cast<int>(portals.size()))return 0;
  const Portal& portal=portals[id];
  if(encoded&1){
    out[0]=portal.toWorldX;out[1]=portal.toWorldZ;
    out[2]=portal.fromWorldX;out[3]=portal.fromWorldZ;
  }else{
    out[0]=portal.fromWorldX;out[1]=portal.fromWorldZ;
    out[2]=portal.toWorldX;out[3]=portal.toWorldZ;
  }
  return 1;
}
int lazy_portal_count(){return static_cast<int>(portals.size());}
// Confirmed one-metre edge, including the selected profile's direction.
// -1 denotes absent sectors, never a certified physical blockage.
int lazy_grid_edge(int x,int z,int nx,int nz){
  int direction=-1;
  for(int d=0;d<4;d++)if(nx==x+dx[d]&&nz==z+dz[d]){direction=d;break;}
  if(direction<0||!sectorSize)return -1;
  const Sector* from=get(floorDiv(x,sectorSize),floorDiv(z,sectorSize));
  const Sector* to=get(floorDiv(nx,sectorSize),floorDiv(nz,sectorSize));
  if(!from||!to)return -1;
  const int first=cellIndex(x-from->sx*sectorSize,z-from->sz*sectorSize);
  const int last=cellIndex(nx-to->sx*sectorSize,nz-to->sz*sectorSize);
  return from->pass[first]&&to->pass[last]&&
    (from->steps[first]&(1<<direction))?1:0;
}
int lazy_commit_portals(){
#ifdef WILD_SECTOR_CHANGE_TRACE
  traceSectorChange(0);
#endif
  for(Sector* sector:byId)if(sector)rebuildEdges(*sector);
  weakDirty=true;
  active().routeRevision++;
  // A portal recommit is often a no-op. Only changed crossings can affect an
  // existing route; waking blocked intentions remains an event-level concern.
  const auto signature=[](const Portal& p){return std::make_tuple(p.fromX,p.fromZ,
    p.toX,p.toZ,p.fromWorldX,p.fromWorldZ,p.toWorldX,p.toWorldZ);};
  auto& previous=active().committedPortals;
  std::set<decltype(signature(Portal{}))> before,after;
  for(const auto& p:previous)before.insert(signature(p));
  for(const auto& p:portals)after.insert(signature(p));
  const auto changed=[&](const Portal& p){
    if(!sectorSize)return;
    notifyIntentSector(floorDiv(p.fromX,sectorSize),floorDiv(p.fromZ,sectorSize));
    notifyIntentSector(floorDiv(p.toX,sectorSize),floorDiv(p.toZ,sectorSize));
  };
  for(const auto& p:previous)if(!after.count(signature(p)))changed(p);
  for(const auto& p:portals)if(!before.count(signature(p)))changed(p);
  previous=portals;
  rejectedRouteEdges.clear();
  return static_cast<int>(portals.size());
}
// Sector-local component identity. Callers must discard it after topology
// changes; -1 means unloaded and -2 means a non-walkable cell.
int lazy_component(int worldX,int worldZ){
  return sectorSize?nodeAt(worldX,worldZ):-1;
}
// 1 connected in the component graph (a local directed route may still fail),
// 0 certified disconnected, -1 unknown because required sectors are unloaded.
int lazy_connected(int fromX,int fromZ,int toX,int toZ){
  connectivityReason=0;frontierValid=false;
  if(!sectorSize){connectivityReason=1;return -1;}
  const int32_t source=nodeAt(fromX,fromZ),target=nodeAt(toX,toZ);
  if(source==-1||target==-1){connectivityReason=2;return -1;}
  if(source<0||target<0){connectivityReason=3;return 0;}
  if(source==target){connectivityReason=4;return 1;}
  const int maxNodes=static_cast<int>(byId.size())*sectorSize*sectorSize;
  const uint32_t generation=beginVisit(maxNodes);
  queueBuffer.clear();queueBuffer.push_back(source);visited[source]=generation;
  bool unknown=false;
  int64_t bestFrontierDistance=std::numeric_limits<int64_t>::max();
  for(size_t q=0;q<queueBuffer.size();q++){
    const int32_t node=queueBuffer[q],sectorId=node/(sectorSize*sectorSize),local=node%(sectorSize*sectorSize);
    const Sector& sector=*byId[sectorId];
    if(sector.unknown[local]){
      unknown=true;
      for(const auto& [sx,sz]:sector.frontiers[local]){
        const int64_t x=int64_t(sx)*sectorSize+sectorSize/2;
        const int64_t z=int64_t(sz)*sectorSize+sectorSize/2;
        const int64_t distance=std::abs(x-toX)+std::abs(z-toZ);
        if(distance<bestFrontierDistance||
           (distance==bestFrontierDistance&&
            (!frontierValid||sx<frontierX||
             (sx==frontierX&&sz<frontierZ)))){
          bestFrontierDistance=distance;
          frontierX=sx;frontierZ=sz;frontierValid=true;
        }
      }
    }
    for(const Arc& arc:sector.edges[local]){
      const int32_t next=arc.to;
      if(next==target){connectivityReason=5;return 1;}
      if(visited[next]!=generation){visited[next]=generation;queueBuffer.push_back(next);}
    }
  }
  if(!unknown){connectivityReason=6;return 0;}
  if(targetSealed(source,target)){connectivityReason=7;return 0;}
  connectivityReason=weakFailure==1?10:8;return -1;
}
// Codes: 1 uninitialized, 2 endpoint sector missing, 3 blocked endpoint,
// 4 same component, 5 reachable, 6 disconnected with no open source frontier,
// 7 certified sealed target, 8 open frontier, 10 weakly connected source.
int lazy_connected_reason(){return connectivityReason;}
int lazy_connected_frontier_valid(){return frontierValid?1:0;}
int lazy_connected_frontier_x(){return frontierX*sectorSize+sectorSize/2;}
int lazy_connected_frontier_z(){return frontierZ*sectorSize+sectorSize/2;}
// 1 sealed weak component, -1 open/missing frontier, 0 blocked cell.
int lazy_enclosure(int worldX,int worldZ){
  return sectorSize?enclosureAt(nodeAt(worldX,worldZ)):-1;
}
// Shared weak-region identity for enclosure membership and wall-side probes.
// IDs are valid only until the next sector/topology revision.
int lazy_weak_region(int worldX,int worldZ){
  if(!sectorSize)return -1;
  const int node=nodeAt(worldX,worldZ);
  if(node<0)return node;
  if(weakDirty)rebuildWeakGraph();
  return weakRegion[node];
}
// The five animal profiles form a conservative union graph. An edge traversed
// by any species must be closed. Mixing profiles can overestimate a route, but
// cannot certify an opening as closed. Missing resident sectors stay unknown.
#undef sectors
#undef sectorSize
#undef portals
int32_t* lazy_cut_seeds_ptr(int count){
  if(count<1||count>256)return nullptr;
  cutSeeds.resize(size_t(count)*2);return cutSeeds.data();
}
bool cutFaceCoveredBySolid(int x,int z,int nx,int nz,float radius){
  const float safe=radius-.0001f;
  if(!(safe>0)||!std::isfinite(safe))return false;
  const float middleX=(x+nx)*.5f,middleZ=(z+nz)*.5f;
  const float ax=x!=nx?middleX:middleX-.5f;
  const float az=x!=nx?middleZ-.5f:middleZ;
  const float bx=x!=nx?middleX:middleX+.5f;
  const float bz=x!=nx?middleZ+.5f:middleZ;
  const auto clearance=[&](float px,float pz){
    return spatial_static_object_clearance(px,pz,radius+1);
  };
  const float first=clearance(ax,az),last=clearance(bx,bz);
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
  return covered(covered,ax,az,bx,bz,first,last,0);
}
bool cutFaceCoveredByWetland(int x,int z,int nx,int nz){
  // Mangrove water is traversable by every movement profile, never a defense.
  const int biome=spatial_world_biome();
  if(biome==4||biome==7||biome==8)return false;
  const float slope=spatial_wetland_mask_lipschitz();
  if(!(slope>0)||!std::isfinite(slope))return false;
  const float mx=(x+nx)*.5f,mz=(z+nz)*.5f;
  const float ax=x!=nx?mx:mx-.5f,az=x!=nx?mz-.5f:mz;
  const float bx=x!=nx?mx:mx+.5f,bz=x!=nx?mz+.5f:mz;
  const auto wet=[&](float px,float pz){
    return spatial_wetland_mask_resident(px,pz);
  };
  const auto covered=[&](auto&& self,float px,float pz,float qx,float qz,
      int depth)->bool{
    const float cx=(px+qx)*.5f,cz=(pz+qz)*.5f;
    const float mask=wet(cx,cz);
    if(!std::isfinite(mask))return false;
    // The mask is globally Lipschitz-bounded for this biome. At any point
    // on the subsegment it can fall by at most slope * half its length.
    const float halfLength=std::hypot(qx-px,qz-pz)*.5f;
    if(mask>.6101f+slope*halfLength)return true;
    if(depth>=12||mask+.0001f<=.61f)return false;
    return self(self,px,pz,cx,cz,depth+1)&&
      self(self,cx,cz,qx,qz,depth+1);
  };
  return covered(covered,ax,az,bx,bz,0);
}
int cutFaceNatural(int x,int z,int nx,int nz,float radius){
  if(cutFaceCoveredBySolid(x,z,nx,nz,radius))return 1;
  const int river=spatial_canyon_river_face(x,z,nx,nz);
  if(river<0)return -1;
  if(river>0)return 3;
  const int cliff=spatial_canyon_cliff_face(x,z,nx,nz);
  if(cliff<0)return -1;
  if(cliff>0)return 4;
  const float fluid=spatial_fluid_level((x+nx)*.5f,(z+nz)*.5f);
  if(!std::isfinite(fluid))return -1;
  if(fluid>0&&cutFaceCoveredByWetland(x,z,nx,nz))return 2;
  return 0;
}
int cutFaceNaturalWithoutSolid(int x,int z,int nx,int nz){
  const int river=spatial_canyon_river_face(x,z,nx,nz);
  if(river<0)return -1;
  if(river>0)return 3;
  const int cliff=spatial_canyon_cliff_face(x,z,nx,nz);
  if(cliff<0)return -1;
  if(cliff>0)return 4;
  const float fluid=spatial_fluid_level((x+nx)*.5f,(z+nz)*.5f);
  if(!std::isfinite(fluid))return -1;
  return fluid>0&&cutFaceCoveredByWetland(x,z,nx,nz)?2:0;
}
// A face wholly covered by fluid cannot host a wall centered on that face.
// This is a conservative proposal hint, not a replacement for wallPlacement:
// resampled modules can extend beyond a one-metre face and need a final quote.
// These finite wetness samples must never certify water as an impassable
// closure. A narrow dry gap between samples could remain traversable.
int cutFaceFullyFluid(int x,int z,int nx,int nz){
  const float midX=(x+nx)*.5f,midZ=(z+nz)*.5f;
  for(int i=0;i<=8;i++)for(const float offset:{-.22f,0.f,.22f}){
    const float along=float(i)/8.f-.5f;
    const float px=x!=nx?midX+offset:midX+along;
    const float pz=x!=nx?midZ+along:midZ+offset;
    const float fluid=spatial_fluid_level(px,pz);
    if(!std::isfinite(fluid))return -1;
    if(fluid<=0)return 0;
  }
  return 1;
}
std::vector<uint8_t> overlayCutMask;
uint8_t* lazy_overlay_cut_mask_ptr(int count){
  if(count<1||count>8192)return nullptr;
  overlayCutMask.resize(size_t(count));return overlayCutMask.data();
}
int runLocalCropCut(int minX,int minZ,int maxX,int maxZ,int seedCount,
    int padding,float conservativeRadius,bool respectFluidPlacement=false,
    bool useOverlay=false){
  cutEdges.clear();cutBoundary.clear();active().cutFlow=active().cutCells=0;
  if(seedCount<1||size_t(seedCount)*2!=cutSeeds.size())return -2;
  constexpr int profiles[]={0,2,3,4,5};
  for(int profile:profiles)if(!contexts[profile]||
      !contexts[profile]->sectors||
      contexts[profile]->sectorSize!=active().sectorSize)return -1;
  const auto cellFor=[&](const Context& context,int x,int z)->const Sector*{
    const int sx=floorDiv(x,context.sectorSize),sz=floorDiv(z,context.sectorSize);
    const auto it=context.sectors->find(key(sx,sz));
    return it==context.sectors->end()?nullptr:&it->second;
  };
  const auto sample=[&](const Context& context,int x,int z)->int{
    const Sector* sector=cellFor(context,x,z);
    if(!sector)return -1;
    const int local=cellIndex(x-sector->sx*context.sectorSize,
      z-sector->sz*context.sectorSize);
    return sector->pass[local]?1:0;
  };
  const auto cell=[&](int x,int z){
    int any=0;
    for(int profile:profiles){
      const int result=sample(*contexts[profile],x,z);
      if(result<0)return -1;
      any|=result;
    }
    if(conservativeRadius>0)return 1;
    return any;
  };
  const auto step=[&](int x,int z,int nx,int nz){
    if(conservativeRadius>0){
      int natural;
      if(useOverlay){
        const int width=maxX-minX,height=maxZ-minZ;
        const int right=(width-1)*height;
        const int index=x!=nx?(z-minZ)*(width-1)+std::min(x,nx)-minX:
          right+(std::min(z,nz)-minZ)*width+x-minX;
        if(index<0||index>=int(overlayCutMask.size()))return -1;
        natural=overlayCutMask[index]?1:cutFaceNaturalWithoutSolid(x,z,nx,nz);
      }else natural=cutFaceNatural(x,z,nx,nz,conservativeRadius);
      if(natural<0)return -1;
      if(natural>0)return 0;
      if(respectFluidPlacement){
        const int fluid=cutFaceFullyFluid(x,z,nx,nz);
        if(fluid<0)return -1;
        if(fluid>0)return 10000;
      }
      return 1;
    }
    const int direction=nx>x?0:nx<x?1:nz>z?2:3;
    int any=0;
    for(int profile:profiles){
      const Context& context=*contexts[profile];
      const Sector* first=cellFor(context,x,z),*last=cellFor(context,nx,nz);
      if(!first||!last)return -1;
      const int a=cellIndex(x-first->sx*context.sectorSize,
        z-first->sz*context.sectorSize);
      const int b=cellIndex(nx-last->sx*context.sectorSize,
        nz-last->sz*context.sectorSize);
      if(first->pass[a]&&last->pass[b]&&
          ((first->steps[a]&(1<<direction))||
           (last->steps[b]&(1<<(direction^1)))))any=1;
    }
    return any;
  };
  // The cut prototype does not currently model arbitrary animal portals.
  for(int profile:profiles)if(!contexts[profile]->portals.empty())return -1;
  const auto result=enclosure_cut::find(minX,minZ,maxX,maxZ,cutSeeds,padding,
      cell,step,respectFluidPlacement?10000:0);
  active().cutFlow=result.flow;active().cutCells=result.cells;
  for(const auto& edge:result.edges)cutEdges.insert(cutEdges.end(),
    {edge.outsideX,edge.outsideZ,edge.insideX,edge.insideZ});
  if(result.status>0)for(const auto& edge:result.boundary)
    cutBoundary.insert(cutBoundary.end(),
      {edge.outsideX,edge.outsideZ,edge.insideX,edge.insideZ});
  return result.status<0?result.status:int(result.edges.size());
}
int lazy_local_crop_cut(int minX,int minZ,int maxX,int maxZ,int seedCount,int padding){
  return runLocalCropCut(minX,minZ,maxX,maxZ,seedCount,padding,0);
}
int lazy_local_crop_cut_conservative(int minX,int minZ,int maxX,int maxZ,
    int seedCount,int padding){
  const float smallestRadius=spatial_min_animal_radius();
  if(!(smallestRadius>0)||!std::isfinite(smallestRadius))return -1;
  return runLocalCropCut(minX,minZ,maxX,maxZ,seedCount,padding,
    smallestRadius);
}
int lazy_local_crop_cut_conservative_buildable(int minX,int minZ,int maxX,
    int maxZ,int seedCount,int padding){
  const float smallestRadius=spatial_min_animal_radius();
  if(!(smallestRadius>0)||!std::isfinite(smallestRadius))return -1;
  return runLocalCropCut(minX,minZ,maxX,maxZ,seedCount,padding,
    smallestRadius,true);
}
int lazy_local_crop_cut_overlay_buildable(int minX,int minZ,int maxX,
    int maxZ,int seedCount,int padding){
  const int width=maxX-minX,height=maxZ-minZ;
  if(width<2||height<2||uint64_t(width)*height>4096||
    overlayCutMask.size()!=size_t((width-1)*height+width*(height-1)))return -2;
  const float smallestRadius=spatial_min_animal_radius();
  if(!(smallestRadius>0)||!std::isfinite(smallestRadius))return -1;
  return runLocalCropCut(minX,minZ,maxX,maxZ,seedCount,padding,
    smallestRadius,true,true);
}
int lazy_cut_face_natural(int x,int z,int nx,int nz){
  if(std::abs(x-nx)+std::abs(z-nz)!=1)return -1;
  const float radius=spatial_min_animal_radius();
  if(!(radius>0)||!std::isfinite(radius))return -1;
  return cutFaceNatural(x,z,nx,nz,radius);
}
const int32_t* lazy_local_crop_cut_ptr(){return cutEdges.data();}
const int32_t* lazy_local_crop_cut_boundary_ptr(){return cutBoundary.data();}
int lazy_local_crop_cut_boundary_count(){return int(cutBoundary.size()/4);}
float* lazy_cut_attack_points_ptr(int count){
  if(count<1||count>256)return nullptr;
  cutAttackPoints.resize(size_t(count)*2);
  return cutAttackPoints.data();
}
// A sufficient, continuous attack certificate independent of angular samples:
// if every crop lies farther than the largest legal body-contact-plus-splash
// reach from every face of a movement-closed boundary, no exterior attacker
// can deliver either a central or peripheral hit. Return the minimum margin;
// a nonpositive value means unknown, not an actual successful attack.
float lazy_cut_attack_margin(int count,float maximumReach){
  if(count<1||size_t(count)*2!=cutAttackPoints.size()||
     !(maximumReach>0)||!std::isfinite(maximumReach)||cutBoundary.empty())
    return std::nanf("");
  double best=1e30;
  for(int i=0;i<count;i++){
    const double px=cutAttackPoints[size_t(i)*2];
    const double pz=cutAttackPoints[size_t(i)*2+1];
    if(!std::isfinite(px)||!std::isfinite(pz))return std::nanf("");
    for(size_t j=0;j<cutBoundary.size();j+=4){
      const int ox=cutBoundary[j],oz=cutBoundary[j+1];
      const int ix=cutBoundary[j+2],iz=cutBoundary[j+3];
      const double mx=(ox+ix)*.5,mz=(oz+iz)*.5;
      const double ax=ox!=ix?mx:mx-.5,az=ox!=ix?mz-.5:mz;
      const double bx=ox!=ix?mx:mx+.5,bz=ox!=ix?mz+.5:mz;
      const double dx=bx-ax,dz=bz-az,length=dx*dx+dz*dz;
      const double t=std::clamp(((px-ax)*dx+(pz-az)*dz)/length,0.0,1.0);
      best=std::min(best,std::hypot(px-ax-t*dx,pz-az-t*dz));
    }
  }
  return float(best-maximumReach);
}
int lazy_local_crop_cut_flow(){return active().cutFlow;}
int lazy_local_crop_cut_cells(){return active().cutCells;}
#define sectors (active().sectors)
#define sectorSize (active().sectorSize)
#define portals (active().portals)
// -1: unloaded/uncertain; 0: known impossible; positive: coordinate pairs.
int lazy_route_filtered(int fromX,int fromZ,int toX,int toZ,const RouteEdgeClear& clear,double radius){
  routePoints.clear();
  connectivityReason=0;
  if(!sectorSize){connectivityReason=1;return -1;}
  const int32_t source=nodeAt(fromX,fromZ),target=nodeAt(toX,toZ);
  if(source==-1||target==-1){connectivityReason=2;return -1;}
  if(source<0||target<0){connectivityReason=3;return 0;}
  const int stride=sectorSize*sectorSize;
  const Sector& first=*byId[source/stride];
  const Sector& last=*byId[target/stride];
  const int firstCell=cellIndex(fromX-first.sx*sectorSize,fromZ-first.sz*sectorSize);
  const int lastCell=cellIndex(toX-last.sx*sectorSize,toZ-last.sz*sectorSize);
  if(source==target){
#ifdef WILD_ROUTE_TRACE
    routeTrace.insert(routeTrace.end(),{first.sx,first.sz,source%stride});
#endif
    const bool found=localPath(first,firstCell,lastCell,clear,radius);
    connectivityReason=found?4:9;
    return found?static_cast<int>(routePoints.size()/2):-1;
  }
  const int maxNodes=static_cast<int>(byId.size())*stride;
  const uint32_t generation=beginVisit(maxNodes);
  previousNode.resize(maxNodes);previousArc.resize(maxNodes);
  queueBuffer.clear();queueBuffer.push_back(source);visited[source]=generation;
  bool unknown=false;
  for(size_t q=0;q<queueBuffer.size()&&visited[target]!=generation;q++){
    const int32_t node=queueBuffer[q],sectorId=node/stride,local=node%stride;
    const Sector& sector=*byId[sectorId];
#ifdef WILD_ROUTE_TRACE
    routeTrace.insert(routeTrace.end(),{sector.sx,sector.sz,local});
#endif
    if(sector.unknown[local])unknown=true;
    for(const Arc& arc:sector.edges[local]){
      if(visited[arc.to]==generation)continue;
      const Sector& next=*byId[arc.to/stride];
      const RejectedEdge edge{sector.sx*sectorSize+arc.fromCell%sectorSize,
        sector.sz*sectorSize+arc.fromCell/sectorSize,
        next.sx*sectorSize+arc.toCell%sectorSize,
        next.sz*sectorSize+arc.toCell/sectorSize};
      if(arc.portal<0){
        if(rejectedRouteEdges.count(edge)||(clear&&!clear(edge.x,edge.z,edge.nx,edge.nz,radius)))continue;
      }else if(!portalEdgeClear(sector,next,arc,clear,radius))continue;
      visited[arc.to]=generation;previousNode[arc.to]=node;previousArc[arc.to]=arc;
      queueBuffer.push_back(arc.to);
    }
  }
  if(visited[target]!=generation){
    if(!unknown){connectivityReason=6;return 0;}
    if(targetSealed(source,target)){connectivityReason=7;return 0;}
    connectivityReason=weakFailure==1?10:8;return -1;
  }
  arcChain.clear();for(int at=target;at!=source;at=previousNode[at])arcChain.push_back(previousArc[at]);
  int currentNode=source,currentCell=firstCell;
  for(auto it=arcChain.rbegin();it!=arcChain.rend();++it){
    const Sector& sector=*byId[currentNode/stride];
    if(!localPath(sector,currentCell,it->fromCell,clear,radius)){
      routePoints.clear();connectivityReason=9;return -1;
    }
    const Sector& next=*byId[it->to/stride];
    if(it->portal>=0){routePoints.push_back(INT32_MIN);routePoints.push_back(it->portal);}
    appendPoint(next,it->toCell);
    currentNode=it->to;currentCell=it->toCell;
  }
  if(!localPath(last,currentCell,lastCell,clear,radius)){
    routePoints.clear();connectivityReason=9;return -1;
  }
  connectivityReason=5;
  return static_cast<int>(routePoints.size()/2);
}
int lazy_route(int fromX,int fromZ,int toX,int toZ){
  return lazy_route_filtered(fromX,fromZ,toX,toZ,nullptr,0);
}
int32_t* lazy_route_ptr(){return routePoints.data();}
#ifdef WILD_ROUTE_TRACE
void lazy_route_trace_clear(){routeTrace.clear();localRouteTrace.clear();localSearchTrace.clear();}
int lazy_route_trace_count(){return int(routeTrace.size()/3);}
const int32_t* lazy_route_trace_ptr(){return routeTrace.data();}
int lazy_local_route_trace_count(){return int(localRouteTrace.size()/2);}
const int32_t* lazy_local_route_trace_ptr(){return localRouteTrace.data();}
int lazy_local_search_trace_count(){return int(localSearchTrace.size()/5);}
const int32_t* lazy_local_search_trace_ptr(){return localSearchTrace.data();}
#endif
int lazy_loaded_sectors(){return sectors?static_cast<int>(sectors->size()):0;}
int lazy_sector_slots(){return static_cast<int>(byId.size());}
int lazy_sector_updates(){return updates;}
}
