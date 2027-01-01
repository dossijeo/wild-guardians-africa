// Included inside spatial-savanna.cpp's native world namespace. This is a
// one-time, continuous static sweep for route execution, not a second planner.
// Initial scope: actor profiles on resident Desert terrain. Moving bodies,
// gate leaves and other biomes need their own authoritative execution rules.
struct ExecutionPoint {double x,z;};
uint64_t executionClearanceChecks=0,executionSlopeSamples=0;

double executionPointDistance(ExecutionPoint p,ExecutionPoint a,ExecutionPoint b){
  const double dx=b.x-a.x,dz=b.z-a.z,length=dx*dx+dz*dz;
  const double t=length?std::clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/length,0.0,1.0):0;
  return std::hypot(p.x-a.x-dx*t,p.z-a.z-dz*t);
}
double executionCross(ExecutionPoint a,ExecutionPoint b,ExecutionPoint p){
  return (b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x);
}
double executionEdgeDistance(ExecutionPoint a,ExecutionPoint b,
                             ExecutionPoint c,ExecutionPoint d){
  const double ac=executionCross(a,b,c),ad=executionCross(a,b,d),
    ca=executionCross(c,d,a),cb=executionCross(c,d,b);
  if(((ac<0&&ad>0)||(ac>0&&ad<0))&&((ca<0&&cb>0)||(ca>0&&cb<0)))return 0;
  return std::min({executionPointDistance(a,c,d),executionPointDistance(b,c,d),
    executionPointDistance(c,a,b),executionPointDistance(d,a,b)});
}
template<class Coordinate> bool executionInsideVertices(ExecutionPoint point,const Coordinate* xy,size_t count){
  bool inside=false;
  for(size_t i=0,j=count-1;i<count;j=i++){
    const double ax=xy[i*2],az=xy[i*2+1],bx=xy[j*2],bz=xy[j*2+1];
    if((az>point.z)!=(bz>point.z)&&point.x<(bx-ax)*(point.z-az)/(bz-az)+ax)inside=!inside;
  }
  return inside;
}
bool executionInside(ExecutionPoint point,const PolygonObstacle& polygon){
  return executionInsideVertices(point,polygon.xy.data(),polygon.xy.size()/2);
}
bool executionLattice(int x,int z,double& value){
  int cx=0,cz=0;const auto* sample=residentSample(x,z,&cx,&cz);
  if(!sample||sample->lattice.size()!=size_t(latticeSpan)*latticeSpan)return false;
  const int ix=x-(cx*side-24)+pad,iz=z-(cz*side-24)+pad;
  if(ix<0||iz<0||ix>=latticeSpan||iz>=latticeSpan)return false;
  value=sample->lattice[size_t(iz)*latticeSpan+ix];return std::isfinite(value);
}
static bool interpolateExecutionHeight(double x,double z,int ix,int iz,
    double a,double b,double c,double d,double& value){
  const double fx=x-ix,fz=z-iz;
  value=fx+fz<=1?a+(b-a)*fx+(c-a)*fz:d+(c-d)*(1-fx)+(b-d)*(1-fz);
  return std::isfinite(value);
}
bool executionSurface(double x,double z,double& value){
  const int ix=int(std::floor(x)),iz=int(std::floor(z));
  double a,b,c,d;
  if(!executionLattice(ix,iz,a)||!executionLattice(ix+1,iz,b)||
     !executionLattice(ix,iz+1,c)||!executionLattice(ix+1,iz+1,d))return false;
  return interpolateExecutionHeight(x,z,ix,iz,a,b,c,d,value);
}

