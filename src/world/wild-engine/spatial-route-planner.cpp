#include <functional>
#include <algorithm>
#include "spatial-route-simd.h"
#include <array>
#include <cmath>
#include <cstdint>
#include <limits>
#include <cstring>
#include <vector>
#include "spatial-gate-intents.h"

// Experimental whole-world route entry point. The existing sector graph and
// physical predicates remain authoritative; no JavaScript geometry callback is
// made while selecting connectors or reconstructing a route.
extern "C" {
int spatial_walkable(int x,int z);
int spatial_local_clear(float x,float z,float nx,float nz);
int spatial_animal_attack_segment_clear(double x,double z,double nx,double nz,double radius);
int lazy_route(int fromX,int fromZ,int toX,int toZ);
int lazy_route_filtered(int fromX,int fromZ,int toX,int toZ,const std::function<bool(double,double,double,double,double)>& clear,double radius);
int32_t* lazy_route_ptr();
int lazy_connected_reason();
int lazy_portal_world_points(int encoded,float* out);
int lazy_portal_count();
uint64_t spatial_execution_revision(int);
int lazy_add_portal_world(int fromX,int fromZ,int toX,int toZ,
  float fromWorldX,float fromWorldZ,float toWorldX,float toWorldZ);
int lazy_selected_context();
uint32_t lazy_route_revision();
}

