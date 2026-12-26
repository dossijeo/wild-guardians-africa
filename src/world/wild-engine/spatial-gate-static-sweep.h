double gateStaticError(const NativeGate& gate,double scale){
  return 1e-7+256*std::numeric_limits<double>::epsilon()*std::max(1.0,scale);
}
// Validate only the rest positions. No collision queries along a visual rotation.
template<class Overlap> GateSweepAnswer gateRestPositions(IntentState& s,const NativeGate& gate,double begin,double end,Overlap overlap){
  s.gateStaticPairs++;
  // A parked gate occupies one position. Validate a new destination
  // when motion is proposed, not when loading a closed neighbour.
  const int count=gateMotionPending(gate,begin)&&gate.from!=gate.target?2:1;
  for(int endpoint=0;endpoint<count;endpoint++){
    const double opening=endpoint?gate.from:gate.target;
    const auto leaf=gate.mesh?gatePartWorld(gate,gate.physicalLeaf,true,begin,opening):gateLeaf(gate,opening);
    s.gateStaticEvaluations++;
    if(overlap(leaf))return {false,1,begin,end};
  }
  return {};
}
GateSweepAnswer gateSweepStaticPair(IntentState& s,const NativeGate& gate,
    const SpatialStaticMutation& shape,double begin,double end){
  const double error=gateStaticError(gate,std::max({std::abs(gate.x),std::abs(gate.z),std::abs(shape.minX),
    std::abs(shape.minZ),std::abs(shape.maxX),std::abs(shape.maxZ)}));
  return gateRestPositions(s,gate,begin,end,[&](const auto& leaf){
    return spatialGateShapeDistance(leaf.data(),int(leaf.size()/2),shape)<=error;
  });
}
GateSweepAnswer gateSweepLeafPair(IntentState& s,const NativeGate& a,const NativeGate& b,double begin,double end){
  const double scale=std::max({std::abs(a.x),std::abs(a.z),std::abs(b.x),std::abs(b.z)});
  const double error=gateStaticError(a,scale)+gateStaticError(b,scale);
  return gateRestPositions(s,a,begin,end,[&](const auto& p){
    return !gateRestPositions(s,b,begin,end,[&](const auto& q){
      return spatialNativePolygonPairDistance(p.data(),int(p.size()/2),q.data(),int(q.size()/2))<=error;
    }).clear;
  });
}
GateSweepAnswer gateSweepFixedPolygon(IntentState& s,const NativeGate& gate,const std::vector<double>& polygon,double begin,double end){
  const double error=gateStaticError(gate,std::max(std::abs(gate.x),std::abs(gate.z)));
  return gateRestPositions(s,gate,begin,end,[&](const auto& leaf){
    return spatialNativePolygonPairDistance(leaf.data(),int(leaf.size()/2),polygon.data(),int(polygon.size()/2))<=error;
  });
}
bool gateFixedPartsClear(IntentState& s,const NativeGate& gate,const SpatialStaticMutation& shape){
  if(!gate.mesh)return true;
  for(int i=0;i<3;i++)if(gate.fullParts[i].size()>=2){const auto polygon=gatePartWorld(gate,gate.fullParts[i],false,s.effectiveTime);
    s.gateStaticPairs++;s.gateStaticEvaluations++;
    if(spatialGateShapeDistance(polygon.data(),int(polygon.size()/2),shape)<=gateStaticError(gate,std::max(std::abs(gate.x),std::abs(gate.z))))return false;
  }return true;
}
// Wall strokes meet at the authored ends of each module. The post can
// overlap the adjoining rigid wall there; the leaf is still tested separately.
bool gateWallEndJoint(const NativeGate& gate,const SpatialStaticMutation& wall){
  if(!gate.mesh||wall.passMask!=0||wall.halfZ!=float(.22))return false;
  const double c=std::cos(gate.yaw),s=std::sin(gate.yaw),dx=wall.x-gate.x,dz=wall.z-gate.z;
  const double spine=dx*c-dz*s,along=std::abs(wall.c*c+wall.s*s),across=std::abs(wall.c*s-wall.s*c);
  const double end=1.09*gate.sx,nearest=std::abs(spine)-wall.halfX*along;
  const double tolerance=8*std::numeric_limits<float>::epsilon()*std::max({1.0,std::abs(gate.x),std::abs(gate.z),std::abs(wall.x),std::abs(wall.z)});
  if(nearest+tolerance<end||nearest-wall.halfZ*across<=0)return false;
  const double side=spine<0?-1:1;
  for(size_t i=0;i<gate.physicalLeaf.size();i+=2)
    if(side*gate.physicalLeaf[i]*gate.sx+tolerance>=nearest-wall.halfZ*across)return false;
  const double ex=gate.x+side*end*c-wall.x,ez=gate.z-side*end*s-wall.z;
  const double u=ex*wall.c-ez*wall.s,v=ex*wall.s+ez*wall.c;
  return std::hypot(std::max(0.0,std::abs(u)-wall.halfX),v)<=tolerance;
}
void gateStaticWitness(IntentState& s,uint64_t gate,int kind,double id,int gx,int gz,const GateSweepAnswer& answer){
  s.gateStaticResult={double(gate),double(kind),double(id),double(gx),double(gz),answer.from,answer.to,double(answer.reason)};
}
int gateSweepStaticObjects(IntentState& s,const std::map<uint64_t,NativeGate>& gates,bool onlyMechanisms=false){
  for(const auto& [id,gate]:gates){
    if(gate.status==2)continue;
    double area=0;
    for(size_t i=0,j=gate.local.size()-2;i<gate.local.size();j=i,i+=2)
      area+=gate.local[j]*gate.local[i+1]-gate.local[i]*gate.local[j+1];
    if(!std::isfinite(area)||std::abs(area)<1e-12){
      s.gateStaticRejected++;gateStaticWitness(s,id,0,0,0,0,{false,4,s.effectiveTime,s.effectiveTime});return -7;}
    struct Query {IntentState& s;const NativeGate& gate;};Query query{s,gate};
    const auto& b=gate.unsupported;
    const int status=onlyMechanisms&&!gate.mesh?1:spatialVisitGateStaticObjects(b.minX,b.minZ,b.maxX,b.maxZ,
      [](const SpatialGateStaticObject& object,void* opaque){auto& q=*static_cast<Query*>(opaque);
        if(object.kind==1&&std::find(q.gate.navigationBarriers.begin(),q.gate.navigationBarriers.end(),object.id)!=q.gate.navigationBarriers.end())return true;
        const auto answer=gateSweepStaticPair(q.s,q.gate,object.shape,q.s.effectiveTime,
          std::max(q.s.effectiveTime,gateMotionEnd(q.gate)));
        if(!answer.clear)gateStaticWitness(q.s,q.gate.id,object.kind,object.id,object.gx,object.gz,answer);
        if(!answer.clear)return false;
        if(!(object.kind==1&&gateWallEndJoint(q.gate,object.shape))&&!gateFixedPartsClear(q.s,q.gate,object.shape)){gateStaticWitness(q.s,q.gate.id,object.kind,object.id,object.gx,object.gz,{false,1,q.s.effectiveTime,q.s.effectiveTime});return false;}
        return true;
      },&query);
    if(status!=1){
      s.gateStaticRejected++;
      if(status<0)gateStaticWitness(s,id,0,0,0,0,{false,status==-1?3:4,s.effectiveTime,s.effectiveTime});
      return status==-1?-6:status==-2?-7:-8;
    }
    for(auto other=gates.upper_bound(id);other!=gates.end();++other){
      if(other->second.status==2)continue;
      if(onlyMechanisms&&!gate.mesh&&!other->second.mesh)continue;
      const auto& c=other->second.unsupported;
      if(b.maxX+.001<c.minX||b.minX-.001>c.maxX||b.maxZ+.001<c.minZ||b.minZ-.001>c.maxZ)continue;
      const auto answer=gateSweepLeafPair(s,gate,other->second,s.effectiveTime,
        std::max({s.effectiveTime,gateMotionEnd(gate),gateMotionEnd(other->second)}));
      if(!answer.clear){s.gateStaticRejected++;gateStaticWitness(s,id,4,double(other->first),0,0,answer);return -8;}
      for(int side=0;side<2;side++){const auto& fixed=side?gate:other->second;const auto& moving=side?other->second:gate;
        if(!fixed.mesh)continue;
        for(int part=0;part<3;part++)if(fixed.fullParts[part].size()>=2){const auto polygon=gatePartWorld(fixed,fixed.fullParts[part],false,s.effectiveTime);
          const auto contact=gateSweepFixedPolygon(s,moving,polygon,s.effectiveTime,std::max(s.effectiveTime,gateMotionEnd(moving)));
          if(!contact.clear){s.gateStaticRejected++;gateStaticWitness(s,moving.id,4,double(fixed.id),0,0,contact);return -8;}
          if(moving.mesh)for(int own=0;own<3;own++)if(moving.fullParts[own].size()>=2){const auto ownPolygon=gatePartWorld(moving,moving.fullParts[own],false,s.effectiveTime);
            if(spatialNativePolygonPairDistance(polygon.data(),int(polygon.size()/2),ownPolygon.data(),int(ownPolygon.size()/2))<=1e-7){
              s.gateStaticRejected++;gateStaticWitness(s,moving.id,4,double(fixed.id),0,0,{false,1,s.effectiveTime,s.effectiveTime});return -8;}
          }
        }
      }
    }
  }
  return 1;
}