// One subsegment (at most one metre) already needs every lattice vertex
// in its gradient rectangle. Reuse those exact samples for the shifted
// probes. This storage never spans two sweeps or two resident revisions.
struct ExecutionPatch {
  static constexpr int span=10;
  double h[span][span];
  int x0,z0,x1,z1;
  bool load(int left,int bottom,int right,int top){
    x0=left; z0=bottom; x1=right; z1=top;
    if(right-left>=span||top-bottom>=span){x1=x0;return true;}
    for(int z=z0;z<=z1;z++)for(int x=x0;x<=x1;x++)
      if(!executionLattice(x,z,h[z-z0][x-x0]))return false;
    return true;
  }
  bool cell(int x,int z,double& a,double& b,double& c,double& d)const{
    if(x<x0||x>=x1||z<z0||z>=z1)
      return executionLattice(x,z,a)&&executionLattice(x+1,z,b)&&
             executionLattice(x,z+1,c)&&executionLattice(x+1,z+1,d);
    int i=x-x0,j=z-z0;
    a=h[j][i]; b=h[j][i+1]; c=h[j+1][i]; d=h[j+1][i+1];
    return true;
  }
  bool surface(double x,double z,double& value)const{
    const int ix=int(std::floor(x)),iz=int(std::floor(z));
    double a,b,c,d;
    return cell(ix,iz,a,b,c,d)&&interpolateExecutionHeight(x,z,ix,iz,a,b,c,d,value);
  }
};
// The maximum gradient of the actual resident triangles bounds input rounding.
bool executionGradient(ExecutionPoint a,ExecutionPoint b,double radius,
                       double& gradient,double& height,ExecutionPatch& patch){
  const int minX=int(std::floor(std::min(a.x,b.x)-radius-.81)),
    maxX=int(std::ceil(std::max(a.x,b.x)+radius+.81)),
    minZ=int(std::floor(std::min(a.z,b.z)-radius-.81)),
    maxZ=int(std::ceil(std::max(a.z,b.z)+radius+.81));
  if(!patch.load(minX,minZ,maxX,maxZ))return false;
  gradient=0;height=1;
  for(int z=minZ;z<maxZ;z++)for(int x=minX;x<maxX;x++){
    double h00,h10,h01,h11;
    if(!patch.cell(x,z,h00,h10,h01,h11))return false;
    gradient=std::max({gradient,std::hypot(h10-h00,h01-h00),
      std::hypot(h11-h01,h11-h10)});
    height=std::max({height,std::abs(h00),std::abs(h10),std::abs(h01),std::abs(h11)});
  }
  return true;
}
void executionCrossings(std::vector<double>& knots,double start,double end){
  const double delta=end-start;if(delta==0)return;
  const int low=int(std::floor(std::min(start,end)))+1,
    high=int(std::ceil(std::max(start,end)));
  for(int cell=low;cell<high;cell++){
    const double t=(cell-start)/delta;if(t>0&&t<1)knots.push_back(t);
  }
}
bool executionTerrainKnots(const ExecutionPatch& patch,std::vector<double>& knots,ExecutionPoint a,ExecutionPoint b,double ox,double oz,double floor){
  auto crossings=[&](std::vector<double>& cuts){
    executionCrossings(cuts,a.x+ox,b.x+ox);executionCrossings(cuts,a.z+oz,b.z+oz);
    executionCrossings(cuts,a.x+a.z+ox+oz,b.x+b.z+ox+oz);
  };
  if(!std::isfinite(floor)){crossings(knots);return true;}
  std::vector<double> cuts{0,1};crossings(cuts);
  std::sort(cuts.begin(),cuts.end());cuts.erase(std::unique(cuts.begin(),cuts.end()),cuts.end());
  // Clamping to the travel floor is affine on either side of its intersection
  // with each triangle. Retain those extra knots before bounding the slope.
  double prior=0,priorHeight=0;
  if(!patch.surface(a.x+ox,a.z+oz,priorHeight))return false;
  for(size_t i=1;i<cuts.size();i++){
    const double t=cuts[i];double height=0;
    if(!patch.surface(a.x+(b.x-a.x)*t+ox,a.z+(b.z-a.z)*t+oz,height))return false;
    if((priorHeight<floor&&height>floor)||(height<floor&&priorHeight>floor))
      knots.push_back(prior+(t-prior)*(floor-priorHeight)/(height-priorHeight));
    if(t<1)knots.push_back(t);
    prior=t;priorHeight=height;
  }
  return true;
}
bool executionOutsideCanyonRiver(double x,double z,double nx,double nz,double error){
  const double middleZ=(z+nz)*.5,center=riverX(middleZ);
  // The center and half-width have bounded slopes of .48 and .0243 m/m.
  const double reach=mainRiverReach(middleZ)+.5043*std::abs(nz-z)*.5+4*error;
  return std::max(x,nx)<=center-reach||std::min(x,nx)>=center+reach;
}
int executionTerrain(ExecutionPoint a,ExecutionPoint b,double radius,double coordinateError,double floor,bool canyonDry){
  double gradient=0,maxHeight=0;
  ExecutionPatch patch;
  if(!executionGradient(a,b,radius+coordinateError*2,gradient,maxHeight,patch))return -1;
  if(std::isfinite(floor))maxHeight=std::max(maxHeight,std::abs(floor));
  const float height32=float(maxHeight);
  if(!std::isfinite(height32))return -2;
  const double outputError=std::nextafter(height32,std::numeric_limits<float>::infinity())-height32;
  // Legacy JS calls float-input/output terrain exports. Bound their coordinate
  // and height rounding instead of assuming double and float predicates agree.
  const double error=gradient*coordinateError*2+outputError+maxHeight*1e-12,
    slopeError=2*std::sqrt(2.0)*error/1.6,
    canyonDryHeight=canyonWaterGroundLimit+error;
  std::vector<double> knots{0,1};knots.reserve(160);
  const double footX[5]={0,radius,-radius,0,0},footZ[5]={0,0,0,radius,-radius};
  const double sx[5]={0,.8,-.8,0,0},sz[5]={0,0,0,.8,-.8};
  for(int foot=0;foot<5;foot++)for(int sample=0;sample<5;sample++){
    const double ox=footX[foot]+sx[sample],oz=footZ[foot]+sz[sample];
    if(!executionTerrainKnots(patch,knots,a,b,ox,oz,floor))return -1;
  }
  if(canyonDry)for(int foot=0;foot<5;foot++){
    if(!executionTerrainKnots(patch,knots,a,b,footX[foot],footZ[foot],canyonDryHeight))return -1;
  }
  std::sort(knots.begin(),knots.end());knots.erase(std::unique(knots.begin(),knots.end()),knots.end());
  // Between successive knots all four shifted surface samples are affine.
  // Their finite-difference vector is affine too; its norm is convex, so the
  // maximum occurs at an endpoint. No fixed-distance terrain sampling gaps.
  std::array<double,5> previousHeight{};
  for(size_t i=0;i<knots.size();i++)for(int foot=0;foot<5;foot++){
    const double t=knots[i];
    const double x=a.x+(b.x-a.x)*t+footX[foot],z=a.z+(b.z-a.z)*t+footZ[foot];
    double east,west,north,south;executionSlopeSamples++;
    if(!patch.surface(x+.8,z,east)||!patch.surface(x-.8,z,west)||
       !patch.surface(x,z+.8,north)||!patch.surface(x,z-.8,south))return -1;
    if(std::hypot(std::max(east,floor)-std::max(west,floor),
                  std::max(north,floor)-std::max(south,floor))/1.6+slopeError>.5)return 0;
    if(canyonDry){
      // The same five terrain probes as navigation. Between triangle cuts
      // height is affine. Low spans must be outside the continuous river.
      double ground;
      if(!patch.surface(x,z,ground))return -1;
      if(i&&std::min(previousHeight[foot],ground)<canyonDryHeight){
        const double previous=knots[i-1];
        if(!executionOutsideCanyonRiver(a.x+(b.x-a.x)*previous+footX[foot],
          a.z+(b.z-a.z)*previous+footZ[foot],x,z,coordinateError))return 0;
      }
      previousHeight[foot]=ground;
    }
  }
  return 1;
}
// Conflict resolution may retry exactly the same segment at a later clock.
// Cache only a successful terrain proof. Solid geometry, reservations, gates
// and bodies are always tested separately against the current world.
int checkedExecutionTerrain(ExecutionPoint a,ExecutionPoint b,double radius,double error,double floor,bool canyonDry){
  struct Proof {
    uint64_t terrain,residency;
    std::array<double,7> inputs;
    bool canyon;
  };
  static std::array<Proof,2048> proofs{};
  const std::array<double,7> inputs{a.x,a.z,b.x,b.z,radius,error,floor};
  uint64_t hash=0;
  for(double value:inputs){
    uint64_t bits;std::memcpy(&bits,&value,sizeof(bits));
    hash=(hash^bits)*0x9e3779b97f4a7c15ULL;
    hash^=hash>>31;
  }
  auto& slot=proofs[hash%proofs.size()];
  if(slot.terrain==terrainInputRevision&&slot.residency==residencyRevision&&
     slot.canyon==canyonDry&&slot.inputs==inputs)return 1;
  const int result=executionTerrain(a,b,radius,error,floor,canyonDry);
  if(result==1)slot={terrainInputRevision,residencyRevision,inputs,canyonDry};
  return result;
}
int executionSolids(ExecutionPoint a,ExecutionPoint b,double radius,bool gateCandidate=false){
  const int minCx=int(std::floor((std::min(a.x,b.x)-radius+24)/side)),
    maxCx=int(std::floor((std::max(a.x,b.x)+radius+24)/side)),
    minCz=int(std::floor((std::min(a.z,b.z)-radius+24)/side)),
    maxCz=int(std::floor((std::max(a.z,b.z)+radius+24)/side));
  // Most swept pieces do not touch a prop. Look for an earlier copy
  // only on contact, keeping the original first occurrence at chunk seams.
  auto firstCopy=[&](const Prop& target){
    for(int cz=minCz;cz<=maxCz;cz++)for(int cx=minCx;cx<=maxCx;cx++){
      // Every chunk through target was checked resident by the outer loop.
      for(const auto& prop:residentSolidProps().at(chunkKey(cx,cz))){
        if(&prop==&target)return true;
        if(prop.group==target.group&&prop.gx==target.gx&&prop.gz==target.gz)return false;
      }
    }
    return false;
  };
  for(int cz=minCz;cz<=maxCz;cz++)for(int cx=minCx;cx<=maxCx;cx++){
    const auto found=residentSolidProps().find(chunkKey(cx,cz));
    if(found==residentSolidProps().end())return -1;
    for(const auto& prop:found->second){
      const double reach=prop.radius+radius;
      if(executionPointDistance({prop.x,prop.z},a,b)<reach&&firstCopy(prop))return 0;
    }
  }
  if(!wallSegmentClear(a.x,a.z,b.x,b.z,nullptr,0,radius))return 0;
  // Foreign worker-passable overlays remain unsupported. A gate candidate
  // may defer only its registered mechanism's exact envelope to the existing
  // timed admission; this static test does not grant an execution permit.
  if(workerNow&&!wallSegmentClear(a.x,a.z,b.x,b.z,nullptr,0,radius,true,gateCandidate))return -2;
  const int minX=int(std::floor(std::min(a.x,b.x)/barrierBucketWidth)),
    maxX=int(std::floor(std::max(a.x,b.x)/barrierBucketWidth)),
    minZ=int(std::floor(std::min(a.z,b.z)/barrierBucketWidth)),
    maxZ=int(std::floor(std::max(a.z,b.z)/barrierBucketWidth));
  std::unordered_set<int> polygons;
  for(int z=minZ;z<=maxZ;z++)for(int x=minX;x<=maxX;x++){
    const auto found=polygonIndex().buckets.find(barrierKey(x,z));
    if(found==polygonIndex().buckets.end())continue;
    for(int id:found->second){
      if(!polygons.insert(id).second)continue;
      const auto& polygon=polygonIndex().byId.at(id);
      if(polygon.passMask&(workerNow?1:2))continue;
      if(executionInside(a,polygon)||executionInside(b,polygon))return 0;
      const size_t count=polygon.xy.size()/2;
      for(size_t i=0,j=count-1;i<count;j=i++)
        if(executionEdgeDistance(a,b,{polygon.xy[i*2],polygon.xy[i*2+1]},
             {polygon.xy[j*2],polygon.xy[j*2+1]})<radius)return 0;
    }
  }
  return 1;
}
// 1 continuous static clearance, 0 blocked/unproven, -1 missing resident data,
// -2 unsupported execution class, -3 invalid request. Never authorizes traffic.
// A swept disc is connected. Starting on dry ground, it can only reach
// lower ground by meeting the water contour. The contour in each affine
// terrain triangle is the segment between its two straddling edges.
static bool crossesWetTriangle(ExecutionPoint a,ExecutionPoint b,double radius,
    const std::array<ExecutionPoint,3>& p,const std::array<double,3>& h,double level){
  if((h[0]<level)==(h[1]<level)&&(h[0]<level)==(h[2]<level))return false;
  const int lone=(h[0]<level)==(h[1]<level)?2:(h[0]<level)==(h[2]<level)?1:0;
  auto edge=[&](int i){
    const double t=(level-h[lone])/(h[i]-h[lone]);
    return ExecutionPoint{p[lone].x+t*(p[i].x-p[lone].x),p[lone].z+t*(p[i].z-p[lone].z)};
  };
  return executionEdgeDistance(a,b,edge((lone+1)%3),edge((lone+2)%3))<=radius;
}
int executionGroundAboveSweep(ExecutionPoint a,ExecutionPoint b,double radius,double level){
  double start;
  if(!executionSurface(a.x,a.z,start))return -1;
  if(start<level)return 0;
  const int minX=int(std::floor(std::min(a.x,b.x)-radius)),maxX=int(std::ceil(std::max(a.x,b.x)+radius)),
            minZ=int(std::floor(std::min(a.z,b.z)-radius)),maxZ=int(std::ceil(std::max(a.z,b.z)+radius));
  for(int z=minZ;z<maxZ;z++)for(int x=minX;x<maxX;x++){
    double h00,h10,h01,h11;
    if(!executionLattice(x,z,h00)||!executionLattice(x+1,z,h10)||
       !executionLattice(x,z+1,h01)||!executionLattice(x+1,z+1,h11))return -1;
    const ExecutionPoint p00{double(x),double(z)},p10{double(x+1),double(z)},
                         p01{double(x),double(z+1)},p11{double(x+1),double(z+1)};
    if(crossesWetTriangle(a,b,radius,{p00,p10,p01},{h00,h10,h01},level)||
       crossesWetTriangle(a,b,radius,{p11,p01,p10},{h11,h01,h10},level))return 0;
  }
  return 1;
}
int executionInlandDry(ExecutionPoint a,ExecutionPoint b,double radius,bool proveGround=false){
  const double middleZ=(a.z+b.z)*.5,center=riverX(middleZ);
  const double reach=mainRiverReach(middleZ)+inlandRiverFrequency*inlandRiverAmplitude*(std::abs(b.z-a.z)*.5+radius);
  const bool river=std::min(a.x,b.x)-radius<=center+reach&&std::max(a.x,b.x)+radius>=center-reach;
  if(river&&!proveGround)return 0;
  double waterCut=river?3.58:-std::numeric_limits<double>::infinity();
  const int minX=int(std::floor((std::min(a.x,b.x)-radius+24)/side)),maxX=int(std::floor((std::max(a.x,b.x)+radius+24)/side));
  const int minZ=int(std::floor((std::min(a.z,b.z)-radius+24)/side)),maxZ=int(std::floor((std::max(a.z,b.z)+radius+24)/side));
  for(int cz=minZ;cz<=maxZ;cz++)for(int cx=minX;cx<=maxX;cx++){
    const auto it=residentSpatial().find(chunkKey(cx,cz));
    if(it==residentSpatial().end())return -1;
    for(const Pond& pond:it->second.ponds)
      if(executionPointDistance({pond.x,pond.z},a,b)<=radius+pond.radius){
        if(!proveGround)return 0;
        waterCut=std::max(waterCut,pond.level-.02);
      }
  }
  return !std::isfinite(waterCut)?1:executionGroundAboveSweep(a,b,radius,waterCut+1e-8);
}
int executionSegmentClear(double x,double z,double nx,double nz,double radius,bool gateCandidate=false,bool animalAttack=false,bool workerFlight=false,bool workerWading=false){
  executionClearanceChecks++;
  if(!navReady||!std::isfinite(x)||!std::isfinite(z)||!std::isfinite(nx)||!std::isfinite(nz)||
     std::max({std::abs(x),std::abs(z),std::abs(nx),std::abs(nz)})>=2147483000.0||
     !std::isfinite(radius)||radius<=0||radius>2||std::abs(radius-radiusNow)>1e-6)return -3;
  const bool inlandAnimal=animalAttack&&!workerNow&&(worldBiome==0||worldBiome==2||worldBiome==3);
  const bool mangroveAnimal=animalAttack&&worldBiome==4&&!workerNow;
  const bool canyonAnimal=animalAttack&&worldBiome==5&&!workerNow;
  const bool inlandWorker=workerFlight&&workerNow&&(worldBiome==0||worldBiome==2||worldBiome==3);
  const bool wadingWorker=workerWading&&workerNow&&std::isfinite(workerTravelFloor());
  // Navigation already allows animals to wade in Mangroves. Its slope
  // predicate samples the same floor as the worker's in that biome.
  const double floor=wadingWorker||mangroveAnimal?workerTravelFloor():-std::numeric_limits<double>::infinity();
  if((workerWading&&!wadingWorker)||(worldBiome!=1&&!inlandAnimal&&!mangroveAnimal&&!canyonAnimal&&!inlandWorker&&!wadingWorker))return -2;
  if(!gateCandidate&&spatialIntentGateUnsupported(x,z,nx,nz,radius))return -2;
  const double length=std::hypot(nx-x,nz-z);if(length>10000)return -2;
  const float coordinate=float(std::max({1.0,std::abs(x),std::abs(z),std::abs(nx),std::abs(nz)})+radius+3);
  const double rounding=std::max(1e-7,double(std::nextafter(coordinate,std::numeric_limits<float>::infinity())-coordinate)),
    effectiveRadius=std::max(radius,double(radiusNow))+2*rounding+1e-8;
  if(effectiveRadius>=maxIndexedRadius)return -2;
  const int pieces=std::max(1,int(std::ceil(length)));
  for(int i=0;i<pieces;i++){
    const double from=double(i)/pieces,to=double(i+1)/pieces;
    const ExecutionPoint a{x+(nx-x)*from,z+(nz-z)*from},b{x+(nx-x)*to,z+(nz-z)*to};
    if(inlandAnimal||inlandWorker){const int dry=executionInlandDry(a,b,effectiveRadius,inlandAnimal&&worldBiome==0);if(dry!=1)return dry;}
    const int solid=executionSolids(a,b,effectiveRadius,gateCandidate);if(solid!=1)return solid;
    const int terrain=checkedExecutionTerrain(a,b,radius,rounding,floor,canyonAnimal);if(terrain!=1)return terrain;
  }
  return 1;
}