namespace {
struct Point {float x,z;};
bool finite(Point p);
float distance(Point a,Point b);
struct Anchor {int x,z;float distance;};
struct WorldRoute {
  std::vector<float> points;
  const float* view=nullptr;
  int reason=0,graphReason=0;
};
struct RouteKey {
  uint32_t x,z,tx,tz,revision;
  int profile;
  uint64_t world,animalRadius,terrain,residency;
};
struct CacheEntry {
  RouteKey key{};
  std::vector<float> points;
  int outcome=0,reason=0,graphReason=0;
  bool valid=false;
};
constexpr size_t cacheCapacity=1024;
struct RouteCache {
  std::array<CacheEntry,cacheCapacity> entries;
  uint64_t hits=0,misses=0,evictions=0;
};
RouteCache& cache(){static RouteCache* value=new RouteCache();return *value;}
struct RouteBatch {
  std::vector<float> input,points;
  std::vector<int32_t> rows;
};
RouteBatch& batch(){static RouteBatch* value=new RouteBatch();return *value;}
uint32_t bits(float value){uint32_t result;std::memcpy(&result,&value,sizeof(result));return result;}
uint64_t bits(double value){uint64_t result;std::memcpy(&result,&value,sizeof(result));return result;}
uint64_t mix(uint64_t x){
  x^=x>>30;x*=0xbf58476d1ce4e5b9ULL;
  x^=x>>27;x*=0x94d049bb133111ebULL;
  return x^(x>>31);
}
size_t slotFor(const RouteKey& key){
  uint64_t h=mix((uint64_t(key.x)<<32)|key.z);
  h^=mix((uint64_t(key.tx)<<32)|key.tz);
  h^=mix((uint64_t(key.revision)<<32)|uint32_t(key.profile));
  h^=mix(key.world);
  h^=mix(key.animalRadius)^mix(key.terrain)^mix(key.residency);
  return size_t(h)&(cacheCapacity-1);
}
bool equal(const RouteKey& a,const RouteKey& b){return a.x==b.x&&a.z==b.z&&
  a.tx==b.tx&&a.tz==b.tz&&a.revision==b.revision&&a.profile==b.profile&&a.world==b.world&&
  a.animalRadius==b.animalRadius&&a.terrain==b.terrain&&a.residency==b.residency;}
bool clearWorld(Point a,Point b){
  if(!spatialGatePlanningClear(a.x,a.z,b.x,b.z))return false;
  const float length=distance(a,b);
  const int steps=std::max(1,int(std::ceil(length/1.25f)));
  for(int i=0;i<steps;i++){
    const float f=float(i)/steps,g=float(i+1)/steps;
    if(!spatial_local_clear(a.x+(b.x-a.x)*f,a.z+(b.z-a.z)*f,
      a.x+(b.x-a.x)*g,a.z+(b.z-a.z)*g))return false;
  }
  return true;
}
bool gateAnchor(Point point,Point opposite,Point& chosen){
  const int cx=int(std::floor(point.x+0.5f)),cz=int(std::floor(point.z+0.5f));
  float best=std::numeric_limits<float>::infinity();
  bool found=false,outward=false;
  for(int dz=-1;dz<=1;dz++)for(int dx=-1;dx<=1;dx++){
    const Point candidate{float(cx+dx),float(cz+dz)};
    if(!spatial_walkable(int(candidate.x),int(candidate.z))||
       !clearWorld(point,candidate))continue;
    // Prefer a grid cell beyond this endpoint. A cell inside the crossing
    // can connect to the portal and still have no clear grid leg out.
    const bool outside=(candidate.x-point.x)*(point.x-opposite.x)+
      (candidate.z-point.z)*(point.z-opposite.z)>=-1e-6f;
    if(outward&&!outside)continue;
    const float d=distance(point,candidate);
    if(!found||(outside&&!outward)||d<best||(d==best&&
       (candidate.x<chosen.x||(candidate.x==chosen.x&&candidate.z<chosen.z)))){
      chosen=candidate;best=d;found=true;outward=outside;
    }
  }
  return found;
}
// STANDALONE_WASM does not initialize vector globals before the first export.
WorldRoute& result(){static WorldRoute* value=new WorldRoute();return *value;}
bool finite(Point p){return std::isfinite(p.x)&&std::isfinite(p.z)&&
  std::abs(double(p.x))<2147483000&&std::abs(double(p.z))<2147483000;}
float distance(Point a,Point b){return std::hypot(a.x-b.x,a.z-b.z);}
std::array<Anchor,9> anchors(Point point,int& count){
  const auto base=wild::route_simd::cell(point.x,point.z);
  const int xs[2]={base.x,base.x+(point.x>base.x)};
  const int zs[2]={base.z,base.z+(point.z>base.z)};
  std::array<Anchor,9> rows{};count=0;
  for(int xi=0;xi<2;xi++)for(int zi=0;zi<2;zi++){
    if((xi&&xs[xi]==xs[0])||(zi&&zs[zi]==zs[0]))continue;
    const Point anchor{float(xs[xi]),float(zs[zi])};
    rows[count++]={xs[xi],zs[zi],distance(point,anchor)};
  }
  bool hasConnector=false;
  for(int i=0;i<count;i++)if(spatial_walkable(rows[i].x,rows[i].z)&&
    spatial_local_clear(point.x,point.z,float(rows[i].x),float(rows[i].z))&&
    spatialGatePlanningClear(point.x,point.z,rows[i].x,rows[i].z)){
    hasConnector=true;break;
  }
  // A continuous position can be legal while its four floor/ceil cells are
  // occupied by a nearby wall. Only then examine the adjacent ring; normal
  // routes retain the original connector set and cost.
  if(!hasConnector){
    const int cx=int(std::floor(point.x+0.5f)),cz=int(std::floor(point.z+0.5f));
    for(int dz=-1;dz<=1;dz++)for(int dx=-1;dx<=1;dx++){
      const int x=cx+dx,z=cz+dz;
      bool present=false;
      for(int i=0;i<count;i++)if(rows[i].x==x&&rows[i].z==z){present=true;break;}
      if(!present)rows[count++]={x,z,distance(point,{float(x),float(z)})};
    }
  }
  std::sort(rows.begin(),rows.begin()+count,[](const Anchor& a,const Anchor& b){
    if(a.distance!=b.distance)return a.distance<b.distance;
    if(a.x!=b.x)return a.x<b.x;
    return a.z<b.z;
  });
  return rows;
}
void append(Point p){result().points.push_back(p.x);result().points.push_back(p.z);}
Point last(Point fallback){
  const auto& points=result().points;
  return points.empty()?fallback:Point{points[points.size()-2],points.back()};
}
bool appendSectorRoute(int count,bool& usesPortal){
  const int32_t* route=lazy_route_ptr();
  for(int k=0;k<count;k++){
    if(route[k*2]==std::numeric_limits<int32_t>::min()){
      float crossing[4];
      usesPortal=true;
      if(!lazy_portal_world_points(route[k*2+1],crossing))return false;
      append({crossing[0],crossing[1]});append({crossing[2],crossing[3]});
    }else append({float(route[k*2]),float(route[k*2+1])});
  }
  return true;
}
// Replace a pair of ordinary worker legs by a clear diagonal. Longer
// shortcuts can change the order in which the crew reaches a crop.
void straightenWorkerSteps(){
  auto& path=result().points;
  if(path.size()<8)return;
  // Keep the approach to each endpoint unchanged for local reservations.
  const size_t size=path.size()-2;
  const Point end{path[size],path[size+1]};
  size_t write=2;
  Point from{path[0],path[1]};
  for(size_t at=2;at<size;){
    size_t chosen=at;
    const Point first{path[at],path[at+1]};
    const float dx=first.x-from.x,dz=first.z-from.z;
    if(at+2<size){
      const Point goal{path[at+2],path[at+3]};
      const float x=goal.x-from.x,z=goal.z-from.z;
      const float length2=x*x+z*z;
      if(length2<=64.f && length2>=1e-6f && std::abs(dx*z-dz*x)>=1e-4f &&
         clearWorld(from,goal))chosen=at+2;
    }
    from={path[chosen],path[chosen+1]};
    path[write++]=from.x;path[write++]=from.z;
    at=chosen+2;
  }
  path[write++]=end.x;path[write++]=end.z;
  path.resize(write);
}
// Alternate grid anchors often visit the same corner. Reuse an exact
// two-leg clearance result only inside this one search with fixed endpoints.
// No terrain, gate or body decision survives a new query.
struct CornerChecks {
  struct Entry {uint32_t x,z;bool clear;};
  std::array<Entry,64> entries;
  size_t used=0;
  bool clear(Point start,Point corner,Point end,bool reuse){
    if(!reuse)return clearWorld(start,corner)&&clearWorld(corner,end);
    const auto x=bits(corner.x),z=bits(corner.z);
    for(size_t i=0;i<used;i++)
      if(entries[i].x==x&&entries[i].z==z)return entries[i].clear;
    const bool ok=clearWorld(start,corner)&&clearWorld(corner,end);
    if(used<entries.size())entries[used++]={x,z,ok};
    return ok;
  }
};
// A sector path can wrap a building through many grid cells even when one
// validated corner joins the continuous endpoints. Test only the points on
// that already discovered path, and only for a substantial detour.
void shortenOneCorner(Point start,Point end,CornerChecks& checks,bool reuse){
  WorldRoute& out=result();
  const float direct=distance(start,end);
  float original=0;Point previous=start;
  for(size_t at=0;at<out.points.size();at+=2){
    const Point next{out.points[at],out.points[at+1]};
    original+=distance(previous,next);previous=next;
  }
  if(original<direct*1.5f||original-direct<2.f)return;
  // A long sector route can have hundreds of grid waypoints. Sweeping both
  // continuous segments for every waypoint makes shortening quadratic in
  // route length, even when a wall prevents every shortcut. Rank by the
  // cheap geometric lower bound, then physically validate a bounded set.
  // Sixteen preserves useful alternate corners beside structures while
  // avoiding a sweep for every grid step of a long route.
  struct Candidate {Point corner;float length;};
  constexpr size_t maxShortcutCandidates=16;
  std::array<Candidate,maxShortcutCandidates> candidates{};
  size_t count=0;
  for(size_t at=0;at+2<out.points.size();at+=2){
    const Point corner{out.points[at],out.points[at+1]};
#ifdef WILD_ROUTE_SIMD
    const float cutoff=count==maxShortcutCandidates?candidates.back().length:original-.01f;
    if(wild::route_simd::tooLong(start.x-corner.x,start.z-corner.z,
                                corner.x-end.x,corner.z-end.z,cutoff))continue;
#endif
    const float length=distance(start,corner)+distance(corner,end);
    if(length>=original-0.01f)continue;
    size_t index=0;
    while(index<count&&candidates[index].length<=length)index++;
    if(index==candidates.size())continue;
    if(count<candidates.size())count++;
    for(size_t move=count-1;move>index;move--)
      candidates[move]=candidates[move-1];
    candidates[index]={corner,length};
  }
  for(size_t index=0;index<count;index++){
    const Candidate& choice=candidates[index];
    if(!checks.clear(start,choice.corner,end,reuse))continue;
    out.points={choice.corner.x,choice.corner.z,end.x,end.z};
    return;
  }
}
}

