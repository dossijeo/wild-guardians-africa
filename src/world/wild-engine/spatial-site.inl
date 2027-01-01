// Included beside the native spatial indices so C++ and the WASM ABI use
// exactly the same terrain, obstacle buckets and prop residency checks.
// An attack may target a fixed passage as a unit. A plain masked
// rectangle or a moving leaf cannot stand in for its two registered posts.
bool spatialDefenseBarrierMatches(int id,double x,double z,double hx,double hz,double yaw) {
    const auto &all=barrierIndex().byId;
    const auto row=all.find(id);
    if (row==all.end()) return false;
    const auto &group=row->second.fixedGate;
    if (group[2] && group[2]!=id) return false;
    return spatialGateProxyBarrierMatches(id,x,z,hx,hz,yaw,group[2]?1:0);
}
namespace wild::spatial {
// Sample the tile that owns the water mesh, including its outer row.
// The adjacent tile might not yet be resident, or might have a different
// shortlist of ponds. Neither case should change the shore after restoring.
void sampleBedTile(int cx,int cz,float *samples) {
    const ScopedTerrainSample local(double(cx)*side,double(cz)*side);
    for (int j=0;j<=2*side;++j) for (int i=0;i<=2*side;++i) {
        const double x=(cx-.5)*side+i*.5,z=(cz-.5)*side+j*.5;
        *samples++=float(worldBiome==4 ? wetlandMask(x,z) : waterShore(x,z,ponds));
    }
}
void visitVisualChunk(int cx,int cz,void *context,void (*read)(void *)) {
    ScopedVisualQueryChunk restore;
    prepareSelectedChunk(cx,cz,true);
    read(context);
}
bool installBarriers(int count,int passages) {
    if (count<=0 || passages<0 || passages>count/3 || barrierBatch.size()<size_t(count)*6) return false;
    for (int i=0;i<count;++i)
        if (barrierBatch[i*6+5]!=(fixedPassageRow(i,passages)?1:0)) return false;
    return applyBarrierBatch(0,count,passages)==1;
}
bool removeDefense(int id) {
    auto &all=barrierIndex().byId;
    const auto row=all.find(id);
    if (row==all.end()) return false;
    const auto group=row->second.fixedGate;
    if (!group[2]) return spatial_remove_barrier(id)==1;
    if (group[2]!=id) return false;
    for (int part:group) if (!all.count(part) || all.at(part).fixedGate!=group) return false;
    barrierRemovalIds.assign(group.begin(),group.end());
    return applyBarrierBatch(3,0,0,true)==1;
}
double distance(Point a,Point b) { return std::hypot(a[0]-b[0],a[1]-b[1]); }

bool stopAtDisc(Point from,Point center,double radius,Point &end) {
    const double length=distance(from,end);
    if (!(radius>0 && length>0)) return false;
    const double x=(end[0]-from[0])/length,z=(end[1]-from[1])/length;
    const double dx=center[0]-from[0],dz=center[1]-from[1];
    const double along=dx*x+dz*z,across=dx*z-dz*x;
    if (along<=0 || std::abs(across)>=radius) return false;
    const double contact=along-std::sqrt(radius*radius-across*across);
    if (contact>=length) return false;
    const double stop=std::max(0.,contact);
    end={from[0]+x*stop,from[1]+z*stop};
    return true;
}

// Check dynamic polygon buffers and permanent hulls with the same edge test.
template<bool Measure,class Vertex>
static double polygonDistance(size_t count,Vertex vertex,Point v,Point *nearest=nullptr) {
    bool found=false;
    double best=std::numeric_limits<double>::infinity();
    for (size_t i=0,j=count-1;i<count;j=i++) {
        const auto a=vertex(i), b=vertex(j);
        if ((a[1]>v[1])!=(b[1]>v[1]) && v[0]<(b[0]-a[0])*(v[1]-a[1])/(b[1]-a[1])+a[0])
            found=!found;
        if constexpr (Measure) {
            const double x=b[0]-a[0], z=b[1]-a[1], length=x*x+z*z;
            const double t=length ? std::clamp(((v[0]-a[0])*x+(v[1]-a[1])*z)/length,0.,1.) : 0.;
            const double d=std::hypot(v[0]-a[0]-t*x,v[1]-a[1]-t*z);
            if (d<best) {
                best=d;
                if (nearest) *nearest={a[0]+t*x,a[1]+t*z};
            }
        }
    }
    return found ? 0. : best;
}

static bool inside(const Polygon &p,Point v) {
    return polygonDistance<false>(p.size(),[&](size_t i){return p[i];},v)==0;
}

double clearance(const Polygon &p,Point v) {
    return polygonDistance<true>(p.size(),[&](size_t i){return p[i];},v);
}

bool servicePoint(const Polygon &p,Point source,double gap,Point &result) {
    if (p.size()<3 || !std::isfinite(gap) || gap<0) return false;
    Point edge{};
    const auto d=polygonDistance<true>(p.size(),[&](size_t i){return p[i];},source,&edge);
    if (!std::isfinite(d) || d<1e-9) return false;
    result={edge[0]+(source[0]-edge[0])*gap/d,edge[1]+(source[1]-edge[1])*gap/d};
    return true;
}

bool overlaps(const Polygon &left,const Polygon &right) {
    for (auto p : left) if (clearance(right,p)<1e-8) return true;
    for (auto p : right) if (clearance(left,p)<1e-8) return true;
    auto side=[](Point a,Point b,Point p) {
        return (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
    };
    for (size_t i=0;i<left.size();++i) for (size_t j=0;j<right.size();++j) {
        auto a=left[i], b=left[(i+1)%left.size()], c=right[j], d=right[(j+1)%right.size()];
        if (side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0) return true;
    }
    return false;
}

// A narrow opening blocks a physical strike only when its segment crosses
// the gap. A grazing strike on the open side of a single wall stays legal.
static bool crossesGap(const Polygon &ray,const Polygon &a,const Polygon &b,double diameter) {
    double gap=diameter;
    Point from{},to{};
    auto measure=[&](const Polygon &left,const Polygon &right) {
        for (auto v:left) {
            Point tip{};
            const auto d=polygonDistance<true>(right.size(),[&](size_t i){return right[i];},v,&tip);
            if (d<gap) { gap=d; from=v; to=tip; }
        }
    };
    measure(a,b);
    measure(b,a);
    return gap>1e-8 && gap<diameter-1e-8 && overlaps(ray,{from,to});
}

bool lineOfEffect(Point from,Point to,double radius) {
    const auto length=distance(from,to);
    if (!std::isfinite(length) || length>64 || !(radius>=0 && radius<=maxIndexedRadius)) return false;
    const auto diameter=2*radius;
    const auto lowX=std::min(from[0],to[0])-diameter,highX=std::max(from[0],to[0])+diameter;
    const auto lowZ=std::min(from[1],to[1])-diameter,highZ=std::max(from[1],to[1])+diameter;
    const Polygon ray{from,to};
    std::vector<Polygon> nearby;
    auto scan=[&](const auto &index,auto collect) {
        std::vector<int> seen;
        for (int z=int(std::floor(lowZ/barrierBucketWidth));z<=int(std::floor(highZ/barrierBucketWidth));++z)
        for (int x=int(std::floor(lowX/barrierBucketWidth));x<=int(std::floor(highX/barrierBucketWidth));++x) {
            const auto bucket=index.buckets.find(barrierKey(x,z));
            if (bucket==index.buckets.end()) continue;
            for (int id:bucket->second) {
                if (std::find(seen.begin(),seen.end(),id)!=seen.end()) continue;
                seen.push_back(id);
                if (!collect(index.byId.at(id))) return false;
            }
        }
        return true;
    };
    if (!scan(polygonIndex(),[&](const PolygonObstacle &p) {
        if (p.maxX<lowX || p.minX>highX || p.maxZ<lowZ || p.minZ>highZ) return true;
        auto &hull=nearby.emplace_back();
        for (size_t i=0;i<p.xy.size();i+=2) hull.push_back({p.xy[i],p.xy[i+1]});
        return !overlaps(ray,hull);
    })) return false;
    if (!scan(barrierIndex(),[&](const Barrier &wall) {
        const double x=wall.x,z=wall.z,u=barrierExtentX(wall),v=barrierExtentZ(wall);
        if (x+u<lowX || x-u>highX || z+v<lowZ || z-v>highZ) return true;
        const auto corner=[&](double dx,double dz)->Point {
            return {x+dx*wall.c+dz*wall.s,z-dx*wall.s+dz*wall.c};
        };
        const double w=wall.halfX,h=wall.halfZ;
        Polygon hull{corner(-w,-h),corner(w,-h),corner(w,h),corner(-w,h)};
        if (overlaps(ray,hull)) return false;
        for (const auto &other:nearby) if (crossesGap(ray,hull,other,diameter)) return false;
        nearby.push_back(std::move(hull));
        return true;
    })) return false;
    if (worldBiome==5) {
        const auto steps=std::max(1,int(std::ceil(length/.25)));
        for (int i=0;i<=steps;++i) {
            const double t=double(i)/steps;
            if (spatial_fluid_level_anywhere(float(from[0]+t*(to[0]-from[0])),
                                             float(from[1]+t*(to[1]-from[1])))!=0) return false;
        }
    }
    return true;
}

static bool gentle(double x,double z) {
    auto height=[&](double x,double z) {
        const double h=spatial_surface_anywhere(float(x),float(z));
        return worldBiome==5 ? std::max(h,double(spatial_fluid_surface_level())) : h;
    };
    return std::hypot(height(x+.8,z)-height(x-.8,z),height(x,z+.8)-height(x,z-.8))<=.8;
}

Plot::Plot(Point p,Polygon points) : at(p),hull(std::move(points)),low(at),high(at) {
    for (auto v : hull) for (int i=0;i<2;++i) {
        low[i]=std::min(low[i],v[i]);
        high[i]=std::max(high[i],v[i]);
    }
}
template<class Check> bool Plot::samples(double step,double edge,Check accept) const {
    for (auto p : hull) if (!accept(p)) return false;
    for (double x=low[0];x<=high[0];x+=step) for (double z=low[1];z<=high[1];z+=step)
        if (inside(hull,{x,z}) && !accept(Point{x,z})) return false;
    for (size_t i=0;i<hull.size();++i) {
        auto a=hull[i], b=hull[(i+1)%hull.size()];
        const int n=int(std::ceil(distance(a,b)/edge));
        for (int j=1;j<n;++j)
            if (!accept(Point{a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n})) return false;
    }
    return true;
}
bool Plot::dry() const {
    return samples(.25,.25,[](Point p){return spatial_fluid_level_anywhere(float(p[0]),float(p[1]))==0;});
}
int buildingAt(Point at) {
    for (const auto &[id,p]:polygonIndex().byId) {
        if (p.passMask || p.maxX<at[0]-.01 || p.minX>at[0]+.01 || p.maxZ<at[1]-.01 || p.minZ>at[1]+.01) continue;
        Polygon other;
        for (size_t i=0;i<p.xy.size();i+=2) other.push_back({p.xy[i],p.xy[i+1]});
        if (clearance(other,at)<=.01) return id;
    }
    return 0;
}
bool Plot::buildable(Foundation foundation,const Polygon *wallCore) {
    const double base=spatial_surface_anywhere(float(at[0]),float(at[1]));
    if (!samples(.5,1.,[&](Point p){
        auto [x,z]=p;
        return gentle(x,z) && (foundation==Foundation::FollowGround ||
            std::abs(spatial_surface_anywhere(float(x),float(z))-base)<=.12);
    })) return false;
    // Some canyon formations extend more than four metres from their
    // origin. The movement index includes their full footprint and the
    // adjacent chunk's halo, even when the visual origin is further away.
    if (foundation==Foundation::FollowGround) {
        const int ax=int(std::floor((low[0]+24)/side)), bx=int(std::floor((high[0]+24)/side));
        const int az=int(std::floor((low[1]+24)/side)), bz=int(std::floor((high[1]+24)/side));
        for (int z=az;z<=bz;++z) for (int x=ax;x<=bx;++x) {
            const auto chunk=residentSolidProps().find(chunkKey(x,z));
            if (chunk==residentSolidProps().end()) return false;
            for (const auto &prop:chunk->second) {
                // A pond's bounding disc is not the shoreline. Plot::dry
                // samples the actual water or lava along the stroke.
                if (prop.group==6 || prop.radius<=4 || prop.x+prop.radius<low[0] || prop.x-prop.radius>high[0] ||
                    prop.z+prop.radius<low[1] || prop.z-prop.radius>high[1]) continue;
                if (clearance(hull,{prop.x,prop.z})<prop.radius) return false;
            }
        }
    }
    // These are the physical obstacles, including committed structures.
    for (const auto &row : polygonIndex().byId) {
        const auto &p=row.second;
        if (p.maxX<low[0] || p.minX>high[0] || p.maxZ<low[1] || p.minZ>high[1]) continue;
        Polygon other;
        for (size_t i=0;i<p.xy.size();i+=2) other.push_back({p.xy[i],p.xy[i+1]});
        if (overlaps(wallCore && !p.passMask ? *wallCore : hull,other)) return false;
    }
    return collectProps(0);
}

bool Plot::collectProps(double radius) {
    remove.clear();
    const double margin=radius+4.;
    const int minX=int(std::floor((low[0]-margin+24)/side));
    const int maxX=int(std::floor((high[0]+margin+24)/side));
    const int minZ=int(std::floor((low[1]-margin+24)/side));
    const int maxZ=int(std::floor((high[1]+margin+24)/side));
    for (int z=minZ;z<=maxZ;++z) for (int x=minX;x<=maxX;++x) {
        const auto it=residentVisibleProps().find(chunkKey(x,z));
        if (it==residentVisibleProps().end()) return false;
        for (const auto &prop : it->second) {
            if (prop.x<low[0]-margin || prop.x>high[0]+margin ||
                prop.z<low[1]-margin || prop.z>high[1]+margin) continue;
            const Point p{prop.x,prop.z};
            if (hull.empty() ? distance(p,at)>=radius+prop.radius : clearance(hull,p)>=prop.radius) continue;
            if (solidSlot(prop.slot)) return false;
            remove.push_back({prop.group,prop.gx,prop.gz});
        }
    }
    return remove.size()<=128;
}

bool Plot::plantable() {
    return diskAvailable(float(at[0]),float(at[1]),.4)==1 && collectProps(.4);
}

bool Foundation::overlay() const {
    if (polygons.empty() || polygons.size()>32 || removed.size()>128) return false;
    auto *shape=spatial_overlay_polygon_ptr(int(polygons.size()));
    auto *props=spatial_overlay_prop_ptr(int(removed.size()));
    if (!shape || (!props && !removed.empty())) return false;
    for (const auto &polygon:polygons) {
        if (polygon.size()<3 || polygon.size()>maxPolygonVertices) return false;
        auto *dst=shape;
        *dst++=float(polygon.size());
        *dst++=0;
        for (auto p:polygon) { *dst++=float(p[0]); *dst++=float(p[1]); }
        shape+=overlayPolygonStride;
    }
    for (auto p:removed) { *props++=p.group; *props++=p.gx; *props++=p.gz; }
    return true;
}

bool Foundation::clear(Point at) const {
    return spatial_overlay_local_clear(float(at[0]),float(at[1]),float(at[0]),float(at[1]),
                                       0,0,int(removed.size()),int(polygons.size()))==1;
}

double Foundation::route(Point from,Point to) const {
    constexpr double unavailable=std::numeric_limits<double>::infinity();
    auto reach=[&](Point a,Point b) {
        auto *target=spatial_overlay_reach_input_ptr(1);
        if (!target) return unavailable;
        target[0]=float(b[0]); target[1]=float(b[1]);
        if (spatial_overlay_reach_batch(float(a[0]),float(a[1]),1,0,0,int(removed.size()),0,0,48,
                                        int(polygons.size()),1)<0 || spatial_overlay_reach_result_ptr()[0]!=1)
            return unavailable;
        return double(spatial_overlay_reach_cost_ptr()[0]);
    };
    return std::isfinite(reach(from,to)) ? reach(to,from) : unavailable;
}

static bool reachInputs(const Point *points,int count) {
    auto *dst=spatial_overlay_reach_input_ptr(count);
    if (!dst) return false;
    for (int i=0;i<count;++i) {
        *dst++=float(points[i][0]); *dst++=float(points[i][1]);
    }
    return true;
}

// A group of alternatives shares the same proposed obstacles. Flood from
// the common endpoint twice, intersect the results and keep caller order.
bool Foundation::firstConnected(Point from,const std::vector<Point> &choices,Point &out) const {
    // A clear primary address usually wins. A single route can stop at
    // that address without exploring every surrounding alternative.
    auto single=[&](Point p) {
        if (!clear(p) || !std::isfinite(route(p,from))) return false;
        out=p;
        return true;
    };
    if (!choices.empty() && single(choices.front())) return true;
    for (size_t first=1;first<choices.size();first+=256) {
        const int count=int(std::min<size_t>(256,choices.size()-first));
        if (!reachInputs(choices.data()+first,count)) return false;
        std::array<bool,256> outward{};
        for (int reverse:{0,1}) {
            const auto hits=spatial_overlay_reach_batch(float(from[0]),float(from[1]),count,0,0,
                int(removed.size()),0,reverse,48,int(polygons.size()),0);
            if (hits<0) {
                // A combined bounding rectangle can exceed the search grid
                // even though individual destinations are in range.
                for (int i=0;i<count;++i) if (single(choices[first+i])) return true;
                break;
            }
            if (!hits) break;
            const auto *seen=spatial_overlay_reach_result_ptr();
            for (int i=0;i<count;++i) {
                if (!reverse) outward[i]=seen[i]==1;
                else if (outward[i] && seen[i]==1 && clear(choices[first+i])) {
                    out=choices[first+i];
                    return true;
                }
            }
        }
    }
    return false;
}

bool Foundation::reachesAll(Point from,const std::vector<Point> &destinations) const {
    // Share each flood across the whole field. Check the return journey too,
    // since gates and portals may only be passable in one direction.
    for (size_t first=0;first<destinations.size();first+=256) {
        const int count=int(std::min<size_t>(256,destinations.size()-first));
        if (!reachInputs(destinations.data()+first,count)) return false;
        for (int reverse:{0,1})
            if (spatial_overlay_reach_batch(float(from[0]),float(from[1]),count,0,0,int(removed.size()),
                                            0,reverse,48,int(polygons.size()),0)!=count) return false;
    }
    return true;
}

bool Foundation::apply(bool inspectOnly) const {
    if (pads.empty() || pads.size()>256 || polygons.empty() || polygons.size()>32 || removed.size()>128) return false;
    SpatialWorldProposalInput request;
    request.mode=int(pads.size());
    for (auto &p:pads) request.floats.insert(request.floats.end(),p.begin(),p.end());
    request.integers.push_back(int(polygons.size()));
    for (auto &poly:polygons) {
        if (poly.size()<3 || poly.size()>maxPolygonVertices) return false;
        request.integers.push_back(int(poly.size()));
        for (auto p:poly) request.floats.insert(request.floats.end(),{float(p[0]),float(p[1])});
    }
    for (auto p:removed) request.integers.insert(request.integers.end(),{p.group,p.gx,p.gz});
    return applyVillageFoundation(request,true,inspectOnly);
}

double Plot::route(Point entry,Point service) const {
    spatial::Foundation proposal{{},{hull},remove};
    if (!proposal.overlay() || !proposal.clear(entry)) return std::numeric_limits<double>::infinity();
    return proposal.route(entry,service);
}

// Bind a campaign structure to the current world's physical rectangle.
int solidBarrierAt(double x,double z,double halfX,double halfZ,double yaw,bool gate) {
    auto &index=barrierIndex();
    const auto key=barrierKey(int(std::floor(x/barrierBucketWidth)),int(std::floor(z/barrierBucketWidth)));
    const auto bucket=index.buckets.find(key);
    if (bucket==index.buckets.end()) return 0;
    int match=0;
    for (int id:bucket->second) {
        if (bool(index.byId.at(id).fixedGate[2])!=gate || !spatialDefenseBarrierMatches(id,x,z,halfX,halfZ,yaw)) continue;
        if (match) return 0;
        match=id;
    }
    return match;
}

int diskAvailable(float x,float z,double cropRadius){
  if(!(cropRadius>0 && cropRadius<=8))return -1;
  if(!navReady||!std::isfinite(x)||!std::isfinite(z))return -1;
  const ChunkSpatialSample* sample=residentSample(x,z);
  if(!sample)return -1;
  for(int i=0;i<5;i++){
    const double px=x+(i==1?cropRadius:i==2?-cropRadius:0);
    const double pz=z+(i==3?cropRadius:i==4?-cropRadius:0);
    if(!gentle(px,pz)||
       spatial_fluid_level_anywhere(float(px),float(pz))!=0)return 0;
  }
  const int minCx=int(std::floor((x-(cropRadius+4)+24)/side));
  const int maxCx=int(std::floor((x+(cropRadius+4)+24)/side));
  const int minCz=int(std::floor((z-(cropRadius+4)+24)/side));
  const int maxCz=int(std::floor((z+(cropRadius+4)+24)/side));
  for(int cz=minCz;cz<=maxCz;cz++)for(int cx=minCx;cx<=maxCx;cx++){
    const auto props=residentSolidProps().find(chunkKey(cx,cz));
    if(props==residentSolidProps().end())return -1;
    for(const Prop& prop:props->second)
      if(std::hypot(double(x)-prop.x,double(z)-prop.z)<prop.radius+cropRadius)
        return 0;
  }
  const double extra=std::max(0.,cropRadius-maxIndexedRadius);
  for(int bz=int(std::floor((z-extra)/barrierBucketWidth));bz<=int(std::floor((z+extra)/barrierBucketWidth));++bz)
  for(int bx=int(std::floor((x-extra)/barrierBucketWidth));bx<=int(std::floor((x+extra)/barrierBucketWidth));++bx){
    const auto key=barrierKey(bx,bz);
    const auto& barriers=barrierIndex();
    if(const auto bucket=barriers.buckets.find(key);bucket!=barriers.buckets.end())
      for(int id:bucket->second){
        const Barrier& wall=barriers.byId.at(id);
        // Test the whole rotated footprint, including short end modules.
        // Measuring from the middle alone leaves both ends plantable.
        const double dx=double(x)-wall.x,dz=double(z)-wall.z;
        const double u=std::max(0.,std::abs(dx*wall.c-dz*wall.s)-wall.halfX);
        const double v=std::max(0.,std::abs(dx*wall.s+dz*wall.c)-wall.halfZ);
        if(u*u+v*v<cropRadius*cropRadius)return 0;
      }
    if(polygonRegistry){
      const auto& polygons=*polygonRegistry;
      if(const auto bucket=polygons.buckets.find(key);bucket!=polygons.buckets.end())
        for(int id:bucket->second){
          const PolygonObstacle& polygon=polygons.byId.at(id);
          if(x<polygon.minX-cropRadius||x>polygon.maxX+cropRadius||
             z<polygon.minZ-cropRadius||z>polygon.maxZ+cropRadius)continue;
          const auto vertex=[&](size_t i){return Point{polygon.xy[i*2],polygon.xy[i*2+1]};};
          if(polygonDistance<true>(polygon.xy.size()/2,vertex,{x,z})<cropRadius)return 0;
        }
    }
  }
  return 1;
}
} // namespace wild::spatial
