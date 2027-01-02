#pragma once
#include "swim-pose.h"
#include "actor-sample.h"
#include "motion/sample-rows.h"

namespace wild::render {
// Work on the visiting draw row only. Never replace the simulation's pose or
// a palette owned by a fall, strike, recovery or a tool in the field.
inline void swimActor(size_t index,int model,const WorldActor &a,WorldActor &draw,
                      const ActorPackage &asset,const acting::WorkerPoses &poses,
                      const motion::SampleRows *rows) {
    if (model<0 || size_t(model)>=std::size(swim::rigs) || a.water.physical ||
        (a.clip!="walk" && a.clip!="run" && a.clip!="idle" && a.clip!="alert" && a.clip!="carry") ||
        a.motionId || !a.bones.empty() || a.scale!=1) return;
    const auto &rig=swim::rigs[model];
    if(a.model!=rig.model || rig.count>96 || asset.clips.empty() ||
       asset.clips.front().bones.size()!=rig.count) return;
    const bool live=draw.motionId!=0, box=a.clip=="carry";
    const float surface=a.water.level-draw.y-(model<4?.025f:0.f);
    const float sink=std::min(0.f,surface-a.water.depth);
    if(swim::weight(a.water.depth,rig.depth)<=0) {
        // Keep the sampled origin exact for motion::resolveRenderPalette.
        draw.water.sink=sink;
        return;
    }
    const size_t stride=16*(rig.count+(box?9:0));
    if(live) {
        const auto *joints=rows ? rows->palette(index,rig.count) : nullptr;
        if(!joints || box)return;
        draw.bones.resize(stride);
        for(size_t j=0;j<rig.count;++j)
            std::copy_n(joints[j].v.data(),16,draw.bones.data()+j*16);
    } else {
        actors::Sample sample;
        if(!actors::sample(asset,a,sample,&poses))return;
        const auto &clip=*sample.clip;
        const auto slot=size_t(&clip-asset.clips.data());
        if(slot>=asset.waterRows.size() || clip.bones.size()!=rig.count ||
           clip.attachments.size()!=(box?9u:0u))return;
        const auto &data=asset.waterRows[slot];
        if(data.size()!=stride*clip.frames)return;
        size_t first=size_t(sample.lowerA-clip.baseFloat4)*4;
        size_t second=size_t(sample.lowerB-clip.baseFloat4)*4;
        float alpha=sample.fraction;
        // A special landing/step may use scratch rows outside the loop.
        if(first+stride>data.size() || second+stride>data.size()) {
            const double t=std::fmod(a.time,clip.duration);
            const auto upper=std::upper_bound(clip.times.begin(),clip.times.end(),t);
            const size_t b=std::clamp<size_t>(upper-clip.times.begin(),1,clip.frames-1);
            first=stride*(b-1); second=stride*b;
            alpha=float(std::clamp((t-clip.times[b-1])/std::max(1e-8,clip.times[b]-clip.times[b-1]),0.,1.));
        }
        draw.bones.resize(stride);
        for(size_t i=0;i<stride;++i)
            draw.bones[i]=data[first+i]+alpha*(data[second+i]-data[first+i]);
    }
    for(size_t j=13;j<stride;j+=16)draw.bones[j]+=sink;
    const float *rest=nullptr;
    if(model>=4)for(size_t i=0;i<asset.waterRows.size();++i) {
        if(asset.clips[i].name=="Walking" && asset.waterRows[i].size()>=stride) {
            rest=asset.waterRows[i].data();
            break;
        }
    }
    swim::pose(rig,draw.bones.data(),a.water.phase,live?a.yaw:0.f,surface,a.water.depth,box,asset.crateFoot[1]+sink,rest);
    draw.motionId=0;
    draw.motionIndex=0;
    draw.water.inlinePose=true;
}
} // namespace wild::render