extern "C" {
// Route handles may contain a physically validated long shortcut. Validate
// that segment with the same bounded continuous sweep used when creating it;
// spatial_local_clear alone is intentionally limited to short connectors.
int spatial_world_segment_clear(float fromX,float fromZ,float toX,float toZ){
  const Point from{fromX,fromZ},to{toX,toZ};
  return finite(from)&&finite(to)&&clearWorld(from,to)?1:0;
}
// One call per confirmed gate; connector search stays in the spatial authority.
int spatial_add_gate_portal(float fromX,float fromZ,float toX,float toZ){
  const Point from{fromX,fromZ},to{toX,toZ};
  if(!finite(from)||!finite(to)||!clearWorld(from,to)||!clearWorld(to,from))return -1;
  Point a{},b{};
  if(!gateAnchor(from,to,a)||!gateAnchor(to,from,b))return -1;
  return lazy_add_portal_world(int(a.x),int(a.z),int(b.x),int(b.z),
    fromX,fromZ,toX,toZ);
}
// >0 number of world-space points; 0 blocked; -1 unknown. The route buffer is
// valid until the next route call or a memory-growing topology operation.
static int findWorldRoute(float fromX,float fromZ,float toX,float toZ,double animalRadius,const std::function<bool(double,double,double,double,double)>& extra={}){
  WorldRoute& out=result();out.points.clear();out.view=nullptr;out.reason=0;out.graphReason=0;
  const Point start{fromX,fromZ},end{toX,toZ};
  if(!finite(start)||!finite(end)){out.reason=4;return -1;}
  const auto clearance=[&](double x,double z,double nx,double nz,double radius){
    return spatialGatePlanningClear(x,z,nx,nz)&&
      (extra?extra(x,z,nx,nz,radius):radius==0||spatial_animal_attack_segment_clear(x,z,nx,nz,radius)==1);
  };
  const auto permitted=[&](Point a,Point b){
    return clearance(a.x,a.z,b.x,b.z,animalRadius);
  };
  if(permitted(start,end)&&spatial_local_clear(fromX,fromZ,toX,toZ)){
    append(end);out.view=out.points.data();return 1;
  }
  // A coarse grid edge can cut the opened leaf even though its frame proxies
  // are passable. Reuse registered sub-grid connectors before accepting that
  // shortcut. Their original endpoints remain in the returned native route.
  if(!spatialGatePlanningClear(fromX,fromZ,toX,toZ)){
    std::vector<float> connector;float best=std::numeric_limits<float>::infinity();
    for(int id=0;id<lazy_portal_count();id++)for(int reverse=0;reverse<2;reverse++){
      float p[4];if(!lazy_portal_world_points(id*2+reverse,p))continue;
      const Point a{p[0],p[1]},b{p[2],p[3]};
      const float length=distance(start,a)+distance(a,b)+distance(b,end);
      if(length>=best||!clearWorld(start,a)||!clearWorld(a,b)||!clearWorld(b,end)||
         (animalRadius>0&&(!permitted(start,a)||!permitted(a,b)||!permitted(b,end))))continue;
      connector={a.x,a.z,b.x,b.z,end.x,end.z};best=length;
    }
    if(!connector.empty()){out.points=std::move(connector);out.view=out.points.data();return int(out.points.size()/2);}
  }
  int startCount=0,endCount=0;
  const auto starts=anchors(start,startCount),ends=anchors(end,endCount);
  bool unknown=false,startReachable=false,endReachable=false;
  std::vector<float> bestRoute;
  bool bestCanStraighten=false;
  float bestLength=std::numeric_limits<float>::infinity();
  // A detour can cost a worker a delivery before the shift ends. Only
  // workers compare alternate connectors once a valid path exists.
  const bool workRoute=lazy_selected_context()==1;
  const float acceptable=workRoute?distance(start,end)*1.5f+2.f:0;
  CornerChecks checks;
  for(int i=0;i<startCount;i++){
    const Anchor& from=starts[i];
    if(!spatial_walkable(from.x,from.z)||
       !spatial_local_clear(fromX,fromZ,float(from.x),float(from.z))||
       !permitted(start,{float(from.x),float(from.z)}))continue;
    startReachable=true;
    for(int j=0;j<endCount;j++){
      const Anchor& to=ends[j];
      if(!spatial_walkable(to.x,to.z)||
         !spatial_local_clear(toX,toZ,float(to.x),float(to.z))||
         !permitted({float(to.x),float(to.z)},end))continue;
      endReachable=true;
      int count=lazy_route(from.x,from.z,to.x,to.z);
      for(int attempt=0;attempt<2;attempt++){
        if(count<0){unknown=true;out.graphReason=lazy_connected_reason();break;}
        if(!count)break;
        if(from.distance>1e-6f){
          // A continuous origin can already be past its grid anchor. Only
          // bypass a backwards connector when the next ordinary cell has
          // a clear approach. Keep both endpoints of sub-grid portals.
          const Point anchor{float(from.x),float(from.z)};
          const int32_t* path=lazy_route_ptr();
          bool connect=true;
          if(path[0]!=std::numeric_limits<int32_t>::min()){
            const Point next{float(path[0]),float(path[1])};
            if((anchor.x-start.x)*(next.x-start.x)+(anchor.z-start.z)*(next.z-start.z)<0 &&
               clearWorld(start,next)&&permitted(start,next))connect=false;
          }
          if(connect)append(anchor);
        }
        bool usesPortal=false;
        if(!appendSectorRoute(count,usesPortal)){out.points.clear();unknown=true;out.graphReason=11;break;}
        if(distance(last({float(from.x),float(from.z)}),end)>1e-6f)append(end);
        if(animalRadius==0)shortenOneCorner(start,end,checks,workRoute&&!extra);
        float length=0;Point previous=start;
        bool valid=true;
        for(size_t at=0;at<out.points.size();at+=2){
          const Point next{out.points[at],out.points[at+1]};
          if(!permitted(previous,next)){valid=false;break;}
          length+=distance(previous,next);previous=next;
        }
        if(valid){
          // Choose the anchors at the original costs before pulling any
          // diagonals. Otherwise a longer detour can meet the early cutoff.
          const bool canStraighten=animalRadius==0 && workRoute && !extra &&
                                   !usesPortal && distance(start,end)>=6.f;
          if(!workRoute||length<=acceptable){
            if(canStraighten)straightenWorkerSteps();
            out.view=out.points.data();
            return int(out.points.size()/2);
          }
          if(length<bestLength){bestLength=length;bestRoute=out.points;bestCanStraighten=canStraighten;}
        }
        out.points.clear();
        if(valid||attempt)break;
        // Reuse the graph with this query's exact clearance filter when an
        // approximate grid leg intersects a moving gate or unproved terrain.
        count=lazy_route_filtered(from.x,from.z,to.x,to.z,clearance,animalRadius);
      }
    }
  }
  if(!bestRoute.empty()){
    out.points=std::move(bestRoute);
    if(bestCanStraighten)straightenWorkerSteps();
    out.view=out.points.data();
    return int(out.points.size()/2);
  }
  // A saved body can resume from between a portal's original waypoints.
  // If the grid has no clear connector, certify the remaining sub-grid leg
  // directly, without forcing the body to go back through the entrance.
  for(int id=0;id<lazy_portal_count();id++)for(int reverse=0;reverse<2;reverse++){
    float p[4];if(!lazy_portal_world_points(id*2+reverse,p))continue;
    const Point a{p[0],p[1]},b{p[2],p[3]};
    const double dx=double(b.x)-a.x,dz=double(b.z)-a.z;
    const double along=(double(start.x)-a.x)*dx+(double(start.z)-a.z)*dz;
    const float full=distance(a,b),remaining=distance(start,b);
    if(along<=0||along>=dx*dx+dz*dz||remaining>=full)continue;
    const float length=remaining+distance(b,end);
    if(length>=bestLength||!clearWorld(start,b)||!clearWorld(b,end)||
       (animalRadius>0&&(!permitted(start,b)||!permitted(b,end))))continue;
    bestLength=length;bestRoute={b.x,b.z,end.x,end.z};
  }
  if(!bestRoute.empty()){
    out.points=std::move(bestRoute);out.view=out.points.data();
    return int(out.points.size()/2);
  }
  out.points.clear();
  if(unknown||!startReachable||!endReachable){
    out.reason=!startReachable?1:!endReachable?2:3;
    return -1;
  }
  return 0;
}
int spatial_world_route(float fromX,float fromZ,float toX,float toZ){
  return findWorldRoute(fromX,fromZ,toX,toZ,0);
}
const float* spatial_world_route_ptr(){return result().view;}
// 1 start connector, 2 end connector, 3 graph, 4 invalid coordinates.
int spatial_world_route_reason(){return result().reason;}
int spatial_world_route_graph_reason(){return result().graphReason;}
static int findCachedWorldRoute(float fromX,float fromZ,float toX,float toZ,double animalRadius){
  const bool swept=animalRadius>0;
  const RouteKey key{bits(fromX),bits(fromZ),bits(toX),bits(toZ),
    lazy_route_revision(),lazy_selected_context(),spatial_execution_revision(2),bits(animalRadius),
    swept?spatial_execution_revision(0):0,swept?spatial_execution_revision(1):0};
  CacheEntry& entry=cache().entries[slotFor(key)];
  if(entry.valid&&equal(entry.key,key)){
    cache().hits++;
    WorldRoute& out=result();out.view=entry.points.data();
    out.reason=entry.reason;out.graphReason=entry.graphReason;
    return entry.outcome;
  }
  cache().misses++;
  const int outcome=findWorldRoute(fromX,fromZ,toX,toZ,animalRadius);
  // Never keep an unknown result. Cache swept paths only when the search
  // proved a complete route through the resident terrain.
  if(outcome<0||(swept&&outcome==0))return outcome;
  if(entry.valid)cache().evictions++;
  entry.key=key;entry.valid=true;entry.outcome=outcome;
  entry.reason=result().reason;entry.graphReason=result().graphReason;
  entry.points=result().points;
  result().view=entry.points.data();
  return outcome;
}
int spatial_world_route_cached(float fromX,float fromZ,float toX,float toZ){
  return findCachedWorldRoute(fromX,fromZ,toX,toZ,0);
}
int spatialWorldGateSuccessorRoute(float fromX,float fromZ,float toX,float toZ,double radius,
    const std::function<bool(double,double,double,double,double)>& clear){
  return findWorldRoute(fromX,fromZ,toX,toZ,radius,clear);
}
// Cache the static swept path. The route proposal performs its own current
// body, time and reservation checks on every attempt.
int spatial_world_animal_retreat_route(float fromX,float fromZ,float toX,float toZ,double radius){
  return findCachedWorldRoute(fromX,fromZ,toX,toZ,radius);
}
uint64_t spatial_route_cache_hits(){return cache().hits;}
uint64_t spatial_route_cache_misses(){return cache().misses;}
uint64_t spatial_route_cache_evictions(){return cache().evictions;}
void spatial_route_cache_reset_metrics(){cache().hits=cache().misses=cache().evictions=0;}
float* spatial_route_batch_input_ptr(int count){
  if(count<0||count>4096)return nullptr;
  batch().input.resize(size_t(count)*4);
  return batch().input.data();
}
int spatial_world_route_batch(int count){
  RouteBatch& out=batch();
  if(count<0||count>4096||out.input.size()<size_t(count)*4)return -1;
  out.rows.resize(size_t(count)*4);out.points.clear();
  // Four numbers per query and four result fields: count/status, point offset,
  // unknown reason, native graph reason. The contiguous points buffer can be
  // read once by JS without crossing the boundary per route.
  for(int i=0;i<count;i++){
    const int at=i*4;
    const int found=spatial_world_route_cached(out.input[at],out.input[at+1],
      out.input[at+2],out.input[at+3]);
    out.rows[at]=found;out.rows[at+1]=int(out.points.size()/2);
    out.rows[at+2]=result().reason;out.rows[at+3]=result().graphReason;
    if(found>0){
      const float* points=spatial_world_route_ptr();
      out.points.insert(out.points.end(),points,points+found*2);
    }
  }
  return count;
}
const int32_t* spatial_route_batch_rows_ptr(){return batch().rows.data();}
const float* spatial_route_batch_points_ptr(){return batch().points.data();}
int spatial_route_batch_point_count(){return int(batch().points.size()/2);}
}
