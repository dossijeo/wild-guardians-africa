#include "animation/tests/count-new.h"
#include "guardian-voice-pose.h"
#include "guardian-rig.h"
#include "guardian-arms.h"
#include "guardian-cast.h"
#include "cast-expression.h"
#include "motion/animal-draw.h"
#include "village-acting.h"
#include "worker-lashes.h"
#include "worker-boots.h"
#include "worker-nape.h"
#include "worker-ears.h"
#include "worker-stride.h"
#include "worker-roll.h"
#include "worker-focus.h"
#include "older-rest.h"
#include "worker-step.h"
#include "worker-seed.h"
#include "actor-composition.h"
#include "actor-prepare.h"
#include "world-effects.h"
#include "older-lids.h"
#include <chrono>
#include <cstring>
#include <iostream>
#include <thread>
#include "beast-links.h"

using namespace wild;
using namespace wild::acting;
namespace fs=std::filesystem;
static void check(bool ok,const char* why) { if (!ok) throw std::runtime_error(why); }
// followPalm corrects translation only for matching rotations; real flexion
// must remain distinct. The same rigid frame acts on both matrices.
static void checkFinger(const float *before, const float *after) {
    bool same = true;
    float oldRotation = 0, newRotation = 0, oldTranslation = 0, newTranslation = 0;
    for (int j = 0; j < 12; ++j) {
        const float a = before[j] - before[16+j], b = after[j] - after[16+j];
        same &= std::abs(a) < .00001f;
        oldRotation += a*a; newRotation += b*b;
    }
    for (int j = 12; j < 15; ++j) {
        const float a = before[j] - before[16+j], b = after[j] - after[16+j];
        oldTranslation += a*a; newTranslation += b*b;
    }
    check(std::abs(oldRotation-newRotation)<.0001f, "Finger flexion changed");
    if (same) check(newTranslation<1e-10f, "Finger detached from palm");
    else check(std::abs(oldTranslation-newTranslation)<.0001f, "Finger relative translation changed");
}
static void followPalmTest() {
    float palms[32]{};
    for (int j : {0,5,10,15}) palms[j]=palms[16+j]=1;
    palms[12]=2; palms[28]=5;
    grip::followPalm(palms);
    check(palms[28]==2, "Matching finger did not follow palm");
    // A real rotation of the second joint must retain its authored translation.
    palms[16]=palms[21]=0;
    palms[17]=1; palms[20]=-1; palms[28]=5;
    float before[32]; std::memcpy(before,palms,sizeof before);
    grip::followPalm(palms);
    check(!std::memcmp(before,palms,sizeof before), "Distinct finger flexion was lost");
}
float WorldFrame::heightAt(float,float) const {return 1.f;} // Test-only flat surface.

static void castFrames(const ActorPackage &asset, ActorUpload &upload) {
    auto original=upload.matrices.slices;
    const auto bytes=upload.matrices.bytes;
    std::vector<float> scratch;
    check(casting::prepare(asset,upload,scratch)==4 && bytes==upload.matrices.bytes,"spell budget");
    for(size_t i=0;i<asset.clips.size();i++) {
        const auto &clip=asset.clips[i];
        if(clip.name=="Tutorial_Idle") {
            check(original[i].data==upload.matrices.slices[i].data,"tutorial changed");
            continue;
        }
        // The ritual already contains the motion of the hands and feathers.
        // Adding the four short casts' accents again would change that pose.
        if(clip.name=="Spell_Awakening") {
            const auto &slice=upload.matrices.slices[i];
            check(i==5 && !clip.loop && clip.frames==84 && clip.layers==1 &&
                  clip.bones.size()==37 && clip.emit.size()==84 && clip.times.size()==84 &&
                  std::abs(clip.duration-2.8)<1e-5 && slice.data && slice.data==original[i].data &&
                  slice.length==84*37*16*sizeof(float),"ritual clip changed during spell preparation");
            for(size_t k=0;k<clip.frames;++k) {
                check(std::abs(clip.times[k]-double(k)/30.)<1e-5,"ritual sample clock");
                for(float value : clip.emit[k]) check(std::isfinite(value),"invalid ritual hand");
            }
            continue;
        }
        bool changed=false;
        bool followed[4]{};
        for(size_t k=0;k<clip.frames;k++) {
            float pose[37*16];
            const size_t offset=k*sizeof(pose);
            std::memcpy(pose,original[i].data+offset,sizeof pose);
            float next[37*16];
            std::memcpy(next,upload.matrices.slices[i].data+offset,sizeof next);
            if(k==0 || k+1==clip.frames) check(!std::memcmp(pose,next,sizeof pose),"spell boundary");
            changed|=std::memcmp(pose+32,next+32,64)!=0;
            const float gaze=casting::eyePitch(clip.name,float(clip.times[k]));
            // Reference without secondary motion. No other joint may change.
            float rigid[37*16];
            std::memcpy(rigid,pose,sizeof rigid);
            const auto pitch=casting::timing(clip.name,float(clip.times[k]));
            casting::shape(rigid,clip.emit[k],pitch);
            casting::look(rigid,gaze);
            for (int j=0;j<37;++j) {
                if (j<6 || j>12 || j%2) {
                    check(!std::memcmp(rigid+16*j,next+16*j,64),"feather follow leaked");
                    continue;
                }
                using R=GuardianRig;
                const int tip=(j-6)/2;
                const size_t lag=(tip==0 || tip==3)?2:1;
                const float past=casting::timing(clip.name,float(clip.times[k>lag?k-lag:0])).pitch;
                const float delta=past-pitch.pitch;
                const auto before=rigid+16*j;
                const auto after=next+16*j;
                constexpr R::Vec bind[]{{-.20117150f,.24792451f,-.03418f},{-.1606445f,.13317874f,.0095215f},
                                        {.16626f,.17004424f,.008301f},{.178711f,.29260248f,-.0187985f}};
                auto slip=R::sub(R::transform(before,bind[tip],1),R::transform(after,bind[tip],1));
                check(R::dot(slip,slip)<1e-12f,"cast tip pivot moved");
                const auto axis=R::unit(R::transform(rigid+16,{1,0,0},0));
                for (int col=0;col<3;++col) {
                    R::Vec a{before[4*col],before[4*col+1],before[4*col+2]};
                    R::Vec b{after[4*col],after[4*col+1],after[4*col+2]};
                    const float along=R::dot(a,axis);
                    check(std::abs(R::dot(axis,R::cross(a,b))-(R::dot(a,a)-along*along)*std::sin(delta))<1e-5f,
                          "wrong cast tip lag");
                }
                if (std::abs(delta)>.001f) followed[tip]=true;
                if (delta==0) check(!std::memcmp(before,after,64),"residual tip delay");
            }
            check(std::abs(gaze)<.08f,"excessive cast eye motion");
            for (int j : {3,4}) {
                using R=GuardianRig;
                const auto eye=next+16*j;
                const R::Vec pivot=j==3 ? R::Vec{-.067f,.27f,.055f} : R::Vec{.052f,.286f,.055f};
                auto centre=R::sub(R::transform(eye,pivot,1),R::transform(next+32,pivot,1));
                check(R::dot(centre,centre)<1e-10f,"cast eye detached from head");
                auto forward=R::transform(eye,{0,0,1},0);
                auto up=R::transform(next+32,{0,1,0},0);
                check(std::abs(R::dot(forward,up)+std::sin(gaze))<1e-5f,"cast gaze direction");
            }
            for(int j:{0,13,14,15,17,18,19})
                check(!std::memcmp(pose+16*j,next+16*j,64),"spell displaced an arm");
            using R=GuardianRig;
            for(int side=0;side<2;side++) {
                const int joint=side?20:16;
                R::Vec rest{side?.215f:-.215f,-.075f,.040f};
                auto a=pose+joint*16;
                auto b=next+joint*16;
                auto wrist=R::transform(a,rest,1);
                auto err=R::sub(wrist,R::transform(b,rest,1));
                check(R::dot(err,err)<1e-12f,"spell wrist moved");
                const auto &e=clip.emit[k];
                auto axis=R::unit(R::sub({e[3*side],e[3*side+1],e[3*side+2]},wrist));
                for(int col=0;col<3;col++) {
                    const int j=col*4;
                    R::Vec d{a[j]-b[j],a[j+1]-b[j+1],a[j+2]-b[j+2]};
                    check(std::abs(R::dot(axis,d))<1e-6f,"spell emission axis");
                }
            }
        }
        for (bool f : followed) check(f,"missing tip accent");
        check(changed,"missing spell phrasing");
    }
    upload.matrices.slices=std::move(original);
}
static void guardianSockets(const fs::path &path) {
    ActorPackage asset;
    ActorUpload upload;
    std::string err;
    check(readActorPackage(path,asset,upload,err),"guardian package");
    {
        auto it = std::find_if(asset.clips.begin(), asset.clips.end(),
                               [](const auto &c) { return c.name == "Tutorial_Idle"; });
        check(it != asset.clips.end() && it->loop && it->frames >= 2 &&
              it->duration > it->times.back(), "Guardian idle loop fixture");
        const auto &clip = *it;
        const Uint32 stride = Uint32((clip.bones.size() + clip.attachments.size()) * 4);
        WorldActor guide;
        guide.model = "guardian";
        guide.clip = "Tutorial_Idle";
        wild::render::GuidePlan plan;
        guide.bones.assign(16, 1.f);
        guide.glance = .5f;
        check(plan.begin(guide, false, &asset, 0, nullptr) && !plan.clip &&
              guide.bones.empty() && guide.glance == 0, "Hidden guide retained pose");
        check(plan.begin(guide, true, nullptr, 0, nullptr) && !plan.clip, "Pending guide rejected");
        ActorPackage missing;
        check(!plan.begin(guide, true, &missing, 0, nullptr) &&
              !plan.begin(guide, true, &asset, -1, nullptr) &&
              !plan.begin(guide, true, &asset, NAN, nullptr), "Invalid guide accepted");
        const auto frames = it->frames;
        it->frames = 0;
        check(!plan.begin(guide, true, &asset, 0, nullptr), "Empty idle accepted");
        it->frames = frames;
        // Captured local aims 10 ms apart during a close portrait pan.
        // The marker crosses the shoulders before the arm fully extends.
        check(bool(asset.pointing),"Missing guardian pointing rig");
        const auto &rig = *asset.pointing;
        using R = GuardianRig;
        std::vector<float> arm, next;
        rig.sample(arm,37,6.97f*30,{-1.230646f,-1.789636f,-2.187189f},.376157f,true);
        rig.sample(next,37,6.98f*30,{-.491575f,-1.715576f,-1.810767f},.400592f,true);
        for (size_t j : {2u,5u}) {
            const auto &hand = rig.joints[j];
            const auto axis = [&](const std::vector<float> &row) {
                return R::unit(R::transform(row.data()+16*hand.index,hand.axis,0));
            };
            check(R::dot(axis(arm),axis(next))>.97f,"Guide wrist snapped while selecting a hand");
        }
        GuideFlight launch{0,1,0,0,2.4f,6.42f,1,2,0,3};
        check(plan.begin(guide, true, &asset, 0, &launch) && plan.flight == &launch &&
              plan.prepare(guide, nullptr, nullptr) && !guide.bones.empty() &&
              guide.time == launch.time && guide.scale == launch.scale, "Flight without voice");
        check(plan.begin(guide, true, &asset, .2f, nullptr) && plan.clip == &clip && !plan.flight &&
              plan.prepare(guide, nullptr, nullptr) && guide.bones.empty() && !guide.glance &&
              guide.time == .2f && guide.scale == 1, "Silent portrait after flight");
        wild::actors::Sample sample;
        guide.time = float((clip.times.back() + clip.duration) * .5);
        check(wild::actors::sample(asset, guide, sample), "Idle seam sample rejected");
        check(sample.lowerA == clip.baseFloat4 + Uint32(clip.frames - 1) * stride &&
              sample.lowerB == clip.baseFloat4 && sample.fraction > .45f && sample.fraction < .55f,
              "Idle seam did not blend last frame to first");
        guide.time = float(clip.duration + clip.times[1] * .5);
        check(wild::actors::sample(asset, guide, sample) && sample.lowerA == clip.baseFloat4 &&
              sample.lowerB == clip.baseFloat4 + stride && sample.fraction > .45f && sample.fraction < .55f,
              "Idle clock did not resume at first frame");
    }
    {
        auto &clips = asset.clips;
        const size_t a = clips[0].name == "Tutorial_Idle" ? 1 : 0;
        const size_t b = clips[a+1].name == "Tutorial_Idle" ? a+2 : a+1;
        const auto saved = clips[b].name;
        clips[b].name = clips[a].name;
        std::vector<float> scratch;
        check(!casting::prepare(asset, upload, scratch) && scratch.empty(), "duplicate spell accepted");
        clips[b].name = saved;
        auto &clip = clips[a];
        const auto slices = upload.matrices.slices;
        for (int joint : {5,12}) {
            const auto name = clip.bones[joint];
            clip.bones[joint] = "unknown";
            check(casting::prepare(asset, upload, scratch)==4, "unknown feather blocked spell");
            for (size_t k=0;k<clip.frames;++k) {
                float frame[37*16];
                std::memcpy(frame,slices[a].data+k*sizeof frame,sizeof frame);
                casting::shape(frame,clip.emit[k],casting::timing(clip.name,float(clip.times[k])));
                casting::look(frame,casting::eyePitch(clip.name,float(clip.times[k])));
                check(!std::memcmp(frame,upload.matrices.slices[a].data+k*sizeof frame,sizeof frame),
                      "unknown feather changed spell");
            }
            clip.bones[joint] = name;
            upload.matrices.slices = slices;
        }
    }
    for (auto spell : {"Spell_Grow","Spell_Multiply","Spell_Attack","Spell_Shield"}) {
        check(casting::eyePitch(spell,.20f)>.03f,"missing early gaze");
        check(casting::eyePitch(spell,1.55f)==0.f,"cast gaze did not settle");
    }
    check(casting::eyePitch("Spell_Grow",.83f)<0 && casting::eyePitch("Spell_Shield",.84f)<0 &&
          casting::eyePitch("Spell_Multiply",1.f)>0,"spell reactions matched");
    castFrames(asset,upload);
    const auto *old=upload.vertices.slices.front().data;
    std::vector<uint8_t> copy;
    check(prepareGuardianBody(asset,upload,copy)>0,"guardian body profile");
    check(upload.vertices.slices.front().data==copy.data(),"arm upload lifetime");
    int socket[2]={}, eyes[2]={};
    for(size_t i=0;i<copy.size();i+=60) {
        const auto *v=copy.data()+i;
        if (std::memcmp(old+i,v,24)) {
            float before[6], after[6];
            uint16_t joints[2];
            std::memcpy(before,old+i,24);
            std::memcpy(after,v,24);
            std::memcpy(joints,v+32,4);
            const int eye=before[0]>0?1:0;
            check(!std::memcmp(old+i+24,v+24,36) && joints[0]==3+eye && joints[1]==2 &&
                  before[1]>.24f && before[1]<.32f && after[1]==before[1],"guardian eye isolation");
            const float dx=(after[0]-before[0])*(eye?1:-1);
            check(dx>0 && dx<.017f,"guardian gaze direction");
            const float length=after[3]*after[3]+after[4]*after[4]+after[5]*after[5];
            check(std::abs(length-1)<.001f,"guardian eye normal");
            ++eyes[eye];
            continue;
        }
        check(!std::memcmp(old+i+24,v+24,8) && !std::memcmp(old+i+56,v+56,4),"guardian surface changed");
        uint16_t joints[4],original[4];
        float w[4],ow[4],p[3];
        std::memcpy(joints,v+32,8); std::memcpy(w,v+40,16);
        std::memcpy(original,old+i+32,8); std::memcpy(ow,old+i+40,16);
        std::memcpy(p,v,12);
        int side=p[0]>0?1:0, upper=14+4*side;
        float sum=0,hand=0,elbow=0,prior=0;
        for(int k=0;k<4;k++) {
            sum+=w[k];
            check(w[k]>=0,"negative guardian weight");
            if(joints[k]==upper+2) hand+=w[k];
            if(original[k]==upper+2) hand-=ow[k];
            if(joints[k]==upper || joints[k]==upper+1) elbow+=w[k];
            if(original[k]==upper || original[k]==upper+1) prior+=ow[k];
        }
        check(std::abs(sum-1)<.0001f && std::abs(hand)<.00001f,"guardian weight or hand changed");
        if(std::abs(p[0])>.116f && std::abs(p[0])<.145f && p[1]<-.038f && p[1]>-.056f &&
           p[2]>.018f && p[2]<.065f && prior>.02f) {
            check(elbow>.999f,"elbow pulled into cloak");
            ++socket[side];
        }
    }
    check(socket[0] && socket[1],"missing elbow coverage");
    check(eyes[0]==39 && eyes[1]==37,"guardian eye coverage");
    using Vec=GuardianRig::Vec;
    auto vertex=[](const uint8_t *base,Uint32 index) {
        Vec point;
        std::memcpy(point.data(),base+60*index,12);
        return point;
    };
    // Two UV islands meet at this point on the right iris.
    auto iris=vertex(copy.data(),475);
    check(iris==vertex(copy.data(),480) && iris[0]>.057f && iris[0]<.062f,"guardian iris seam");
    const auto *indices=upload.indices.slices.front().data;
    for (Uint32 i=0;i<asset.meshes.front().indices;i+=3) {
        Uint32 face[3];
        std::memcpy(face,indices+4*i,12);
        auto normal=[&](const uint8_t *base){
            auto a=vertex(base,face[0]);
            return GuardianRig::cross(GuardianRig::sub(vertex(base,face[1]),a),
                                      GuardianRig::sub(vertex(base,face[2]),a));
        };
        auto a=normal(old),b=normal(copy.data());
        if (a==b) continue;
        float aa=GuardianRig::dot(a,a),bb=GuardianRig::dot(b,b);
        check(bb>.35f*aa && bb<6.f*aa && GuardianRig::dot(a,b)>.96f*std::sqrt(aa*bb),
              "guardian eye triangle folded or stretched");
    }
}
static void guardianTracksTest(const fs::path &path) {
    GuardianRig rig;
    std::array<float,96> rest{};
    for (size_t i=0;i<6;i++) {
        rig.joints[i]={i,{i<3?-.1f:.1f,.1f*float(i%3),0},{0,1,0}};
        for(int k=0;k<4;k++) rest[16*i+5*k]=1;
    }
    auto previousPose=rest;
    for (int step=-100;step<=100;++step) {
        GuardianRig::Vec aim{step*.003f,.3f,.6f};
        auto pose=rest,reference=rest;
        rig.point(reference.data(),aim,1);
        rig.point(pose.data(),aim,0,true);
        check(pose==rest,"zero point weight");
        rig.point(pose.data(),aim,1,true);
        const size_t lead=step<0?0:48;
        check(!std::memcmp(pose.data()+lead,reference.data()+lead,48*sizeof(float)),"primary aim");
        if (std::abs(step)>55) check(pose==reference,"extra hand outside crossing");
        if (step>-100) for (size_t i=0;i<pose.size();i++)
            check(std::abs(pose[i]-previousPose[i])<.15f,"pointing handoff discontinuity");
        previousPose=pose;
    }
    // Approach a marker behind the portrait without winding the arm
    // all the way back. The target and the settled pose are unchanged.
    for(float side : {-1.f,1.f}) {
        GuardianRig::Vec aim{side*1.3f,-.5f,-1.7f};
        auto direct=rest, early=rest;
        rig.point(direct.data(),aim,.76f);
        rig.point(early.data(),aim,.76f,true);
        const size_t lead=side<0 ? 0 : 48;
        check(std::memcmp(early.data()+lead,direct.data()+lead,48*sizeof(float))!=0,"Missing flight anticipation");
        check(!std::memcmp(early.data()+48-lead,rest.data()+48-lead,48*sizeof(float)),"Other arm joined flight");
        direct=early=rest;
        rig.point(direct.data(),aim,1.f);
        rig.point(early.data(),aim,1.f,true);
        check(direct==early,"Changed final point behind portrait");
    }
    // Wide flight toward a marker behind the portrait. The leading arm
    // must not yield and reclaim the target as the shoulders cross it.
    for (int i=0;i<=12;++i) {
        const float u=i/12.f;
        GuardianRig::Vec aim{-.16f+.57f*u,-1.72f+.8f*u,-7.07f+5.1f*u};
        auto pose=rest;
        rig.point(pose.data(),aim,.66f+.2f*u,true);
        check(!std::memcmp(pose.data(),rest.data(),48*sizeof(float)),"Flight changed leading hand");
        check(std::memcmp(pose.data()+48,rest.data()+48,48*sizeof(float)),"Missing flight reach");
        if (i) for(size_t j=48;j<pose.size();++j)
            check(std::abs(pose[j]-previousPose[j])<.15f,"Guide wrist snapped during flight");
        previousPose=pose;
    }
    auto g=GuardianVoicePose::load(path);
    std::ifstream in(path);
    const auto json=nlohmann::json::parse(in);
    std::vector<std::string> names;
    for (const auto &b:json["bones"]) names.push_back(json["nodes"][b["node"].get<size_t>()]["name"]);
    std::vector<float> sample,base;
    for (const std::string clip:{"Explain","Warning","Enthusiasm"}) {
        g.sample(base,.35,clip,1.34,1);
        g.sample(sample,.35,clip,1.34,1,false,true);
        const auto count=allocation_test::calls;
        for(int i=0;i<16;++i) g.sample(sample,.35,clip,1.34,1,false,true);
        check(count==allocation_test::calls,"heap during guardian accent");
        std::vector<float> portrait,flight;
        const auto phrase=clip=="Explain"?Phrase::Detail:
                          clip=="Warning"?Phrase::Warn:Phrase::Celebrate;
        g.sample(portrait,.35,clip,1.34,1,false,true,0,phrase);
        g.sample(flight,.35,clip,1.34,1,false,true,0,phrase,true);
        const auto before=allocation_test::calls;
        g.sample(portrait,.35,clip,1.34,1,false,true,0,phrase);
        check(before==allocation_test::calls,"heap during phrasing");
        bool hand=false;
        for (size_t j=0;j<names.size();++j) {
            const auto &n=names[j];
            if (n=="Head" || n=="EyeL" || n=="EyeR" || n.rfind("Feather",0)==0) continue;
            check(!std::memcmp(base.data()+16*j,flight.data()+16*j,64),"pointing chain changed");
            if (n=="HandL" || n=="HandR")
                hand|=std::memcmp(base.data()+16*j,portrait.data()+16*j,64)!=0;
        }
        check(hand,"missing portrait hand phrasing");
        // A shoulder lift alone moves the hand in world space. Check the
        // change relative to its own forearm, independent of that lift.
        g.sample(portrait,.5,clip,2.,1,false,true,0,Phrase::Main);
        g.sample(flight,.5,clip,2.,1,false,true,0,Phrase::Main,1.f);
        for (size_t j=1;j<names.size();++j) if (names[j]=="HandL" || names[j]=="HandR") {
            auto relative=[&](const auto &pose,int col,int row){
                const auto *a=pose.data()+16*(j-1)+4*col;
                const auto *b=pose.data()+16*j+4*row;
                return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
            };
            float delta=0;
            for (int col=0;col<3;++col) for (int row=0;row<3;++row) {
                const auto d=relative(portrait,col,row)-relative(flight,col,row);
                delta+=d*d;
            }
            check(delta>.006f && delta<.05f,"Missing or excessive palm follow-through");
        }
        g.sample(flight,.35,clip,1.34,1,true,true,0,phrase);
        g.sample(portrait,.35,clip,1.34,1,true,false);
        check(flight==portrait,"reduced phrasing");
        int changed=0;
        for (size_t j=0;j<names.size();++j) {
            if (!std::memcmp(base.data()+16*j,sample.data()+16*j,64)) continue;
            const auto &n=names[j];
            check(n=="Head" || n=="EyeL" || n=="EyeR" || n.rfind("Feather",0)==0,
                  "accent altered pointing, mantle or root");
            ++changed;
        }
        check(changed>=3,"missing speech motion");
        g.sample(sample,.35,clip,1.34,1,true,true);
        g.sample(base,.35,clip,1.34,1,true,false);
        check(base==sample,"reduced speech changed");
        g.sample(sample,.35,clip,1.34,0,false,true);
        g.sample(base,.35,clip,1.34,0);
        check(base==sample,"silent gesture moved");
        std::cout<<clip<<" changed head family "<<changed<<" joints\n";
    }
}
static void cadence() {
    const auto early=accent("Explain",.10f,1);
    const auto returning=accent("Explain",.57f,1);
    check(early.eyes<0 && returning.eyes>0,"guide gaze should return");
    check(accent("Warning",.24f,1).innerTips<0 && !accent("Warning",.24f,1).tips,
          "feather timing collapsed");
    std::vector<WorldActor> people(1);
    auto &p=people[0];
    p.faceTraits=42;
    for (auto model:{"olderMale","olderFemale","youngMale","youngFemale"}) {
        p.model=model;
        p.clip="water";
        p.temperament=0;
        contact(people,"splash",0,0,.165f);
        if (p.model=="olderMale") {
            check(p.blink>.50f && p.blink<.53f,"splash sealed the older man's eyes");
            p.blink=1;
            contact(people,"splash",0,0,.165f);
            check(p.blink==1,"splash suppressed spontaneous blink");
        } else check(p.blink>.72f,"missing splash squeeze");
        p.blink=p.gazeY=p.mouth=0;
        contact(people,"splash",0,0,.549f);
        check(!p.blink && !p.gazeY && !p.mouth,"contact cut at end");
        p.clip="idle";
        acknowledge(p,Notice::repair,.20f);
        check(p.gazeY<-.12f && !p.torsoTilt,"eyes must lead shoulders");
        p.gazeY=p.lift=0;
    }
    for (auto species:{"lion","hyena","warthog","buffalo","rhino"}) {
        for (uint64_t id=1;id<=256;++id) {
            const auto approach=reaction(State::enter,species,id,.44);
            const auto waiting=reaction(State::pause,species,id,.44);
            const auto forward=reaction(State::enter,species,id,1.9);
            check(std::abs(approach.yaw)>.001f &&
                  approach.roll*waiting.roll<=0,"entrance repeated waiting posture");
            check(!forward.pitch && !forward.yaw && !forward.roll,"entrance did not settle");
            const auto peak=reaction(State::leave,species,id,.52);
            const auto end=reaction(State::leave,species,id,1.9);
            check(std::abs(peak.yaw)>.0001f,"missing departure check");
            check(!end.pitch && !end.yaw && !end.roll,"departure cut at end");
        }
    }
}
static void spells() {
    check(!castExpression("Tutorial_Idle",.7f),"cast expression leaked into guide");
    check(castExpression("Spell_Attack",.21f).focus>castExpression("Spell_Attack",.31f).focus,
          "attack release");
    check(castExpression("Spell_Attack",.3f).focus>.4f,"attack focus");
    check(castExpression("Spell_Shield",1.24f).joy>.13f,"shield release");
    check(castExpression("Spell_Grow",1.f).joy>.4f,"growth");
    check(castExpression("Spell_Multiply",.61f).surprise>.35f,"multiply");
    const auto count=allocation_test::calls;
    for (auto clip:{"Spell_Attack","Spell_Shield","Spell_Grow","Spell_Multiply"}) {
        check(!castExpression(clip,0) && !castExpression(clip,2.2f),"spell boundaries");
        for (int i=0;i<220;++i) {
            const auto e=castExpression(clip,.01f*i);
            check(e.focus+e.surprise+e.joy<=.5f && e.weight("blink_R")==0 &&
                  e.weight("viseme_E")==0,"cast expression exceeded its channel");
        }
    }
    check(count==allocation_test::calls,"heap during spell");
}
static void workers() {
    std::vector<WorldActor> people(2);
    for (const char* model:{"olderMale","olderFemale","youngMale","youngFemale"}) {
        WorldActor a;
        a.model=model; a.id="worker-1";a.faceTraits=42;a.clip="idle";a.x=1; a.time=1.2f;
        for (auto task : {"plant", "water"}) {
            auto quiet = a;
            quiet.clip = task;
            quiet.load.field = true;
            quiet.temperament = 0;
            auto warm = quiet;
            warm.temperament = 255;
            for (float time : {0.f, 1.8f, 2.2f, 3.35f}) {
                quiet.time = warm.time = time;
                expressWork(quiet, false, 12.);
                expressWork(warm, false, 12.);
                check(quiet.gazeX == warm.gazeX && quiet.gazeY == warm.gazeY &&
                      quiet.blink == warm.blink && quiet.mouth == warm.mouth,
                      "temperament moved the crop target or opened a stream");
                if (time == 1.8f || time == 2.2f)
                    check(warm.smile > quiet.smile + .10f, "identical field smiles");
                else
                    check(warm.smile == quiet.smile, "field smile outlasted the task");
            }
        }
        people[0]=people[1]=a;
        auto& first=people[0];auto& second=people[1];
        second.id="worker-2";second.x=2;
        acknowledge(first,Notice::arrival,.37f);
        check(first.smile>0 && first.lift>0,"welcome");
        acknowledge(second,Notice::repair,.37f);
        check(second.lift<0 && second.gazeY<0,"inspect");
        first=a;
        acknowledge(first,Notice::blessing,.39f);
        check(first.gazeY>0 && first.mouth>0,"wonder");
        first=a;
        acknowledge(first,Notice::arrival,1.1f);
        check(!first.mouth && !first.lift && !first.smile,"notice did not settle");
        second=a;
        first.smile=second.smile=1;
        reply(first,second,.32f,.4f,.9f);
        check(first.mouth && !second.mouth,"listener interrupted talker");
        reply(first,second,.9f,.4f,.9f);
        check(second.mouth,"listener missed response");
        first=second=a;second.id="worker-2";second.x=1.3f;
        first.clip=second.clip="water";
        const auto count=allocation_test::calls;
        for (int i=0;i<32;++i) contact(people,"splash",1,0,.17f);
        check(allocation_test::calls==count && first.blink>0 && !second.blink,"contact ownership");
        check(first.time==1.2f && first.x==1 && !first.glance && !first.lift && !first.torsoTurn,"task mutated");
        first.blink=0; first.recoveryExit=.5f;
        contact(people,"splash",1,0,.17f);
        check(!first.blink,"recovery interrupted");
        // The closer neighbour faces a different crop. Keep the reaction
        // on the worker who actually faces this plant in either draw order.
        for (auto kind : {"splash", "seed", "soil"}) {
            first = second = a;
            first.clip = second.clip = std::string_view(kind) == "splash" ? "water" : "plant";
            second.id = "worker-2";
            first.z = -.83f;
            second.z = .76f;
            for (int pass = 0; pass < 2; ++pass) {
                ContactOwners owners{};
                contact(people, kind, 1, 0, .14f, 20., &owners);
                auto &owner = people[pass];
                auto &other = people[1 - pass];
                check(owner.gazeY < 0 && !other.gazeY, "Neighbour facing another crop stole the reaction");
                owner.gazeY = 0;
                owner.yaw = 3.14159f;
                other.yaw = 3.14159f;
                contact(people, kind, 1, 0, .17f, 20., &owners);
                check(owner.gazeY < 0 && !other.gazeY, "Crop contact changed owner during gesture");
                owner.gazeY = owner.yaw = other.yaw = 0;
                std::swap(first, second);
            }
        }
    }
}
static void beasts(const fs::path& path) {
    {
        ActorPackage pack;
        pack.clips.resize(2);
        pack.materials.resize(1);
        ActorMesh mesh;
        for (auto &clip : pack.clips) {
            clip.duration = 1.;
            clip.frames = 2;
            clip.layers = 1;
            clip.times = {0., .5};
            clip.bones = {"Hips"};
        }
        pack.clips[0].name = "Walking";
        pack.clips[1].name = "Running";
        pack.clips[1].baseFloat4 = 8;
        WorldActor a;
        a.model = "hyena";
        a.clip = "run";
        a.time = .25f;
        wild::actors::Sample sample;
        for (int mode : {0, 1, 2, 0}) {
            a.motionId = mode == 1 ? 17 : 0;
            a.bones.resize(mode == 2 ? 16 : 0);
            wild::actors::Pose p{};
            wild::actors::Material material{};
            check(wild::actors::sample(pack, a, sample) &&
                  wild::actors::uniforms(pack, a, sample, mesh, p, material, -1, -1, false, false, 44),
                  "animal palette switch");
            if (mode)
                check(sample.clip == &pack.clips.front() && !sample.fraction &&
                      p.offsets[0] == 44 && p.offsets[1] == 44 && p.offsets2[0] == 44 &&
                      p.offsets2[1] == 44 && !p.timing[1] && !p.timing[2], "live palette rows");
            else
                check(sample.clip == &pack.clips[1] && p.offsets[0] == 8 && p.offsets[1] == 12 &&
                      p.timing[1] == .5f, "lost packed animal phase");
        }
        using namespace wild::render;
        const unsigned id = wild::actors::actorIndex(a.model);
        PreparedActor prepared;
        ActorSurface surface{-1,-1,false,false,44,nullptr,nullptr};
        auto addMesh = [&](int alpha, bool rigged) {
            mesh.material = Uint32(pack.materials.size());
            mesh.rigged = rigged;
            mesh.attachment = rigged ? "" : "prop";
            auto &mat = pack.materials.emplace_back();
            mat.alpha = alpha;
            pack.meshes.push_back(mesh);
            pack.passes.include(mat, rigged);
        };
        pack.clips[1].attachments.push_back("prop");
        addMesh(2,false);
        a.bones.resize(16);
        check(!prepared.prepare(id,pack,a,nullptr,surface),"Live actor accepted only an attachment");
        addMesh(1,true);
        check(prepared.prepare(id,pack,a,nullptr,surface) && prepared.passes.includes(MaterialPass::opaque) &&
              !prepared.passes.includes(MaterialPass::blended),"Hidden prop activated transparent layer");
        addMesh(2,true);
        addMesh(0,true);
        for (bool live : {true,false}) {
            a.bones.resize(live ? 16 : 0);
            check(prepared.prepare(id,pack,a,nullptr,surface),"Mixed actor");
            std::vector<unsigned> deferred, immediate;
            std::vector<ActorDraw> all;
            actorMeshes(prepared,MaterialPass::all,[&](const auto &draw){ all.push_back(draw); });
            for (auto pass : materialOrder) {
                for (const auto &draw : all)
                    if (draw.blended == (pass == MaterialPass::blended)) deferred.push_back(draw.mesh);
                if (prepared.passes.includes(pass))
                    actorMeshes(prepared,pass,[&](const auto &draw){ immediate.push_back(draw.mesh); });
            }
            const auto expected = live ? std::vector<unsigned>{1,3,2} : std::vector<unsigned>{1,3,0,2};
            check(deferred==expected && immediate==expected,"Material order changed");
        }
        a.gazeY=std::numeric_limits<float>::quiet_NaN();
        check(!prepared.prepare(id,pack,a,nullptr,surface),"Nonfinite gaze accepted at admission");
    }
    motion::AnimalBank bank;
    motion::AnimalDraw draw;
    WorldFrame terrain;
    std::vector<WorldActor> actors;
    bank.open(path);
    for(const char *name:{"lion","buffalo","rhino","hyena","warthog"}) {
        WorldActor a;
        a.model=name;a.sampleId=actors.size()+41;a.clip="walk";a.time=.23f;a.x=float(a.sampleId);a.yaw=.88f;
        actors.push_back(a);
        bank.request(name);
    }
    const auto timeout=std::chrono::steady_clock::now()+std::chrono::seconds(10);
    for(const auto &a:actors) {
        while (!bank.request(a.model)) {
            bank.poll();
            check(!bank.failed() && std::chrono::steady_clock::now()<timeout,"bank load");
            std::this_thread::sleep_for(std::chrono::milliseconds(1));
        }
        const auto &asset=bank.request(a.model)->asset();
        HeadChain head(asset);
        std::cout<<a.model<<" head="<<head.ready()<<" joints="<<asset.rig.jointCount()<<std::endl;
        check(head.ready(),"unrecognized chain");
    }
    check(draw.prepare(bank,terrain,actors,{},1),"base");
    auto *b=draw.batch();
    check(b && b->size()==actors.size(),"missing rows");
    std::vector<motion::JointMatrix> original(b->data(),b->data()+b->used());
    auto same=[&]{return !std::memcmp(b->data(),original.data(),original.size()*64);};
    for (auto &a:actors) a.stance=State::pause;
    check(draw.prepare(bank,terrain,actors,{},2) && same(),"enter changed before cue");
    const auto count=allocation_test::calls;
    for (int i=0;i<24;++i) check(draw.prepare(bank,terrain,actors,{},2.42),"repeat");
    check(count==allocation_test::calls,"heap during animal beat");
    for(size_t i=0;i<actors.size();++i) {
        const auto &a=actors[i];
        auto *sampler=bank.request(a.model);
        const auto &asset=sampler->asset();
        int changed=0;
        for(size_t j=0;j<b->count(i);++j) {
            const size_t k=b->offset(i)+j;
            check(!std::memcmp(&original[k],sampler->actorPalette().data+j,64),"sampler mutated");
            if (!std::memcmp(b->data()+k,&original[k],64)) continue;
            const auto &name=asset.jointNames[j];
            check(name=="Neck" || name=="Head" || name=="Head_top","non-head movement");
            ++changed;
        }
        check(changed==3,"missing animal accent");
        check(b->origin(i)==sampler->actorPalette().origin && a.time==.23f,"placement or time changed");
    }
    check(draw.prepare(bank,terrain,actors,{},4.5) && same(),"animal did not settle");
    for (auto &a:actors) a.stance=State::leave;
    check(draw.prepare(bank,terrain,actors,{},5) && draw.prepare(bank,terrain,actors,{},5.44) && !same(),"withdrawal");
    for (auto &a:actors) a.stance=State::none;
    check(draw.prepare(bank,terrain,actors,{},5.44) && same(),"disabled pose still changed");
    draw.clear();
    for (auto &a:actors) { a.stance=State::enter; a.clip="run"; a.time=.44f; }
    check(draw.prepare(bank,terrain,actors,{},6.) && draw.prepare(bank,terrain,actors,{},6.44),"run");
    std::memcpy(original.data(),draw.batch()->data(),original.size()*64);
    for (auto &a:actors) { a.stance=State::pause; a.clip="walk"; a.time=0; }
    const auto stopCount=allocation_test::calls;
    check(draw.prepare(bank,terrain,actors,{},6.45),"arrival stop");
    auto close=[&] {
        for (size_t j=0;j<original.size();++j)
            for (size_t k=0;k<16;++k)
                if (std::abs(original[j].v[k]-draw.batch()->data()[j].v[k])>.0001f) return false;
        return true;
    };
    check(close(),"arrival snapped to walking");
    check(draw.prepare(bank,terrain,actors,{},6.54) && !close(),"arrival did not progress");
    std::memcpy(original.data(),draw.batch()->data(),original.size()*64);
    check(draw.prepare(bank,terrain,actors,{},6.54) && close(),"arrival changed on repeat");
    check(stopCount==allocation_test::calls,"heap during arrival stop");
    check(draw.prepare(bank,terrain,actors,{},6.65) && !close(),"arrival did not settle");
    // A new physical owner cancels the last run pose, even before its
    // palette becomes available. Resuming the same id must start at rest.
    draw.clear();
    check(draw.prepare(bank,terrain,actors,{},7.),"rest reference");
    std::memcpy(original.data(),draw.batch()->data(),original.size()*64);
    for (auto &a:actors) { a.stance=State::enter; a.clip="run"; a.time=.44f; }
    check(draw.prepare(bank,terrain,actors,{},7.1),"repeat run");
    for (auto &a:actors) { a.stance=State::pause; a.clip="walk"; a.time=0; }
    check(draw.prepare(bank,terrain,actors,{},7.14) && !close(),"missing new transition");
    std::array<motion::ActorPalette,5> owners{};
    check(owners.size()==actors.size(),"actor count");
    for (size_t i=0;i<owners.size();++i) owners[i].id=actors[i].sampleId;
    check(draw.prepare(bank,terrain,actors,{},7.15,owners.data(),owners.size()) &&
          !draw.batch(),"pending physical owners retained the running pose");
    check(draw.prepare(bank,terrain,actors,{},7.16) && close(),"stale arrival after physical ownership");
    check(draw.prepare(bank,terrain,actors,{},9.66) && close(),"watch started before settling");
    bool looked=false;
    const auto watchCount=allocation_test::calls;
    for (int i=0;i<36;++i) {
        check(draw.prepare(bank,terrain,actors,{},9.76+i*.1),"waiting pose");
        if (!close()) looked=true;
    }
    check(looked && watchCount==allocation_test::calls,"missing watch or heap during wait");
    check(draw.prepare(bank,terrain,actors,{},18.16) && !close(),"missing return glance");
    for (auto &a:actors) a.stance=State::none;
    check(draw.prepare(bank,terrain,actors,{},18.16) && close(),"watch survived disabled acting");
    // Confirmed actions only. The physical consumer keeps its original batch.
    auto links=std::make_unique<BeastLinks>();
    draw.clear();
    auto show=[&](double now,bool enabled=true) {
        check(draw.prepare(bank,terrain,actors,{},now),"link source");
        return links->present(bank,terrain,actors,draw.batch(),{},nullptr,0,now,enabled);
    };
    for(auto &a:actors){a.clip="walk";a.time=.36f;a.stance=State::none;}
    auto canonical=[&](double now,bool enabled=true) {
        const auto *shown=show(now,enabled);
        return shown==draw.batch();
    };
    for (auto clip : {"Weapon_Combo", "Weapon_Combo_2"}) {
        draw.clear();
        links->clear();
        for (auto &a : actors) {
            a.clip = clip;
            a.time = float(animation::actionDuration(a.model, clip)) - .016f;
        }
        check(canonical(18.), "unexpected hold on single strike");
        std::memcpy(original.data(),draw.batch()->data(),original.size()*64);
        for (auto &a : actors) a.time = 0;
        auto calls = allocation_test::calls;
        const auto *shown = show(18.016);
        check(shown != draw.batch() && calls == allocation_test::calls, "missing cloth link or allocation");
        bool changed = false;
        for (size_t i = 0; i < actors.size(); ++i) {
            const auto &asset = bank.request(actors[i].model)->asset();
            for (size_t j = 0; j < shown->count(i); ++j) {
                size_t at = shown->offset(i) + j;
                if (actors[i].model == "rhino" && !asset.jointNames[j].compare(0, 10, "ClothRear_")) {
                    for (int k = 0; k < 16; ++k)
                        check(std::abs(shown->data()[at].v[k] - original[at].v[k]) < .04f, "cloth snap");
                    changed |= std::memcmp(shown->data()+at, draw.batch()->data()+at, 64) != 0;
                } else
                    check(!std::memcmp(shown->data()+at, draw.batch()->data()+at, 64), "strike or support changed");
            }
        }
        check(changed, "missing rhino cloth");
        for (auto &a : actors) a.time = .11f;
        check(!canonical(18.126), "early cloth release");
        for (auto &a : actors) a.time = .22f;
        check(canonical(18.236), "late cloth release");
    }
    links->clear();
    draw.clear();
    for(auto &a:actors){a.clip="walk";a.time=.36f;}
    check(canonical(19.),"unexpected blend on first sight");
    std::memcpy(original.data(),draw.batch()->data(),original.size()*64);
    for(auto &a:actors){a.clip="Weapon_Combo";a.time=0;}
    const auto prior=allocation_test::calls;
    const auto *out=show(19.01);
    check(out!=draw.batch() && out->used()==original.size(),"missing attack entry");
    for(size_t j=0;j<original.size();j++) for(int k=0;k<16;k++)
        check(std::abs(original[j].v[k]-out->data()[j].v[k])<.0001f,"attack entry snap");
    check(allocation_test::calls==prior,"heap during attack link");
    std::reverse(actors.begin(),actors.end());
    for(auto &a:actors)a.time=.05f;
    out=show(19.06);
    check(out!=draw.batch(),"reordered attack");
    for(size_t i=0;i<actors.size();i++)
        check(out->id(i)==actors[i].sampleId && out->origin(i)==draw.batch()->origin(i) &&
              out->offset(i)==draw.batch()->offset(i) && out->count(i)==draw.batch()->count(i),"link identity");
    auto id=actors[1].sampleId;
    motion::ActorPalette owner{id,draw.batch()->origin(1),original.data(),draw.batch()->count(1)};
    check(draw.prepare(bank,terrain,actors,{},19.07,&owner,1),"link physical reference");
    out=links->present(bank,terrain,actors,draw.batch(),{},&owner,1,19.07,true);
    check(out!=draw.batch() && !std::memcmp(out->data()+out->offset(1),owner.data,owner.count*64),
          "link overrode physical pose");
    for(auto &a:actors)a.time=.15f;
    show(19.16);
    for(auto &a:actors)a.time=.23f;
    check(canonical(19.24),"link changed attack contact");
    for(auto &a:actors){a.clip="run";a.stance=State::leave;a.time=.2f;}
    check(!canonical(19.25),"missing retreat");
    check(canonical(19.26,false) && canonical(19.27),"stale disabled link");
    for(auto &a:actors){a.clip="Weapon_Combo_2";a.time=.42f;}
    check(canonical(19.29),"late attack restarted");
    // A second transition must start at the displayed pose even if the
    // preceding gait or wind-up has not reached its target yet.
    for (auto initial : {"walk","Weapon_Combo"}) {
        draw.clear();
        links->clear();
        for (auto &a:actors) {
            a.clip="run"; a.time=.22f; a.stance=State::none; a.gaitSample=-1;
        }
        show(19.40);
        for (auto &a:actors) {a.clip=initial; a.time=0;}
        show(19.42);
        for (auto &a:actors) a.time=.05f;
        out=show(19.47);
        std::memcpy(original.data(),out->data(),original.size()*64);
        for (auto &a:actors) {a.clip="Charged_Upward_Slash"; a.time=0;}
        const auto count=allocation_test::calls;
        out=show(19.49);
        check(count==allocation_test::calls,"heap while interrupting");
        for (size_t j=0;j<original.size();++j)
            for(int k=0;k<16;k++)
                check(std::abs(original[j].v[k]-out->data()[j].v[k])<.0001f,"snap on interrupted blend");
        for (auto &a:actors) a.time=.24f;
        check(canonical(19.59),"interrupted blend reached contact");
    }
    // A contested route can stop Walking without a clip change. It may
    // also reopen before the stop has finished, at the preserved phase.
    for (auto stance : {State::none, State::pause}) {
        draw.clear();
        links->clear();
        for (auto &a:actors) {
            a.clip="walk"; a.time=.38f; a.stance=stance; a.gaitSample=-1;
        }
        out=show(19.62);
        std::memcpy(original.data(),out->data(),original.size()*64);
        const auto calls=allocation_test::calls;
        for (auto &a:actors) {a.stance=State::pause; a.time=0;}
        out=show(19.64);
        auto retained=[&]() {
            for (size_t j=0;j<original.size();++j)
                for(int k=0;k<16;k++)
                    if(std::abs(original[j].v[k]-out->data()[j].v[k])>=.0001f)return false;
            return true;
        };
        check(retained(),"Walking snapped when the route closed");
        out=show(19.71);
        std::memcpy(original.data(),out->data(),original.size()*64);
        for (auto &a:actors) {a.stance=stance; a.time=.41f;}
        out=show(19.73);
        check(retained(),"Short wait snapped when the route reopened");
        double time = 19.73;
        for (int n = 0; n < 8; ++n) {
            out = show(time += .055);
            std::memcpy(original.data(), out->data(), original.size() * 64);
            for (auto &a : actors) {
                a.stance = n % 2 ? stance : State::pause;
                a.time = n % 2 ? .41f : 0.f;
            }
            out = show(time += .015);
            check(retained(), "Repeated route stops lost the displayed pose");
        }
        check(calls==allocation_test::calls,"Allocation during route stop");
    }
    // Losing the first attack sample must not discard the remainder
    // of the wind-up. Compare against seeing the transition from time zero.
    for (auto clip : {"Right_Hand_Sword_Slash", "Charged_Upward_Slash", "Weapon_Combo", "Weapon_Combo_2"}) {
        for (double gap : {.064, .08, .1}) {
            for (bool missed : {false, true}) {
                draw.clear();
                links->clear();
                for (auto &a : actors) {
                    a.clip = "walk";
                    a.time = .38f;
                    a.stance = State::none;
                    a.gaitSample = -1;
                }
                show(25.);
                for (auto &a : actors) { a.clip = clip; a.time = 0; }
                if (!missed) show(25.01);
                for (auto &a : actors) a.time = float(gap);
                const auto calls = allocation_test::calls;
                const auto *shown = show(25.01 + gap);
                check(shown->used() == original.size() && calls == allocation_test::calls,
                      "delayed attack batch");
                if (!missed)
                    std::memcpy(original.data(), shown->data(), original.size() * 64);
                else
                    for (size_t j = 0; j < original.size(); ++j)
                        for (int k = 0; k < 16; ++k)
                            check(std::abs(shown->data()[j].v[k] - original[j].v[k]) < .0001f,
                                  "missed attack preparation");
                for (auto &a : actors) a.time = .22f;
                check(canonical(25.23), "late preparation changed hit pose");
            }
        }
    }
    // Three 25 Hz intervals must behave identically at different clock origins.
    for (double base : {1.,60.,600.,7200.}) {
        for (double gap : {.119,.120,.121}) {
            draw.clear();
            links->clear();
            for(auto &a:actors){a.clip="walk";a.stance=State::none;a.time=.38f;a.gaitSample=-1;}
            show(base);
            for(auto &a:actors){a.clip="Weapon_Combo";a.time=0;}
            check(canonical(base+gap)==(gap>.120),"Unstable beast link deadline");
            for(int i=1;i<=5;i++) {
                for(auto &a:actors)a.time=i*.04f;
                show(base+gap+i*.04);
            }
            for(auto &a:actors)a.time=.24f;
            check(canonical(base+gap+.24),"Delayed link changed attack contact");
        }
    }
    // On the flat fixture each hoof must clear the ground while the
    // other supports the body. Probe the actual skinned support points.
    draw.clear(); links->clear();
    for(auto &a:actors){a.clip="walk";a.stance=State::pause;a.time=0;a.gaitSample=-1;}
    for(int tick=0;tick<=34;++tick){
        out=show(18.9+.02*tick);
        if(tick!=24 && tick!=34)continue;
        size_t i=0;
        while(i<actors.size() && actors[i].model!="warthog")++i;
        check(i<actors.size() && actors[i].sampleId==45,"hoof fixture");
        const auto pack=bank.share(actors[i].model);
        double low[2]={100,100};
        for(const auto &p:pack->support.feet){
            const auto peak=std::max_element(p.weights.begin(),p.weights.end())-p.weights.begin();
            const auto side=pack->asset.jointNames[p.joints[peak]]=="LeftFoot";
            double y=0;
            for(int k=0;k<4;++k){
                const auto &m=out->data()[out->offset(i)+p.joints[k]].v;
                y+=p.weights[k]*(m[1]*p.position[0]+m[5]*p.position[1]+m[9]*p.position[2]+m[13]+out->origin(i)[1]);
            }
            low[side]=std::min(low[side],y-1.);
        }
        check(low[tick==34]>.045 && low[tick!=34]>.009 && low[tick!=34]<.03,"warthog hoof slide");
    }
    // Two consecutive arrivals must not begin the same step on one
    // 25 Hz frame. Test the actual hoof palette across the delay wrap.
    {
        const auto pack=bank.share("warthog");
        const auto &names=pack->asset.jointNames;
        const auto foot=std::find(names.begin(),names.end(),"RightFoot");
        check(foot!=names.end(),"Missing right hoof");
        const auto j=size_t(foot-names.begin());
        std::vector<WorldActor> herd(14);
        for(size_t i=0;i<herd.size();++i){
            auto &a=herd[i];
            a.model="warthog";a.sampleId=2600+i;a.clip="walk";a.stance=State::pause;
        }
        draw.clear();links->clear();
        std::array<int,14> onset{};
        std::array<motion::JointMatrix,14> rest{};
        for(int tick=0;tick<=13;++tick){
            const double t=19.+.04*tick;
            check(draw.prepare(bank,terrain,herd,{},t),"Herd fixture");
            const auto count=allocation_test::calls;
            out=links->present(bank,terrain,herd,draw.batch(),{},nullptr,0,t,true);
            check(out && out->size()==herd.size() && count==allocation_test::calls,"Herd palette");
            for(size_t i=0;i<herd.size();++i){
                const auto &m=out->data()[out->offset(i)+j];
                if(!tick)rest[i]=m;
                if(!onset[i] && std::memcmp(&rest[i],&m,sizeof m))onset[i]=tick;
            }
        }
        for(size_t i=1;i<herd.size();++i)
            check(onset[i] && onset[i-1] && onset[i]!=onset[i-1],"Synchronized adjacent hooves");
    }
    // Hold a lateral bank through the step. Only a higher first
    // landing can use the flat-ground swing. Compare local rotation
    // columns, leaving the height correction to the terrain solver.
    {
        const auto pig=std::find_if(actors.begin(),actors.end(),[](const auto &a){return a.model=="warthog";});
        std::vector<WorldActor> one{*pig};
        one[0].x=one[0].z=one[0].yaw=0;
        struct Banked {
            float grade;
            float heightAt(float x,float) const {return 1.f+grade*x;}
        };
        std::vector<motion::JointMatrix> flat;
        for(float grade:{0.f,-.05f,.05f,-.08f}){
            draw.clear();links->clear();
            for(int tick=0;tick<=24;++tick){
                const double t=19.+.02*tick;
                check(draw.prepare(bank,terrain,one,{},t),"bank fixture");
                out=links->present(bank,Banked{grade},one,draw.batch(),{},nullptr,0,t,true);
                check(out && out->size()==1,"bank support");
            }
            if(!grade)flat.assign(out->data(),out->data()+out->used());
            check(flat.size()==out->used(),"bank palette");
            bool sameSwing=true;
            for(size_t j=0;j<flat.size();++j)
                sameSwing &= !std::memcmp(flat[j].v.data(),out->data()[j].v.data(),12*sizeof(float));
            check(sameSwing==(grade<=0 && grade>=-.06f),"wrong hoof on bank");
        }
    }
    // A natural wrap while still following a waiting route needs no stop.
    draw.clear();links->clear();
    for(auto &a:actors){
        a.clip="walk";a.stance=State::pause;
        a.time=float(animation::actionDuration(a.model,"Walking"))-.02f;
    }
    show(19.80);
    for(auto &a:actors)a.time=0;
    check(canonical(19.82),"Waiting stride wrap started a stop");
    for(auto &a:actors)a.time=.02f;
    check(canonical(19.84),"Waiting stride wrap started a departure");
    for(auto &a:actors){a.stance=State::none;a.time=.25f;}
    show(19.86);
    for(auto &a:actors){a.stance=State::pause;a.time=0;}
    check(canonical(19.88,false),"Reduced motion retained a stop");
    check(canonical(19.90),"Disabled stop survived reactivation");
    draw.clear();links->clear();
    for(auto &a:actors){a.clip="walk";a.stance=State::pause;a.time=0;a.yaw=3.11f;}
    check(canonical(20.),"settled too early");
    const auto waitingCalls=allocation_test::calls;
    bool followed[5]{};
    for(int tick=1;tick<=140;++tick){
        out=show(20.+tick*.04);
        if(tick==30)std::memcpy(original.data(),out->data(),original.size()*64);
        if(tick<31)continue;
        for(size_t i=0;i<actors.size();++i){
            auto resident=bank.share(actors[i].model);
            const auto &names=resident->asset.jointNames;
            for(size_t j=0;j<names.size();++j){
                const auto k=out->offset(i)+j;
                if(names[j]=="LeftFoot" || names[j]=="RightFoot")
                    for(int axis=0;axis<16;++axis)
                        check(std::abs(out->data()[k].v[axis]-original[k].v[axis])<.00001f,"drifting foot");
                if(names[j]=="Spine1" && std::memcmp(&original[k],out->data()+k,64))followed[i]=true;
            }
        }
    }
    for(bool f:followed)check(f,"no chest follow");
    check(waitingCalls==allocation_test::calls,"heap while watching");
    std::memcpy(original.data(),out->data(),original.size()*64);
    for(auto &a:actors){a.clip="run";a.stance=State::leave;a.time=.2f;a.yaw=-2.68f;}
    out=show(25.64);
    for(size_t j=0;j<original.size();j++)for(int k=0;k<16;k++)
        check(std::abs(original[j].v[k]-out->data()[j].v[k])<.0001f,"snap leaving wait");
    show(25.74);show(25.84);
    check(canonical(25.88),"stale turn");
    // A missed display update must not put a settled foot back on
    // Walking key zero or replay a second arrival.
    draw.clear();links->clear();
    for(auto &a:actors){a.clip="walk";a.stance=State::pause;a.time=0;}
    for(int tick=0;tick<=30;++tick) out=show(26.+tick*.04);
    std::memcpy(original.data(),out->data(),original.size()*64);
    out=show(27.4);
    for(size_t i=0;i<actors.size();++i){
        auto resident=bank.share(actors[i].model);
        const auto &names=resident->asset.jointNames;
        for(size_t j=0;j<names.size();++j)
            if(names[j]=="LeftFoot" || names[j]=="RightFoot") {
                const auto k=out->offset(i)+j;
                check(!std::memcmp(&original[k],out->data()+k,64),"Foot reset after a missed wait frame");
            }
    }
    draw.clear();links->clear();
    double clock=28;
    for(const char *clip:{"walk","run"}){
        for(auto &a:actors){a.clip=clip;a.time=0;a.stance=State::none;a.gaitSample=-1;}
        check(canonical(clock),"first stride");
        std::memcpy(original.data(),draw.batch()->data(),original.size()*64);
        for(auto &a:actors)a.time=float(animation::actionDuration(a.model,motion::actionName(a.clip)));
        const auto count=allocation_test::calls;
        for(int i=1;i<=2;++i){
            out=show(clock+i*.01);
            check(out!=draw.batch(),"missing stride closure");
            for(size_t j=0;j<original.size();++j)for(int k=0;k<16;++k)
                check(std::abs(original[j].v[k]-out->data()[j].v[k])<.0002f,"stride seam");
            if(i==1)for(auto &a:actors){a.gaitSample=a.time;a.time=.02f;}
        }
        check(count==allocation_test::calls,"heap at stride seam");
        for(auto &a:actors){a.clip="Weapon_Combo";a.time=0;}
        out=show(clock+.03);
        for(size_t j=0;j<original.size();++j)for(int k=0;k<16;++k)
            check(std::abs(original[j].v[k]-out->data()[j].v[k])<.0002f,"stride into attack");
        check(canonical(clock+.04,false),"stride while disabled");
        clock+=1;
    }
    // A continuous lion walk carries the swinging paw past the loop.
    {
        const auto saved=actors;
        draw.clear(); links->clear();
        for(auto &a:actors){
            a.clip="walk"; a.stance=State::none; a.gaitSample=-1; a.yaw=0;
            a.time=float(animation::actionDuration(a.model,motion::actionName(a.clip)))-.08f;
        }
        show(28.);
        for(auto &a:actors){a.time+=.04f;a.z+=.06f;}
        show(28.04);
        const auto calls=allocation_test::calls;
        for(float t:{0.f,.04f,.08f,.12f}){
            for(auto &a:actors){a.time=t;a.z+=.06f;}
            const auto *seen=show(28.08+t);
            check(seen && seen!=draw.batch(),"missing lion paw lift");
            for(size_t i=0;i<actors.size();++i) if(actors[i].model=="lion"){
                const auto *p=seen->data()+seen->offset(i);
                const auto *q=draw.batch()->data()+draw.batch()->offset(i);
                if (t==0 || t>.084f) {
                    check(std::abs(p[14].v[5]-q[14].v[5])+std::abs(p[14].v[6]-q[14].v[6])>.0001f,"missing knee fold");
                    for(int j:{0,1,2,4,5,6,8,9,10})
                        check(std::abs(p[16].v[j]-q[16].v[j])<.00001f,"paw orientation changed");
                }
            }
            std::memcpy(original.data(),seen->data(),original.size()*64);
            seen=show(28.08+t);
            check(seen && !std::memcmp(original.data(),seen->data(),original.size()*64),"paused lift moved");
        }
        for(auto &a:actors){a.time=.16f;a.z+=.06f;}
        check(canonical(28.24) && calls==allocation_test::calls,"late paw lift or allocation");
        actors=saved;
    }
    // At a natural wrap Walking 0 can have a raised paw. A subsequent
    // stationary Walking 0 must start the stop from that exact pose.
    {
        const auto saved=actors;
        for(float arc:{0.f,.06f}) {
            draw.clear(); links->clear();
            for(auto &a:actors){
                a.clip="walk"; a.stance=State::none; a.gaitSample=-1; a.yaw=0;
                a.time=float(animation::actionDuration(a.model,motion::actionName(a.clip)))-.08f;
            }
            show(26.);
            for(auto &a:actors){a.time+=.04f;a.z+=.06f;a.yaw=arc;}
            show(26.04);
            for(auto &a:actors){a.time=0;a.z+=.06f;a.yaw=2*arc;}
            const auto *seen=show(26.08);
            check(seen && seen!=draw.batch(),"missing wrap before stop");
            std::memcpy(original.data(),seen->data(),original.size()*64);
            for(auto &a:actors) a.stance=State::pause;
            seen=show(26.12);
            check(seen,"missing stop");
            for(size_t i=0;i<actors.size();++i) if(actors[i].model=="lion"){
                float delta=0;
                for(int j:{14,15,16})for(int k=0;k<16;++k){
                    auto n=seen->offset(i)+j;
                    delta=std::max(delta,std::abs(seen->data()[n].v[k]-original[n].v[k]));
                }
                check(delta<.00001f,"lion dropped paw on stop");
            }
        }
        actors=saved;
    }
    // An ordinary start is not a wrap. Keep a paused sample still and release
    // the correction before the first tenth of the new stride.
    {
        const auto saved=actors;
        for(auto stance:{State::none,State::enter,State::leave}){
            const bool run=stance!=State::none;
            draw.clear();links->clear();
            for(auto &a:actors){
                a.clip=run?"run":"walk"; a.time=.017f; a.gaitSample=-1;
                a.stance=stance; a.yaw=0; a.z=0;
            }
            check(canonical(27.5),"Changed initial stride");
            for(auto &a:actors)
                a.time=float(animation::actionDuration(a.model,motion::actionName(a.clip)))-.023f;
            show(27.54);
            for(auto &a:actors){a.time=.017f;a.z=run?.152f:.06f;}
            const auto before=allocation_test::calls;
            const auto *seen=show(27.58);
            check(seen && seen!=draw.batch(),"Missing stride follow-through");
            for(size_t i=0;i<actors.size();++i){
                const bool changed=std::memcmp(seen->data()+seen->offset(i),
                    draw.batch()->data()+draw.batch()->offset(i),64*seen->count(i))!=0;
                const auto &m=actors[i].model;
                check(changed==(m=="rhino" || m=="lion" || m=="buffalo"),"Unexpected stride response");
            }
            std::memcpy(original.data(),seen->data(),original.size()*64);
            seen=show(27.58);
            check(seen && !std::memcmp(original.data(),seen->data(),original.size()*64),"Paused stride moved");
            for(auto &a:actors){a.time=.097f;a.z*=3;}
            check(canonical(27.66) && before==allocation_test::calls,"Late stride correction or allocation");
        }
        actors=saved;
    }
    // The completed right slash already twists the rhino's hips. Both
    // representations of a half turn should unwind in the same direction.
    {
        const auto saved=actors;
        for(int sign:{-1,1}){
            links->clear(); draw.clear();
            for(auto &a:actors){
                a.clip="Right_Hand_Sword_Slash"; a.stance=State::none; a.gaitSample=-1; a.yaw=0;
                a.time=float(animation::actionDuration(a.model,a.clip))-.02f;
            }
            show(34.);
            for(auto &a:actors){a.clip="walk";a.time=.45f;}
            show(34.04);
            for(auto &a:actors){
                a.clip="run";a.stance=State::leave;a.time=.35f;
                a.yaw=sign*3.14159265f;a.z-=.152f;
            }
            show(34.08);
            for(auto &a:actors){a.time+=.08f;a.z-=.304f;}
            const auto *seen=show(34.16);
            check(seen && seen!=draw.batch(),"missing reversal");
            if(sign<0) std::memcpy(original.data(),seen->data(),original.size()*64);
            else for(size_t i=0;i<actors.size();++i) if(actors[i].model=="rhino")
                for(size_t j=seen->offset(i);j<seen->offset(i)+seen->count(i);++j)
                    for(int k=0;k<16;k++)
                        check(std::abs(seen->data()[j].v[k]-original[j].v[k])<.00001f,"opposite slash exits");
            actors=saved;
        }
    }
    // A missed interval drops the actor link but retains the motion pack.
    // Switching the gait must select its own seam, including a return to walk.
    draw.clear(); links->clear();
    double seamTime=28.;
    for(const char *clip:{"walk","run","walk"}){
        for(auto &a:actors){
            a.clip=clip; a.time=0; a.gaitSample=-1;
        }
        check(canonical(seamTime),"seam reference");
        std::memcpy(original.data(),draw.batch()->data(),original.size()*64);
        for(auto &a:actors)a.time=float(animation::actionDuration(a.model,motion::actionName(clip)));
        const auto seamCalls=allocation_test::calls;
        for(int k=1;k<=2;++k){
            out=show(seamTime+.02*k);
            check(out!=draw.batch(),"missing gait seam");
            for(size_t j=0;j<original.size();++j)for(int n=0;n<16;++n)
                check(std::abs(original[j].v[n]-out->data()[j].v[n])<.0002f,"wrong cached gait");
        }
        check(allocation_test::calls==seamCalls,"heap on gait switch");
        seamTime+=.25;
    }
    draw.clear(); links->clear();
    for (const char *clip : {"walk", "run"}) {
        for (auto &a : actors) {
            a.clip = clip;
            a.time = .2f;
            a.gaitSample = -1;
            a.yaw = 3.13f;
        }
        check(canonical(clock), "bend on first sight");
        const auto calls = allocation_test::calls;
        for (auto &a : actors)
            a.yaw = -3.12f;
        out = show(clock + .02);
        check(out != draw.batch(), "no neck lead across pi");
        for (size_t i = 0; i < actors.size(); ++i) {
            const auto &names = bank.request(actors[i].model)->asset().jointNames;
            // Compare yaw added by presentation, independent of the
            // authored gait. Horns follow the neck through the first bend.
            auto turn = [&](const char *name) {
                auto it=std::find(names.begin(),names.end(),name);
                check(it!=names.end(),"Missing bend joint");
                const auto k=out->offset(i)+size_t(it-names.begin());
                const auto &a=draw.batch()->data()[k].v, &b=out->data()[k].v;
                double cross=0,dot=0;
                for (int axis=0;axis<12;axis+=4) {
                    cross+=a[axis+2]*b[axis]-a[axis]*b[axis+2];
                    dot+=a[axis]*b[axis]+a[axis+2]*b[axis+2];
                }
                return std::atan2(cross,dot);
            };
            if (actors[i].model=="buffalo" || actors[i].model=="rhino") {
                const double neck=turn("Neck"), head=turn("Head");
                check(head>0 && head<neck*.7,"Horns snapped ahead of the neck");
            }
            for (size_t j = 0; j < out->count(i); ++j) {
                const size_t k = out->offset(i) + j;
                const bool neck = names[j] == "Neck" || names[j] == "Head" || names[j] == "Head_top";
                check(bool(std::memcmp(out->data()+k, draw.batch()->data()+k, 64)) == neck, "bend chain");
            }
        }
        std::memcpy(original.data(),out->data(),original.size()*64);
        out = show(clock + .02);
        check(!std::memcmp(original.data(),out->data(),original.size()*64), "bend on repeated frame");
        check(calls == allocation_test::calls, "allocation on bend");
        for (auto &a : actors)
            a.yaw = 0;
        check(canonical(clock + .04), "bend after discontinuity");
        clock += 1;
    }
    // A single publication can carry both the end of a strike and the
    // first walking step. It must spend the same angle as an ordinary step.
    for (const char *prior : {"Weapon_Combo","Weapon_Combo_2","Right_Hand_Sword_Slash",
                              "Charged_Upward_Slash"})
        for (float yaw : {-3.08f,-2.344f,-.095f,.744f,3.08f}) for (int ms : {10,20,40}) {
            links->clear();
            draw.clear();
            const double dt=ms*.001;
            for (auto &a : actors) {
                a.clip=prior; a.stance=State::none; a.time=.76f; a.yaw=0;
            }
            out=show(clock);
            std::memcpy(original.data(),out->data(),original.size()*64);
            const auto calls=allocation_test::calls;
            for (auto &a : actors) {
                a.clip="walk"; a.time=.36f; a.yaw=yaw; a.z+=float(dt*1.5);
            }
            out=show(clock+dt);
            for (size_t i=0;i<actors.size();++i) {
                check(out->origin(i)==draw.batch()->origin(i),"Retarget displaced origin");
                const size_t j=out->offset(i);
                const auto &a=original[j].v, &b=out->data()[j].v;
                double cross=0,dot=0;
                for (int k=0;k<12;k+=4) {
                    cross+=a[k+2]*b[k]-a[k]*b[k+2];
                    dot+=a[k]*b[k]+a[k+2]*b[k+2];
                }
                check(std::abs(std::atan2(cross,dot)-std::clamp(double(yaw),-11*dt,11*dt))<.0002,
                      "Retarget snapped after strike");
            }
            std::memcpy(original.data(),out->data(),original.size()*64);
            out=show(clock+dt);
            check(!std::memcmp(original.data(),out->data(),original.size()*64),"Paused retarget advanced");
            for (int i=2;i*ms<=360;++i) out=show(clock+i*dt);
            check(out==draw.batch() && calls==allocation_test::calls,"Retarget did not settle or allocated");
            clock+=1;
        }
    // A lateral strike may share a sudden turn with the last airborne
    // step. It must regain aim before the left hoof comes down.
    {
        const auto saved=actors;
        actors.erase(std::remove_if(actors.begin(),actors.end(),[](const auto& a){
            return a.model!="buffalo";
        }),actors.end());
        check(!actors.empty(),"Missing buffalo");
        auto probe=[&](float arc,float phase,float age,double gap) {
            links->clear();draw.clear();
            for(auto& q:actors){
                q.clip="walk";q.stance=State::none;q.gaitSample=-1;q.time=phase;q.yaw=-2.98f;
            }
            show(72.);
            for(auto& q:actors){
                q.clip="Right_Hand_Sword_Slash";q.time=age;q.yaw=std::remainder(-2.98f+arc,6.2831853f);
            }
            auto *p=show(72.+gap);
            check(p && p->used()<=original.size(),"Lateral palette");
            const auto used=p->used();
            std::memcpy(original.data(),p->data(),used*64);
            const auto first=original.front().v[0];
            if(arc==-.81f && phase==.27f && age==.013f && gap==.017){
                p=show(72.+gap);
                check(p && !std::memcmp(original.data(),p->data(),used*64),"Paused buffalo turn");
            }
            for(auto& q:actors)q.time=.045f;
            p=show(72.+gap+.045-age);
            check(p,"Lateral aim");
            const auto end=p->data()[0].v[0];
            for(auto& q:actors)q.time=.14f;
            check(canonical(72.+gap+.14-age),"Lateral link extended");
            return std::array<float,2>{first,end};
        };
        auto direct=probe(-.81f,.27f,.013f,.017);
        auto old=probe(-.81f,.27f,.013f,.05);
        check(std::abs(direct[0]-old[0])>.05f && std::abs(direct[1]-old[1])<.00001f,"Lateral aim deadline");
        for(float arc:{.81f,-.5f,-1.3f}){
            const auto a=probe(arc,.27f,.013f,.017), b=probe(arc,.27f,.013f,.05);
            check(std::abs(a[0]-b[0])<.00001f,"Unexpected lateral adjustment");
        }
        actors=saved;
    }
    // A confirmed upward strike can carry the walk bearing into its
    // wind-up. Tiny turns and late disclosures keep the published aim.
    {
        const auto saved=actors;
        for(float arc:{.79f,-.79f,.01f})for(float age:{0.f,.039f,.08f}) {
            links->clear();draw.clear();
            for(auto &a:actors){
                a.clip="walk";a.stance=State::none;a.gaitSample=-1;a.time=.21f;a.yaw=2.98f;
            }
            show(24.);
            const auto calls=allocation_test::calls;
            for(auto &a:actors){
                a.clip="Charged_Upward_Slash";a.time=age;
                a.yaw=std::remainder(2.98f+arc,6.2831853f);
            }
            auto *seen=show(24.04);
            check(seen && seen->used()==original.size(),"Strike palette");
            std::memcpy(original.data(),seen->data(),original.size()*64);
            seen=show(24.04);
            check(seen && !std::memcmp(original.data(),seen->data(),original.size()*64),"Paused wind-up moved");
            for(auto &a:actors)a.time=.10f;
            show(24.14-age);
            for(auto &a:actors)a.time=.20f;
            check(canonical(24.24-age) && calls==allocation_test::calls,"Wind-up delayed aim or allocated");
            for(auto &a:actors)a.time=age;
            links->clear();draw.clear();
            for(auto &a:actors){a.clip="walk";a.time=.21f;}
            show(25.);
            for(auto &a:actors){a.clip="Charged_Upward_Slash";a.time=age;}
            seen=show(25.04);
            for(size_t i=0;i<actors.size();++i) {
                const auto k=seen->offset(i);
                const auto &p=original[k].v,&q=seen->data()[k].v;
                float cross=0,dot=0;
                for(int j:{0,4,8}) {
                    cross+=p[j+2]*q[j]-p[j]*q[j+2];
                    dot+=p[j]*q[j]+p[j+2]*q[j+2];
                }
                const float delta=std::abs(std::atan2(cross,dot));
                const bool active=arc>.02f && age<=.04f &&
                    (actors[i].model=="warthog" || actors[i].model=="hyena");
                check(active ? delta>.6f && delta<.8f : delta<.0001f,"Wrong approach turn");
            }
        }
        actors=saved;
    }
    // The two wave132 boars entered Weapon_Combo on opposite arcs.
    // Compare against a straight approach at each identical local pose.
    for (float walk : {.13f,.723f}) for (float arc : {-2.80581f,2.46526f,3.1414f,-3.1414f}) for (float late : {0.f,.04f}) {
        motion::JointMatrix reference[7][5]{};
        check(actors.size()==5,"combo fixture");
        for (int pass=0;pass<2;++pass) {
            links->clear();
            draw.clear();
            const float start=arc<0 ? -2.953772f : -2.988858f;
            for (auto &a:actors) {
                a.clip="walk"; a.stance=State::none; a.time=walk; a.yaw=start;
            }
            show(clock);
            const auto alloc=allocation_test::calls;
            for (int k=0;k<7;++k) {
                // Initial publication is one third of the way to its final yaw.
                // Nudge the two near-opposite goals across the branch cut.
                const float delta=arc*(k ? 1.f : 1.f/3) +
                    (k>=2 && std::abs(arc)>3.14f ? std::copysign(.0004f,arc) : 0.f);
                const double t=clock+.01+.04*k;
                for (auto &a:actors) {
                    a.clip="Weapon_Combo"; a.time=late+.04f*k;
                    a.yaw=std::remainder(start+(pass ? delta : 0.f),6.2831853f);
                }
                out=show(t);
                for (size_t i=0;i<actors.size();++i) {
                    check(out->origin(i)==draw.batch()->origin(i),"combo shifted contact");
                    auto &ref=reference[k][i];
                    const auto &joint=out->data()[out->offset(i)];
                    if (!pass) { ref=joint; continue; }
                    const double u=std::min(1.,.04*k/.175);
                    const double w=!late && walk>.65f && arc>0 && actors[i].model=="warthog" ? u*u*(3-2*u) : 1.;
                    double dot=0,cross=0;
                    for (int j=0;j<12;j+=4) {
                        dot+=ref.v[j]*joint.v[j]+ref.v[j+2]*joint.v[j+2];
                        cross+=ref.v[j+2]*joint.v[j]-ref.v[j]*joint.v[j+2];
                    }
                    check(std::abs(std::remainder(std::atan2(cross,dot)-delta*w,6.283185307))<.0002,
                          "combo pivot reversed or changed active attack");
                }
                if (k==2) {
                    std::memcpy(original.data(),out->data(),original.size()*64);
                    out=show(t);
                    check(!std::memcmp(original.data(),out->data(),original.size()*64),"paused combo pivot");
                }
            }
            check(out==draw.batch(),"combo missed aim deadline");
            check(alloc==allocation_test::calls,"combo allocated");
            clock+=1;
        }
    }
    // Cancel a partially published combo without replacing the displayed
    // yaw with either the attack aim or the next route's bearing.
    for (int route=0;route<4;++route) for (float phase : {0.f,.04f,.08f}) {
        links->clear();
        draw.clear();
        for (auto &a:actors) {
            a.clip="walk"; a.stance=State::none; a.time=.723f; a.yaw=-2.988858f;
        }
        show(clock);
        for (auto &a:actors) { a.clip="Weapon_Combo"; a.time=0; a.yaw=-2.167105f; }
        out=show(clock+.01);
        const double t=clock+.01+phase;
        if (phase) {
            for (auto &a:actors) { a.time=phase; a.yaw=-.523599f; }
            out=show(t);
        }
        std::memcpy(original.data(),out->data(),original.size()*64);
        const auto calls=allocation_test::calls;
        for (auto &a:actors) {
            a.clip=route==3?"run":"walk";
            a.stance=route==3?State::leave:route==1?State::pause:State::none;
            a.time=route==1?0.f:.16f;
            if (route==2) { a.yaw+=.8f; a.z+=.03f; }
        }
        out=show(t+.02);
        for (size_t i=0;i<actors.size();++i) if (actors[i].model=="warthog") {
            check(out->origin(i)==draw.batch()->origin(i),"combo cancellation displaced root");
            for (size_t j=out->offset(i);j<out->offset(i)+out->count(i);++j)
                for (int n=0;n<16;++n)
                    check(std::abs(original[j].v[n]-out->data()[j].v[n])<.0002f,"cancelled combo snapped");
            std::memcpy(original.data(),out->data(),original.size()*64);
            out=show(t+.02);
            check(!std::memcmp(original.data()+out->offset(i),out->data()+out->offset(i),out->count(i)*64),
                  "paused combo cancellation changed");
        }
        for (int j=1;j<=6;++j) out=show(t+.02+.04*j);
        if (route==0 || route==2) check(out==draw.batch(),"cancelled combo held aim");
        check(calls==allocation_test::calls,"combo cancellation allocated");
        clock+=1;
    }
    // A skipped publication can reach the last preparation sample in one draw.
    links->clear();
    draw.clear();
    for (auto &a:actors) { a.clip="walk"; a.time=.723f; a.yaw=-2.988858f; }
    show(clock);
    for (auto &a:actors) { a.clip="Weapon_Combo"; a.time=0; a.yaw=-.523599f; }
    check(!canonical(clock+.01),"missing first combo blend");
    for (auto &a:actors) a.time=.22f;
    check(canonical(clock+.05),"combo pivot delayed published aim");
    clock+=1;
    // A retreat can publish its first displacement and new bearing together.
    // Retain the displayed bearing from a walk as well as a completed strike.
    for(const char *prior:{"Weapon_Combo","Weapon_Combo_2","Right_Hand_Sword_Slash",
                           "Charged_Upward_Slash","walk"}) for(float yaw:{-3.08f,-1.58f,-.8f,.55f,.8f,1.58f,3.08f}) {
        links->clear();
        draw.clear();
        for(auto &a:actors) {
            a.clip=prior; a.stance=State::none; a.time=a.clip=="walk"?.36f:.76f; a.yaw=0;
        }
        out=show(clock);
        std::memcpy(original.data(),out->data(),original.size()*64);
        const auto calls=allocation_test::calls;
        for(auto &a:actors) {
            a.clip="run"; a.stance=State::leave; a.time=.04f; a.yaw=yaw; a.z-=.06f;
        }
        out=show(clock+.04);
        for(size_t i=0;i<actors.size();++i) {
            check(out->origin(i)==draw.batch()->origin(i),"Retreat displaced origin");
            for(size_t j=out->offset(i);j<out->offset(i)+out->count(i);++j)
                for(int k=0;k<12;++k)
                    check(std::abs(out->data()[j].v[k]-original[j].v[k])<.0001f,"Retreat snapped heading");
        }
        std::memcpy(original.data(),out->data(),original.size()*64);
        out=show(clock+.04);
        check(!std::memcmp(original.data(),out->data(),original.size()*64),"Paused retreat advanced");
        show(clock+.14);
        check(canonical(clock+.24) && calls==allocation_test::calls,"Retreat failed to settle");
        clock+=1;
    }
    // Compare opposite reversals at the same authored phase. Subtract
    // the hip turn so the result measures the neck, not root motion.
    for (double age : {.04,.12}) {
        for (int sign : {-1,1}) {
            links->clear();
            draw.clear();
            for(auto &a:actors){
                a.clip="Weapon_Combo_2"; a.stance=State::none; a.time=.36f; a.yaw=0;
            }
            show(clock);
            for(auto &a:actors){
                a.clip="run"; a.stance=State::leave; a.time=.04f;
                a.yaw=sign*3.08f; a.x+=.152f*std::sin(a.yaw); a.z+=.152f*std::cos(a.yaw);
            }
            show(clock+.04);
            for(auto &a:actors){a.time+=float(age);a.x+=float(age*3.8)*std::sin(a.yaw);a.z+=float(age*3.8)*std::cos(a.yaw);}
            out=show(clock+.04+age);
            if (sign<0) std::memcpy(original.data(),out->data(),original.size()*64);
            else for (size_t i=0;i<actors.size();++i) {
                const auto resident=bank.share(actors[i].model);
                const auto &names=resident->asset.jointNames;
                auto delta=[&](const char *name) {
                    const auto it=std::find(names.begin(),names.end(),name);
                    check(it!=names.end(),"Missing retreat joint");
                    const auto j=out->offset(i)+size_t(it-names.begin());
                    const auto &a=original[j].v, &b=out->data()[j].v;
                    float dot=0,cross=0;
                    for(int k:{0,4,8}) {
                        dot+=a[k]*b[k]+a[k+2]*b[k+2];
                        cross+=a[k+2]*b[k]-a[k]*b[k+2];
                    }
                    return std::atan2(cross,dot);
                };
                const float neck=std::remainder(delta("Head")-delta("Hips"),6.2831853f);
                check((age<.08?neck:-neck)>.09f && std::abs(neck)<.28f,"Lost retreat head counterturn");
            }
            clock+=1;
        }
    }
    // Reverse an unfinished route bend with a moving retreat.
    for (float turn : {-1.35f, 1.35f}) for (int ms : {10,20,40}) {
        links->clear();
        draw.clear();
        const double step = ms*.001;
        for (auto &a : actors) {
            a.clip="walk"; a.stance=State::none; a.time=.32f; a.yaw=0;
        }
        show(clock);
        for (auto &a : actors) {
            a.time=.36f; a.yaw=turn; a.z+=.04f;
        }
        out=show(clock+step);
        std::memcpy(original.data(),out->data(),original.size()*64);
        const auto calls=allocation_test::calls;
        for (auto &a : actors) {
            a.clip="run"; a.stance=State::leave; a.time=float(step); a.yaw=turn>0 ? -.7f : .7f; a.z-=float(3.8*step);
        }
        out=show(clock+2*step);
        for (size_t j=0;j<original.size();++j)
            for (int k=0;k<12;++k)
                check(std::abs(out->data()[j].v[k]-original[j].v[k])<.0001f,"Lost bend on retreat");
        for (int i=1;i<=200/ms;++i) out=show(clock+(2+i)*step);
        check(out==draw.batch() && calls==allocation_test::calls,"Retreat after bend did not settle");
        clock+=1;
    }
    // A route reversal rotates the travelling body over several samples.
    // Repeated presentation must not spend any more of that turn.
    for (const char *clip : {"walk","run"}) for (int ms : {10,20,40}) {
        links->clear();
        draw.clear();
        for (auto &a : actors) {
            a.clip=clip;
            a.stance=State::none;
            a.time=.2f;
            a.yaw=0;
        }
        check(canonical(clock),"corner at rest");
        for (auto &a : actors) {
            a.yaw=3.08f;
            a.z-=.001f*ms;
        }
        const auto calls=allocation_test::calls;
        const double t=clock+.001*ms;
        out=show(t);
        check(out!=draw.batch(),"abrupt route reversal");
        for (size_t i=0;i<actors.size();++i)
            check(std::memcmp(out->data()+out->offset(i),draw.batch()->data()+out->offset(i),
                              64*out->count(i))!=0,"missing turn on species");
        std::memcpy(original.data(),out->data(),original.size()*64);
        out=show(t);
        check(!std::memcmp(original.data(),out->data(),original.size()*64),"turn advanced on pause");
        for (int k=ms;k<=240;k+=ms)out=show(t+.001*k);
        check(out==draw.batch() && calls==allocation_test::calls,"corner did not settle or allocated");
        for (auto &a:actors) { a.yaw=0; a.z+=.001f*ms; }
        check(!canonical(t+.25),"missing return turn");
        for (auto &a:actors) { a.clip="Right_Hand_Sword_Slash"; a.time=.2f; }
        check(canonical(t+.26),"late attack inherited route turn");
        clock+=1;
    }
    // A stopped runner may resume on the opposite heading. Compare
    // displayed root rotation with the unchanged target palette.
    for (float angle : {3.068f,-3.068f}) {
        links->clear();
        draw.clear();
        for (auto &a:actors) {
            a.clip="run"; a.time=.23f; a.gaitSample=-1;
            a.stance=State::leave; a.yaw=0;
        }
        show(clock);
        show(clock+.017);
        const auto calls=allocation_test::calls;
        for (auto &a:actors) { a.yaw=angle; a.z-=.034f; a.time+=.017f; }
        const auto *pivot=show(clock+.034);
        auto checkYaw=[&](bool second) {
            for (size_t i=0;i<actors.size();++i) {
                const auto &u=draw.batch()->data()[draw.batch()->offset(i)].v;
                const auto &v=pivot->data()[pivot->offset(i)].v;
                double dot=0, cross=0;
                for (int k : {0,4,8}) {
                    dot+=u[k]*v[k]+u[k+2]*v[k+2];
                    cross+=u[k+2]*v[k]-u[k]*v[k+2];
                }
                const bool hoof=actors[i].model=="warthog" || actors[i].model=="buffalo";
                check(std::abs(angle+std::atan2(cross,dot)-std::copysign(second ? 1.123f : (hoof ? .642f : .868f),angle))<.001,
                      "retreat snapped on first step");
            }
        };
        checkYaw(false);
        std::memcpy(original.data(),pivot->data(),pivot->used()*64);
        pivot=show(clock+.034);
        check(!std::memcmp(original.data(),pivot->data(),pivot->used()*64),"retreat advanced on pause");
        pivot=show(clock+.051);
        checkYaw(true);
        for (int k=2;k<=13;k++) pivot=show(clock+.034+k*.017);
        check(pivot==draw.batch() && calls==allocation_test::calls,"retreat turn lingered or allocated");
        for (auto &a:actors) a.z+=.034f;
        clock+=1;
    }
    // Day 13, animal 979. The attack ends one publication before the
    // route reverses. A coalesced exit must still start at the strike pose.
    for (bool stationary : {false,true}) {
        links->clear();
        draw.clear();
        const auto saved=actors;
        size_t i=0;
        while (i<actors.size() && actors[i].model!="warthog") ++i;
        check(i<actors.size(),"missing boar");
        auto &a=actors[i];
        a.clip="Charged_Upward_Slash"; a.time=3.193481f; a.stance=State::none;
        a.yaw=-2.105143f; a.x=-29.450987f; a.z=29.660812f; a.gaitSample=-1;
        const auto *strike=show(clock);
        const auto first=strike->offset(i), count=strike->count(i);
        std::memcpy(original.data(),strike->data()+first,count*64);
        const auto calls=allocation_test::calls;
        a.clip="run"; a.stance=State::leave; a.time=.657071f;
        auto atStrike=[&](const auto *pose) {
            for (size_t j=0;j<count;++j) for (int k=0;k<12;++k)
                check(std::abs(pose->data()[first+j].v[k]-original[j].v[k])<.0001f,"exit lost strike pose");
        };
        if (stationary) atStrike(show(clock+.014852));
        a.yaw=.925952f; a.x=-29.399359f; a.z=29.699642f; a.time=.007404f;
        const double t=clock+.031852;
        const auto *stride=show(t);
        if (!stationary) atStrike(stride);
        else {
            const auto &u=original.front().v;
            const auto &v=stride->data()[first].v;
            double dot=0, cross=0;
            for (int k : {0,4,8}) {
                dot+=u[k]*v[k]+u[k+2]*v[k+2];
                cross+=u[k+2]*v[k]-u[k]*v[k+2];
            }
            const double advance=std::atan2(cross,dot);
            check(advance>.15 && advance<.48,"late stride snapped or stalled");
        }
        check(stride->origin(i)==draw.batch()->origin(i),"exit moved boar");
        std::memcpy(original.data(),stride->data()+first,count*64);
        check(!std::memcmp(original.data(),show(t)->data()+first,count*64),"exit advanced on pause");
        check(calls==allocation_test::calls,"exit allocated");
        actors=saved;
        clock+=1;
    }
    // A blocked retreat can publish the same airborne hoof for seconds.
    // Keep an ordinary running stride and the other four species untouched.
    for (float phase : {.2645584f, .4625004f}) {
        links->clear();
        draw.clear();
        for (auto &a : actors) {
            a.clip="run"; a.time=phase; a.gaitSample=-1;
            a.stance=State::leave; a.yaw=.4f;
        }
        check(canonical(clock),"early retreat brace");
        const auto calls=allocation_test::calls;
        for (int k=1;k<=18;k++) {
            out=show(clock+.04*k);
            if (k<=6) check(out==draw.batch(),"brief retreat pause");
        }
        check(out!=draw.batch() && calls==allocation_test::calls,"missing retreat brace or heap");
        for (size_t i=0;i<actors.size();i++) {
            const bool changed=std::memcmp(out->data()+out->offset(i),draw.batch()->data()+out->offset(i),
                                           64*out->count(i))!=0;
            check(changed==(actors[i].model=="warthog"),"wrong retreat brace owner");
        }
        auto relaxed=[&](bool released) {
            for (size_t i=0;i<actors.size();++i) if (actors[i].model=="warthog") {
                const auto &names=bank.share(actors[i].model)->asset.jointNames;
                for (auto part : {"LeftHand","RightHand","LeftFoot","RightFoot","Hips"}) {
                    const auto it=std::find(names.begin(),names.end(),part);
                    check(it!=names.end(),"missing warthog joint");
                    const auto j=it-names.begin();
                    const auto &a=out->data()[out->offset(i)+j].v;
                    const auto &b=draw.batch()->data()[draw.batch()->offset(i)+j].v;
                    float delta=0;
                    for (int k=0;k<16;k++) delta=std::max(delta,std::abs(a[k]-b[k]));
                    if (it->find("Hand")!=std::string::npos) check(delta>.01f,"frozen running hands");
                    else if (released || *it=="Hips") check(delta<.00001f,"upper release moved support");
                }
            }
        };
        relaxed(false);
        check(!canonical(clock+.72),"repeated presentation lost brace");
        for (auto &a : actors) {a.x+=.1f; a.time=phase+.04f;}
        check(!canonical(clock+.76),"release cut");
        for (auto &a : actors) {a.x+=.1f; a.time=phase+.08f;}
        out=show(clock+.80);
        relaxed(true);
        // Phase .4625 is still closing the loop at 200 ms. Check the first key after wrap.
        for (int k=3;k<=6;k++) {
            for (auto &a : actors) {a.x+=.1f; a.time=std::fmod(phase+.04f*k,2.f/3);}
            out=show(clock+.72+.04*k);
        }
        // The second sample is 35.8 ms into the next run. Only the three
        // padded rigs still interpolate. Verify every joint, including hands.
        const bool crossed=phase+.24f>2.f/3;
        check(out && out->size()==actors.size() && (out==draw.batch())==!crossed,
              "wrong release batch");
        for (size_t i=0;i<actors.size();++i) {
            const auto &m=actors[i].model;
            const bool follow=crossed && (m=="lion" || m=="buffalo" || m=="rhino");
            check(out->id(i)==draw.batch()->id(i) && out->count(i)==draw.batch()->count(i) &&
                  out->origin(i)==draw.batch()->origin(i),"changed retreat identity");
            const bool changed=std::memcmp(out->data()+out->offset(i),
                draw.batch()->data()+draw.batch()->offset(i),64*out->count(i))!=0;
            check(changed==follow,"hands outlived release or missing stride");
        }
        if (crossed) {
            for (auto &a : actors) {a.x+=.08f; a.time+=.032f;}
            check(canonical(clock+.992),"late stride after release");
            for (auto &a : actors) a.x-=.08f;
        }
        clock+=.16;
        for (auto &a : actors) {a.x-=.6f; a.time=phase;}
        for (int k=0;k<=18;k++) out=show(clock+.84+.04*k);
        check(out!=draw.batch(),"second blocked retreat");
        check(!canonical(clock+1.81),"missed frame lost stationary brace");
        check(canonical(clock+1.85,false),"disabled acting retained brace");
        check(canonical(clock+1.89),"stale brace after reset");
        clock+=2;
    }
    // The snout can check the air on a long blocked exit. A missed draw
    // must not replay the initial duck, or change the support and hands.
    {
        const auto pig=std::find_if(actors.begin(),actors.end(),[](const auto &a){return a.model=="warthog";});
        check(pig!=actors.end() && pig->sampleId==45,"scent fixture");
        const auto i=size_t(pig-actors.begin());
        const auto &names=bank.share("warthog")->asset.jointNames;
        std::array<motion::JointMatrix,21> neutral{},peak{};
        for (bool skip : {false,true}) {
            draw.clear(); links->clear();
            pig->time=.2645584f;
            for (int k=0;k<=54;++k) {
                if (skip && k>49 && k<54) continue;
                out=show(clock+.04*k);
                if (k==25) {
                    check(out->count(i)==neutral.size(),"scent joint count");
                    std::copy_n(out->data()+out->offset(i),neutral.size(),neutral.data());
                }
            }
            const auto pose=out->data()+out->offset(i);
            if (!skip) std::copy_n(pose,peak.size(),peak.data());
            else check(!std::memcmp(pose,peak.data(),sizeof(peak)),"missed scent beat");
            for (size_t j=0;j<peak.size();++j) {
                const bool changed=std::memcmp(&peak[j],&neutral[j],sizeof(peak[j]))!=0;
                check(changed==(names[j]=="Neck" || names[j]=="Head" || names[j]=="Head_top"),
                      "stalled scent missing or moved body");
            }
            const auto calls=allocation_test::calls;
            out=show(clock+2.16);
            check(!std::memcmp(out->data()+out->offset(i),peak.data(),sizeof(peak)),"duplicate scent drift");
            for(int k=1;k<=6;++k) {
                pig->time=.2645584f+.04f*k;
                out=show(clock+2.16+.04*k);
            }
            check(out==draw.batch() && calls==allocation_test::calls,"scent release or allocation");
            clock+=3;
        }
    }
    // The ground can change away from the origin even if the actor and
    // animation clocks do not move. Never reuse lift across that change.
    {
        const auto pig=std::find_if(actors.begin(),actors.end(),[](const auto &a){return a.model=="warthog";});
        std::vector<WorldActor> one{*pig};
        auto &a=one.front();
        a.x=a.z=a.yaw=0;
        a.gaitSample=-1;
        struct Ridge {
            float height;
            float heightAt(float x,float z) const {return x==0 && z==0 ? 1.f : height;}
        };
        for (bool leaving : {false,true}) {
            draw.clear(); links->clear();
            a.clip=leaving?"run":"walk";
            a.time=leaving?.2645584f:0;
            a.stance=leaving?State::leave:State::pause;
            for (int k=0;k<=30;k++) {
                const double at=clock+.04*k;
                check(draw.prepare(bank,terrain,one,{},at),"stationary ground input");
                out=links->present(bank,Ridge{1},one,draw.batch(),{},nullptr,0,at,true);
            }
            check(out!=draw.batch() && out->used()==21,"stationary support absent");
            std::array<motion::JointMatrix,21> flat;
            std::copy_n(out->data(),flat.size(),flat.data());
            const auto calls=allocation_test::calls;
            for (float height : {1.f,1.18f,1.18f,1.f}) {
                out=links->present(bank,Ridge{height},one,draw.batch(),{},nullptr,0,clock+1.2,true);
                check(out!=draw.batch() && out->used()==flat.size(),"lost stationary pose");
                if (height==1)
                    check(!std::memcmp(out->data(),flat.data(),sizeof(flat)),"ground restore mismatch");
                else
                    check(out->data()[0].v[13]>flat[0].v[13]+.12f,"stale hoof height");
            }
            check(calls==allocation_test::calls,"stationary pose allocated");
            clock+=2;
        }
    }
    // Temporary bank residency must not be extended by a cached neck.
    {
        struct Temporary {
            std::shared_ptr<const motion::AnimalMotion> item;
            auto share(std::string_view) const { return item; }
        } temp{std::make_shared<motion::AnimalMotion>(path,actors.front().model)};
        std::weak_ptr<const motion::AnimalMotion> token=temp.item;
        std::vector<WorldActor> one{actors.front()};
        auto &a=one.front();
        a.clip="walk";a.stance=State::none;a.time=.23f;a.yaw=0;a.gaitSample=-1;
        draw.clear();links->clear();
        for(int k=0;k<2;++k){
            const double at=30.5+.04*k;
            a.yaw=.08f*k;
            check(draw.prepare(bank,terrain,one,{},at),"temporary source");
            out=links->present(temp,terrain,one,draw.batch(),{},nullptr,0,at,true);
        }
        check(out && out!=draw.batch(),"temporary bend");
        temp.item.reset();
        check(token.expired(),"bend retained motion pack");
    }
    // Waiting can begin on a bend before the route has cleared.
    draw.clear(); links->clear();
    for(auto &a:actors){a.clip="walk";a.stance=State::none;a.time=.23f;a.gaitSample=-1;}
    for(int k=0;k<=10;++k){
        for(auto &a:actors)a.yaw=.08f*k;
        out=show(31.+.04*k);
    }
    std::memcpy(original.data(),out->data(),original.size()*64);
    for(auto &a:actors)a.stance=State::pause;
    const auto bendCalls=allocation_test::calls;
    out=show(31.44);
    check(!std::memcmp(original.data(),out->data(),original.size()*64),"turn snapped at routed wait");
    for(int k=1;k<=5;++k)out=show(31.44+.04*k);
    check(out==draw.batch() && bendCalls==allocation_test::calls,"routed wait kept turn");
    // A waiting animal with a path still walks. Ending its glance must
    // release the neck without restarting the underlying stride.
    draw.clear(); links->clear();
    for(auto &a:actors){a.clip="walk";a.stance=State::pause;a.time=.2f;a.gaitSample=-1;}
    for(int k=0;k<=10;++k)out=show(32.+.04*k);
    std::memcpy(original.data(),out->data(),original.size()*64);
    for(auto &a:actors)a.stance=State::none;
    const auto releaseCalls=allocation_test::calls;
    out=show(32.44);
    for(size_t i=0;i<actors.size();++i){
        const auto &names=bank.request(actors[i].model)->asset().jointNames;
        for(size_t j=0;j<names.size();++j){
            const auto k=out->offset(i)+j;
            if(names[j]=="Neck" || names[j]=="Head" || names[j]=="Head_top"){
                for(int n=0;n<16;++n)
                    check(std::abs(original[k].v[n]-out->data()[k].v[n])<.0002f,"waiting glance cut");
            } else check(!std::memcmp(out->data()+k,draw.batch()->data()+k,64),"glance changed stride");
        }
    }
    for(int k=1;k<=6;++k)out=show(32.44+.04*k);
    check(out==draw.batch() && releaseCalls==allocation_test::calls,"waiting glance release");
    // Same clip, clock, terrain and heading. Only identity differs.
    for (const auto &animal : actors) {
        std::vector<WorldActor> pair(2, animal);
        for (size_t j=0; j<2; ++j) {
            pair[j].sampleId = 41+j;
            pair[j].stance = WorldActor::Stance::none;
            pair[j].time = .20f;
            pair[j].yaw = 0;
            pair[j].clip = "walk";
            pair[j].gaitSample = -1;
        }
        draw.clear();
        links->clear();
        for (int tick=0; tick<=12; ++tick) {
            const double at = 35. + tick*.025;
            for (auto &a : pair) a.yaw = float(tick)*.04f;
            check(draw.prepare(bank,terrain,pair,{},at),"pair source");
            out=links->present(bank,terrain,pair,draw.batch(),{},nullptr,0,at,true);
        }
        const auto &names=bank.request(animal.model)->asset().jointNames;
        for (size_t j=0; j<names.size(); ++j) {
            const auto *a=out->data()+out->offset(0)+j;
            const auto *b=out->data()+out->offset(1)+j;
            if (names[j]=="Head") check(std::memcmp(a,b,64)!=0,"identical bend in pair");
            if (names[j]=="LeftFoot" || names[j]=="RightFoot")
                check(!std::memcmp(a,b,64),"identity shifted support");
        }
    }
    draw.clear();
    {
        std::vector<WorldActor> one{actors.front()};
        one[0].gaitSample = -1;
        one[0].clip = "walk";
        one[0].time = .20f;
        one[0].stance = WorldActor::Stance::none;
        links->clear();
        check(draw.prepare(bank, terrain, one, {}, 40.), "handoff baseline");
        check(links->present(bank, terrain, one, draw.batch(), {}, nullptr, 0, 40., true) == draw.batch(),
              "handoff baseline was blended");
        one[0].clip = "Charged_Upward_Slash";
        one[0].time = 0.f;
        check(draw.prepare(bank, terrain, one, {}, 40.01), "handoff entry");
        check(links->present(bank, terrain, one, draw.batch(), {}, nullptr, 0, 40.01, true) != draw.batch(),
              "handoff blend missing");
        motion::ActorPalette owner{};
        owner.id = one[0].sampleId;
        one[0].time = .03f;
        check(draw.prepare(bank, terrain, one, {}, 40.04), "handoff blocked source");
        check(links->present(bank, terrain, one, draw.batch(), {}, &owner, 1, 40.04, true) == draw.batch(),
              "physical owner did not suppress presentation");
        one[0].time = .06f;
        check(draw.prepare(bank, terrain, one, {}, 40.07), "handoff released source");
        check(links->present(bank, terrain, one, draw.batch(), {}, nullptr, 0, 40.07, true) == draw.batch(),
              "physical handoff resurrected an old blend");
    }
    draw.clear();bank.shutdown();
}
static void stepTest(const ActorPackage &data, const CratePoses &poses) {
    const auto name = [](Step step) {
        return step == Step::walk ? "walk" : step == Step::run ? "run" :
               step == Step::rest ? "idle" : "alert";
    };
    for (auto source : {Step::walk, Step::run, Step::rest, Step::watch})
        for (auto stop : {Step::rest, Step::watch, Step::walk, Step::run})
        for (auto dest : {Step::walk, Step::run, Step::rest, Step::watch}) {
            if (source == stop || stop == dest) continue;
            const bool reversal = travelling(source) != travelling(stop) && travelling(stop) != travelling(dest);
            const auto &halt = data.clips.at(poses.stepIndex[unsigned(stop)-1]);
            const auto &stride = data.clips.at(poses.stepIndex[unsigned(dest)-1]);
            const CratePoses::Sample normal{777,778,.6f};
            for (float age : {.008f,.033f,.075f,.10f,.115f,.135f,.16f,.19f}) {
                if (age >= stepDuration(source,stop)) continue;
                WorldActor p;
                p.clip = name(stop);
                p.time = .4f + age;
                p.step = {source,.127f,.4f+stepDuration(source,stop)-.035f,age,0};
                const auto before = stepSample(p,data,halt,poses,normal);
                WorldActor next;
                next.clip = name(dest);
                next.time = .23f;
                const auto count = allocation_test::calls;
                projectStep(next,p,.05f);
                interpolateStep(p,next,1.f);
                auto after = stepSample(next,data,stride,poses,normal);
                check(before.a == after.a && before.b == after.b && std::abs(before.mix-after.mix)<.00001f,
                      "Interrupted step snapped to an unseen pose");
                check((next.step.redirect.to==stop) == !reversal,"Unexpected stride route");
                for (int j=1; j<=(reversal ? 210 : 245); ++j) {
                    next.step.age = j / 1000.f;
                    after = stepSample(next,data,stride,poses,normal);
                    check(after.mix >= 0 && after.mix <= 1, "Invalid restart fraction");
                }
                check(after.a==normal.a && after.b==normal.b, "Interrupted step overran destination");
                check(allocation_test::calls == count, "Heap during interrupted braking");
                next.step.age=.025f;
                next.motionId=1;
                check(stepSample(next,data,stride,poses,normal).a==normal.a, "Restart overrode physics");
            }
        }
    check(poses.stepReady,"Missing gait anchors");
    // Resume before the previous interruption has finished. The last
    // displayed pair must survive another reversal at each stage.
    for (auto dest : {Step::rest,Step::watch}) {
        WorldActor current;
        current.clip = name(dest);
        current.time = .73f;
        current.step = {Step::run,.54f,.85f,.05f,0,Step::rest,.033f,.21f};
        const CratePoses::Sample normal{777,778,.6f};
        for (auto age : {.024f,.05f,.09f,.116f,.105f}) {
            auto from = workerStep(current.clip);
            const auto &prior = data.clips.at(poses.stepIndex[unsigned(from)-1]);
            auto before = stepSample(current,data,prior,poses,normal);
            WorldActor next;
            next.clip = travelling(from) ? name(dest) : "walk";
            next.time = .76f;
            const auto &clip = data.clips.at(poses.stepIndex[unsigned(workerStep(next.clip))-1]);
            const auto count = allocation_test::calls;
            projectStep(next,current,age);
            auto first = next;
            interpolateStep(current,first,1);
            auto after = stepSample(first,data,clip,poses,normal);
            auto equal = [](auto a,auto b) {
                if (a.mix == 0) a.b = a.a;
                if (b.mix == 0) b.b = b.a;
                if (a.mix == 1) { a.a=a.b; a.mix=0; }
                if (b.mix == 1) { b.a=b.b; b.mix=0; }
                return a.a==b.a && a.b==b.b && std::abs(a.mix-b.mix)<.00001f;
            };
            check(equal(before,after),"Repeated interruption lost the visible stride");
            first.motionId=1;
            check(stepSample(first,data,clip,poses,normal).a==normal.a,"Repeated stride overrode ownership");
            check(allocation_test::calls==count,"Allocation during repeated interruption");
            current=next;
        }
    }
    // A wide alert turn must include an intermediate orientation, even
    // when the first running stride never completed.
    const auto &watch = data.clips.at(poses.stepIndex[unsigned(Step::watch)-1]);
    for (unsigned row : {24u, 90u}) {
        WorldActor a;
        a.clip = "alert";
        a.step = {Step::run,.68f,float(watch.times[row]),.11f,0,Step::rest,.033f,.21f};
        const auto key = stepSample(a,data,watch,poses,{});
        const auto base = poses.offset(watch,0,0);
        const auto tail = poses.offset(watch,0,watch.frames-1);
        auto middle = [&](unsigned t) { return t > base && t < tail && t != poses.offset(watch,0,row); };
        check(middle(key.a) || middle(key.b), "Alert turn skipped the intermediate pose");
    }
    check(poses.returnReady && poses.returnOffset(3)+CratePoses::skeleton<=
          poses.rest+(88-SeedBed::steps-1)*CratePoses::skeleton,"Pour rows overlap seed");
    {
        const auto &idleClip=data.clips.at(poses.stepIndex[unsigned(Step::rest)-1]);
        const auto &crop=data.clips.at(poses.harvestIndex);
        WorldActor x;
        x.clip="harvest";x.step={Step::rest,.05f,.05f,0,0};
        const CratePoses::Sample normal{777,778,.6f};
        const auto beginning=stepSample(x,data,crop,poses,normal);
        check(beginning.a==poses.offset(idleClip,0,1) && std::abs(beginning.mix-.5f)<.0001f,
              "Harvest lost the displayed idle subframe");
        x.step.age=.03f;
        const auto middle=stepSample(x,data,crop,poses,normal);
        check(middle.b==poses.offset(crop,0,0) && middle.mix>0 && middle.mix<1,"Harvest missed grip approach");
        x.step.age=.05f;
        check(stepSample(x,data,crop,poses,normal).a==777,"Idle delayed the first harvest key");
    }
    for (auto from : {Step::walk,Step::run}) for (bool pickup : {false,true}) {
        const auto &walk=data.clips.at(poses.stepIndex[unsigned(from)-1]);
        const auto &crop=data.clips.at(poses.harvestIndex);
        WorldActor x;
        x.clip="harvest";
        x.step={from,.05f,.1f,0,0};
        x.load.pickup=pickup;
        const CratePoses::Sample normal{777,778,.6f};
        auto first=stepSample(x,data,crop,poses,normal);
        check(first.a==poses.offset(walk,0,1) && std::abs(first.mix-.5f)<.0001f,"Missed step into harvest");
        check(stepSample(x,data,walk,poses,normal).a==777,"Wrong harvest destination");
        const auto calls=allocation_test::calls;
        for(int j=0;j<=250;j++){
            x.step.age=j*.001f;
            x.time=std::max(0.f,x.step.age-.05f)*(pickup?5.4f:1.5f);
            auto s=stepSample(x,data,crop,poses,normal);
            check(!s.canGrip && s.mix>=0 && s.mix<=1,"Invalid harvest entry");
            if(j==200 && pickup)check(s.a>=poses.reach && s.b<poses.rise,"Lost pickup handoff");
            if(j>=240)check(s.a==777,"Delayed harvest contact");
        }
        check(allocation_test::calls==calls,"Harvest entry allocation");
        x.step.age=.03f;
        x.recoveryExit=1;
        check(stepSample(x,data,crop,poses,normal).a==777,"Recovery mixed into harvest");
    }
    for(auto source:{Step::harvest,Step::water}){
        const auto &work=data.clips.at(source==Step::water?poses.waterIndex:poses.harvestIndex);
        for(auto target:{Step::rest,Step::walk,Step::run}){
            const auto &dst=data.clips[poses.stepIndex[unsigned(target)-1]];
            WorldActor x;x.clip=target==Step::walk?"walk":target==Step::run?"run":"idle";
            x.time=.14f;
            x.step={source,float((work.times[work.frames-4]+work.times[work.frames-3])*.5),.12f,0,0};
            const CratePoses::Sample normal{poses.offset(dst,0,4),poses.offset(dst,0,5),.2f};
            auto first=stepSample(x,data,dst,poses,normal);
            check(first.a==poses.offset(work,0,work.frames-4) && std::abs(first.mix-.5f)<.0001f,"Missed last work sample");
            const auto calls=allocation_test::calls;
            for(int j=0;j<=330;j++){
                x.step.age=.001f*j;
                auto sample=stepSample(x,data,dst,poses,normal);
                check(sample.mix>=0 && sample.mix<=1,"Invalid work transition");
                if (target == Step::run)
                    check(sample.canGrip == (source == Step::water && x.step.age < .079f),
                          "Wrong running hand during release");
                else if(j<140)check(sample.canGrip==(source==Step::water),"Wrong hand during release");
                if(j>=240)check(!sample.canGrip,"Water grip survived the release");
                if(x.step.age>=stepDuration(source,target))
                    check(sample.a==normal.a && sample.b==normal.b && sample.mix==normal.mix,"Worker clock shifted");
            }
            check(calls==allocation_test::calls,"Heap during work transition");
            // After releasing the tool, braking or changing speed still
            // starts from the displayed first stride, including its tail.
            if (travelling(target)) {
                for (auto dest : {Step::rest, Step::walk, Step::run, Step::watch}) {
                    if (target == dest) continue;
                    const auto &nextClip = data.clips[poses.stepIndex[unsigned(dest)-1]];
                    for (float left : {.075f,.045f,.021f,.005f}) {
                        x.step.age = stepDuration(source,target)-left;
                        if (x.step.age<=workRelease(source,target)) continue;
                        const auto prior = stepSample(x,data,dst,poses,normal);
                        WorldActor y;
                        y.clip=name(dest);
                        y.time=.18f;
                        const auto n=allocation_test::calls;
                        projectStep(y,x,.04f);
                        interpolateStep(x,y,1.f);
                        const auto now=stepSample(y,data,nextClip,poses,normal);
                        check(y.step.redirect.to==target && y.step.age==0 &&
                              prior.a==now.a && prior.b==now.b && prior.mix==now.mix && !now.canGrip,
                              "Lost first stride after tool release");
                        y.step.age=redirectEnd;
                        check(stepSample(y,data,nextClip,poses,normal).a==normal.a,
                              "Field departure delayed locomotion");
                        check(n==allocation_test::calls,"Heap during departure");
                    }
                }
            }
            // Any change of destination within the common arm release
            // must keep both sampled rows, grip and interpolation weight.
            {
                for (auto nextStep : {Step::rest, Step::walk, Step::run}) {
                    if (target == nextStep) continue;
                    WorldActor y = x;
                    y.clip = nextStep == Step::walk ? "walk" : nextStep == Step::run ? "run" : "idle";
                    const auto &nextClip = data.clips[poses.stepIndex[unsigned(nextStep)-1]];
                    for (float age : {.006f,.03f,.05f,.075f,.083f,.12f,.18f,.22f}) {
                        if (age >= workRelease(source, target)) continue;
                        x.step.age = age;
                        y.step = {};
                        projectStep(y,x,.04f);
                        interpolateStep(x,y,1.f);
                        const auto prev = stepSample(x,data,dst,poses,normal);
                        const auto next = stepSample(y,data,nextClip,poses,normal);
                        check(prev.a == next.a && prev.b == next.b && prev.canGrip == next.canGrip &&
                              std::abs(prev.mix-next.mix) < .00001f, "Destination change interrupted release");
                    }
                }
            }
            x.step.age=0;x.motionId=4;
            check(stepSample(x,data,dst,poses,normal).a==normal.a,"Physical work exit");
        }
    }
    WorldActor a;
    const char *names[] = {"idle","walk","run","alert","carry"};
    for (unsigned from = 0; from < 5; ++from) {
        const auto &src = data.clips[poses.stepIndex[from]];
        for (unsigned to = 0; to < 4; ++to) {
            if (from==to || (from==4 && (to==0 || to==3))) continue;
            const auto &dst = data.clips[poses.stepIndex[to]];
            a.clip = names[to];
            a.time = 0;
            a.step = {workerStep(names[from]),0,0,0,0};
            const CratePoses::Sample normal{poses.offset(dst,0,0),poses.offset(dst,0,1),0};
            auto at = [&](float t) {
                a.step.age = t;
                return stepSample(a,data,dst,poses,normal);
            };
            auto start = at(0);
            check(start.a==src.baseFloat4 && start.mix==0,"Start changed last pose");
            const auto end = stepDuration(a.step.from,workerStep(a.clip));
            for (float t=.001f; t<end; t+=.003f) {
                const auto s=at(t);
                check(s.mix>=0 && s.mix<=1,"Invalid step blend");
                for (auto off : {s.a,s.b}) {
                    bool inside=false;
                    for (auto index : poses.stepIndex) {
                        auto &c=data.clips[index];
                        const auto stride=unsigned(c.bones.size()+c.attachments.size())*4;
                        if (off>=c.baseFloat4 && off+112<=c.baseFloat4+c.frames*c.layers*stride)
                            inside=true;
                    }
                    check(inside,"Step escaped skeletal palette");
                }
            }
            if (from==2 && to==1) {
                for (unsigned frame : {0u, 6u, 16u}) {
                    a.step.phase = float(src.times[frame]);
                    const auto mid = at(.012f + .5f*(end-.035f-.012f));
                    const auto expected = poses.passingOffset(frame!=6);
                    check((mid.a==expected && mid.mix<.0001f) ||
                          (mid.b==expected && mid.mix>.9999f), "Missed free foot during braking");
                }
            }
            const auto finalPose=at(end);
            check(finalPose.a==normal.a && finalPose.b==normal.b && finalPose.mix==normal.mix,
                  "Step missed the live sample");
            a.recoveryExit=.5f;
            check(at(0).a==normal.a,"Step overwrote recovery");
            a.recoveryExit=0;
        }
    }
}
static void canTest(const ActorPackage &data, const ActorUpload &source, const CratePoses &poses,
                    const std::vector<float> &rows, const std::string &) {
    check(poses.canReady,"Water preparation missing");
    {
        float palm[16]={1,0,0,0,0,1,0,0,0,0,1,0,.4f,.2f,.7f,1}, bent[16], part[16];
        const grip::V knuckle{.42f,.11f,.68f};
        std::memcpy(bent,palm,64);
        grip::twist(bent,knuckle,{1,.5f,-.2f},1.95f);
        for(float t:{0.f,.25f,.5f,.75f,1.f}){
            check(CratePoses::openFingers(part,palm,bent,t),"Finger rotation");
            float expected[16];std::memcpy(expected,palm,64);
            grip::twist(expected,knuckle,{1,.5f,-.2f},1.95f*t);
            for(int j=0;j<16;++j)check(std::abs(part[j]-expected[j])<.00001f,"Moving knuckle");
        }
    }
    const auto &walk=data.clips[poses.stepIndex[1]];
    auto row=[&](unsigned frame) {
        const auto offset=poses.canOffset(frame)-walk.baseFloat4;
        check((offset+112)*4<=rows.size(),"Can pose escaped palette");
        return rows.data()+4*offset;
    };
    for(size_t i=0;i<data.clips.size();++i) {
        const auto *clip=source.matrices.slices[i].data;
        if(data.clips[i].name=="Plant") {
            check(!std::memcmp(row(96),clip+96*28*64,28*64),"Reach start popped");
            for(unsigned k=96;k<=114;k++) {
                check(!std::memcmp(row(k)+18*16,clip+(28*k+18)*64,10*64),"Reach moved feet");
                if(k==96)continue;
                const auto *a=row(k-1)+15*16, *b=row(k)+15*16;
                auto mid=[&](unsigned off){return (grip::col(a+off)+grip::col(b+off))*.5f;};
                check(grip::dot(mid(0),grip::cross(mid(4),mid(8)))>.94f,"Forearm collapsed");
            }
        }
        if(data.clips[i].name=="Water")
            for(int j:{9,14})check(!std::memcmp(row(114)+j*16,clip+j*64,4*64),"Can handoff popped");
    }
}
static void loadTest(const ActorPackage &data, ActorUpload &source, const std::string &model) {
    auto original = source.matrices.slices;
    auto bytes = source.matrices.bytes;
    CratePoses poses;
    std::vector<float> rows;
    check(poses.build(model, data, source, rows), "Worker load poses missing");
    // Leave the last launch key at rest and meet the live clock at gait speed.
    // 2.874 rounds to the loop end. Sample both sides of the wrap.
    for (float target : {1.f,2.874f}) {
        const float key = target==1.f ? 1.f : 0.f;
        float last = 0.f;
        for (int ms=1;ms<=41;++ms) {
            const float clock = key+.0015f*ms;
            auto sample = poses.launchPose(1.f-(.129f+.001f*ms)/.17f,1.f,clock,1.f,target);
            const float phase = ((sample.a-poses.carryBase)/CratePoses::loaded+sample.mix)/30.f-key;
            check(phase>=last-.00001f && phase<=.0015f*ms+.00001f, "Crate launch overshot");
            if (ms==41) check(std::abs(phase-.0615f)<.00001f && std::abs(phase-last-.0015f)<.0001f,
                              "Crate launch failed to meet gait speed");
            last=phase;
        }
    }
    stepTest(data, poses);
    canTest(data, source, poses, rows, model);
    check(bytes == source.matrices.bytes, "Load palette grew");
    for (size_t i = 0; i < data.clips.size(); ++i) {
        auto &clip = data.clips[i];
        if (clip.name != "Walk_Skip") {
            check(original[i].data == source.matrices.slices[i].data, "Load changed another clip");
            continue;
        }
        check(rows.size() * 4 == original[i].length, "Load stream changed size");
        for (unsigned layer = 0; layer < 5; ++layer)
            for (unsigned frame = 0; frame < 88; ++frame) {
                auto offset = poses.offset(clip, layer, frame) - clip.baseFloat4;
                check(!std::memcmp(rows.data() + offset * 4,
                                   original[i].data + (layer * 88 + frame) * 28 * 64, 28 * 64),
                      "Load changed walk or recovery");
            }
        for (bool left : {false,true}) {
            auto offset = poses.passingOffset(left) - clip.baseFloat4;
            const auto *mid = rows.data() + 4*offset;
            const auto *walk = rows.data() + (2*88 + (left ? 24 : 4))*28*16;
            check(!std::memcmp(mid+18*16,walk+18*16,10*64), "Changed passing leg geometry");
            for (const auto &fit : grip::fits) {
                if (fit.model != model) continue;
                for (unsigned arm : {9u,14u}) {
                    auto p = arm==9 ? fit.left.shoulder : fit.right.shoulder;
                    auto gap = grip::point(mid+arm*16,p) - grip::point(walk+arm*16,p);
                    check(grip::dot(gap,gap)<1e-10f, "Arm detached during braking");
                }
            }
        }
        auto first = rows.data() + 353 * 28 * 16;
        auto carry = first + 25 * 28 * 16;
        for (const auto &fit : grip::fits) if (fit.model == model) {
            for (int side : {0, 1}) {
                const auto &arm = side ? fit.right : fit.left;
                auto gap = [&](const float *row) {
                    const auto *p = row + (side ? 14 : 9) * 16;
                    auto delta = grip::point(p + 16, arm.wrist) - grip::point(p + 32, arm.wrist);
                    return grip::dot(delta, delta);
                };
                for (unsigned k = 0; k <= CratePoses::reachSteps; k++) {
                    const auto *row = first + k * 28 * 16;
                    check(gap(row) < (k < 18 ? .015f * .015f : 1e-10f), "Wrist detached on pickup");
                }
                const auto *drop = carry + (CratePoses::riseSteps + 1) * 37 * 16;
                for (unsigned k = 0; k <= CratePoses::releaseSteps; k++)
                    check(gap(drop + k * 28 * 16) < .005f * .005f, "Wrist detached on release");
            }
        }
        check(!std::memcmp(first + 24 * 28 * 16, carry, 28 * 64), "Pickup handoff mismatch");
        check(!std::memcmp(carry + 8 * 37 * 16, carry + 9 * 37 * 16, 28 * 64), "Release handoff mismatch");
        for (unsigned k = 0; k < 9; ++k) {
            const auto pose = carry + k * 37 * 16;
            for (int j = 29; j < 37; ++j)
                check(!std::memcmp(pose + 28 * 16, pose + j * 16, 64), "Split crate");
            for (auto &fit : grip::fits)
                if (fit.model == model)
                    for (int side : {0, 1}) {
                        const auto &arm = side ? fit.right : fit.left;
                        auto p = pose + (side ? 14 : 9) * 16;
                        auto wrist = grip::point(p + 16, arm.wrist);
                        auto delta = wrist - grip::point(pose + 28 * 16, arm.target);
                        auto x = grip::point(p, arm.elbow) - grip::point(p, arm.shoulder);
                        auto y = wrist - grip::point(p + 16, arm.elbow);
                        check(grip::dot(delta, delta) < 1e-10f && x.y < -.09f && y.z > .075f &&
                                  x.z * y.y - x.y * y.z > .01f,
                              "Lost support or inverted elbow");
                    }
        }
        for (float v : rows)
            check(std::isfinite(v), "Invalid load palette");
    }
    // The live path reuses the stride allocation. Both renderers must sample
    // the preserved rest row even when the upper layer is only partially mixed.
    source.matrices.slices = original;
    std::vector<float> strideRows;
    check(stride::prepare(model, data, source, strideRows), "No stride allocation");
    const auto *prior = strideRows.data();
    WorkerPoses shared;
    check(shared.build(model, data, source, strideRows) && prior == strideRows.data() &&
              shared.rest == poses.rest && shared.stepReady, "Shared stride packing failed");
    {
        const auto carry = std::find_if(data.clips.begin(),data.clips.end(),
                                        [](const auto &c){ return c.name=="Carry_Crate"; });
        check(carry!=data.clips.end(),"Missing crate");
        const auto &slice=source.matrices.slices[carry-data.clips.begin()];
        std::vector<float> box(slice.length/sizeof(float));
        std::memcpy(box.data(),slice.data,slice.length);
        const auto before=box, walk=strideRows;
        float anchor = data.crateFoot[2];
        const auto calls=allocation_test::calls;
        check(!stride::transfer(data,box,strideRows,anchor) && anchor==data.crateFoot[2] &&
              strideRows==walk && box==before,"Invalid gait layout");
        check(stride::transfer(data,strideRows,box,anchor) && calls==allocation_test::calls,"Stride transfer allocation");
        check(std::abs(anchor-data.crateFoot[2]-(box[14]-before[14]))<1e-6f,
              "Loose crate anchor missed the first transferred row");
        for(unsigned k=0;k<88;++k){
            const auto dz=strideRows[k*448+14]-walk[k*448+14];
            check(std::abs(dz)<.023f && (k!=0 || dz>.004f),"Unexpected skip travel");
            if(k==87)check(std::abs(dz-(strideRows[14]-walk[14]))<1e-6f,"Open gait loop");
            for(unsigned n=0;n<37*16;++n){
                auto p=k*37*16+n;
                check(std::abs(box[p]-before[p]-(n%16==14 ? .5f*dz : 0.f))<1e-6f,"Crate lost hand contact");
            }
            for(unsigned l=0;l<5;++l)for(unsigned n=0;n<448;++n){
                auto p=(88*l+k)*448+n;
                const float delta=n%16==14 ? (1.f-.25f*l)*dz : 0.f;
                check(std::abs(strideRows[p]-walk[p]-delta)<1e-6f,"Distorted stance or packed pose");
            }
        }
        const auto transferred = strideRows, loadedRows = box;
        const auto atRoll = allocation_test::calls;
        stride::rollingStep(model,data,strideRows,box);
        check(atRoll == allocation_test::calls, "Roll allocated during preparation");
        const auto checkRoll = [&](const auto &prior, const auto &next, size_t width) {
            unsigned moved = 0;
            for (size_t i=0;i<88;++i) {
                const auto *a=prior.data()+i*width*16, *b=next.data()+i*width*16;
                check(!std::memcmp(a,b,18*64) && !std::memcmp(a+28*16,b+28*16,(width-28)*64),
                      "Boot roll moved torso or props");
                for (unsigned j : {20u,25u}) {
                    float dz=b[j*16+14]-a[j*16+14];
                    check(std::abs(dz)<.024f,"Excessive boot travel");
                    moved+=std::abs(dz)>.01f;
                    for (size_t f=j*16;f<(j+3)*16;++f)
                        check(std::abs(b[f]-a[f]-(f%16==14 ? dz : 0.f))<1e-6f,"Boot lost its shape");
                }
            }
            check(moved>10 && !std::memcmp(prior.data()+88*width*16,next.data()+88*width*16,
                  (prior.size()-88*width*16)*sizeof(float)), "Missing roll or changed recovery");
            for (size_t f=18*16;f<28*16;++f)
                check(std::abs(next[f]-next[87*width*16+f])<.0001f,"Open boot loop");
        };
        checkRoll(transferred,strideRows,28);
        checkRoll(loadedRows,box,37);
        std::copy(walk.begin(),walk.end(),strideRows.begin());
    }
    WorldActor worker{};
    worker.model = model;
    worker.clip = "walk";
    worker.time = 1.7f;
    wild::actors::Sample sample{};
    for (float recovery : {.87f, 1.f}) {
        worker.recoveryExit = recovery;
        check(wild::actors::sample(data, worker, sample, &shared) &&
                  sample.upperA == shared.rest && sample.upperB == shared.rest &&
                  (recovery < 1.f || (sample.lowerA == shared.rest && sample.lowerB == shared.rest)),
              "Packed transition leaked into recovery");
    }
    for (auto clip:{"walk","run"}) for (float weight:{.125f,.375f,.625f,.875f}) {
        auto visual=worker;
        visual.clip=clip;visual.time=clip[0]=='r' ? .65f : 2.86f;
        visual.faceTraits=3;visual.recoveryExit=0;visual.gaitSample=weight;
        auto reference=visual;
        reference.gaitSample=-1;reference.recoveryExit=weight;
        wild::actors::Sample expected;
        check(wild::actors::sample(data,reference,expected,&shared) &&
              wild::actors::sample(data,visual,sample,&shared) &&
              sample.lowerA==expected.lowerA && sample.lowerB==expected.lowerB &&
              sample.upperA==expected.upperA && sample.upperB==expected.upperB &&
              sample.fraction==expected.fraction && sample.layer==expected.layer &&
              sample.layer==.5f,"Interpolated recovery read a different packed row");
    }
    worker.recoveryExit = 0;
    worker.clip = "carry";
    worker.load.planted = 1;
    worker.load.rise = 0;
    check(wild::actors::sample(data, worker, sample, &shared) &&
              sample.lowerA == shared.rise && sample.fraction == 0, "Pickup row not selected");
    // The box disappears at delivery, but the skeleton must start
    // exactly on the displayed phase, including partial braking.
    worker.load.rise = 1;
    for (float phase : {.35f, 1.12f, 2.55f, 2.874f}) {
        for (float planted : {0.f, .2f, .8f, 1.f}) {
            worker.time = phase;
            worker.load.planted = planted;
            wild::actors::Sample held;
            check(wild::actors::sample(data,worker,held,&shared),"Missing carry pose");
            for (auto next : {"idle","walk","run"}) {
                WorldActor out;
                out.model=model;
                out.clip=next;
                if (out.clip=="idle") {
                    out.load.lastPhase=phase;
                    out.load.release=.000001f;
                    out.load.planted=planted;
                } else {
                    out.step={WorldActor::Step::box,phase,.2f,0,planted};
                }
                check(wild::actors::sample(data,out,sample,&shared),"Missing delivery pose");
                auto weight=[](const auto &s, unsigned row) {
                    return (s.lowerA==row ? 1.f-s.fraction : 0.f) + (s.lowerB==row ? s.fraction : 0.f);
                };
                for (auto row : {held.lowerA,held.lowerB,sample.lowerA,sample.lowerB})
                    check(std::abs(weight(held,row)-weight(sample,row))<.00002f,"Delivery changed carry phase");
            }
        }
    }
    // A restart in the last part of the drop still owns the blended
    // shoulders. Compare equivalent keys, since idle zero is also stored in Walk.
    for (float release : {.86f, .90f, .95f, .96f, .98f, .99f, 1.f}) {
        WorldActor p;
        p.clip="idle";
        p.model=model;
        p.faceTraits=3;
        p.time=2.27f;
        p.load.release=release;
        p.load.planted=.9f;
        wild::actors::Sample before;
        check(wild::actors::sample(data,p,before,&shared),"Missing idle release");
        const auto &idle = data.clips.at(shared.stepIndex[unsigned(Step::rest)-1]);
        auto sameRow = [&](unsigned key) {
            return key == shared.rise+(CratePoses::riseSteps+1)*CratePoses::loaded+
                          CratePoses::releaseSteps*CratePoses::skeleton ? idle.baseFloat4 : key;
        };
        auto weight=[&](const auto &s, unsigned row) {
            return (sameRow(s.lowerA)==row ? 1.f-s.fraction : 0.f) +
                   (sameRow(s.lowerB)==row ? s.fraction : 0.f);
        };
        for (auto next : {"walk","run"}) {
            WorldActor out;
            out.model=model;
            out.faceTraits=3;
            out.clip=next;
            out.time=.04f;
            projectWorkerTransition(out,{p},.04f);
            interpolateStep(p,out,1);
            check(wild::actors::sample(data,out,sample,&shared),"Missing step after delivery");
            for (auto row : {before.lowerA,before.lowerB,sample.lowerA,sample.lowerB})
                check(std::abs(weight(before,sameRow(row))-weight(sample,sameRow(row)))<.00002f,
                      "Last idle blend lost at restart");
        }
    }
    // A partial stop can reach the standing key before the brake clock
    // completes. The fresh step must no longer chase the pre-stop stride.
    {
        WorldActor last;
        last.model=model;
        last.faceTraits=3;
        last.clip="harvest";
        last.time=3.58f;
        last.load.pickup=true;
        auto move=[&](bool walking,float span) {
            WorldActor next;
            next.clip="carry";
            next.model=model;
            next.faceTraits=3;
            next.z=last.z+(walking ? 1.08f*span : 0.f);
            const float clock=last.clip=="carry" ? last.time : 2.45f;
            next.time=std::fmod(clock+(walking ? 1.5f*span : 0.f),2.875f);
            projectWorkerTransition(next,{last},span);
            last=next;
        };
        for (int n=0;n<8;++n) move(true,.02f);
        for (int n=0;n<9;++n) move(false,.02f);
        const float elapsed=.17f*(1-last.load.planted);
        const float target=last.time+1.5f*(.129f-elapsed);
        move(true,.02f);
        check(std::abs(std::remainder(last.step.target-target,2.875f))<.00001f,
              "Restart chased stale crate stride");
        const auto planted=last.load.planted;
        move(false,.04f);
        check(last.load.planted==planted,"Transient obstruction reversed the stride");
        const auto stopped=last;
        move(false,0);
        check(last.step.age==stopped.step.age && last.step.target==stopped.step.target &&
              last.load.planted==planted,"Pause reset interrupted crate transfer");
        for (int n=0;n<6;++n) move(false,.04f);
        check(last.load.planted==1,"Persistent obstruction never settled");
    }
    // A gate may close before the first full stride. Braking may draw the
    // feet back under the torso, but must never reverse the crate pickup.
    for (int stop : {1,2,4,6,8}) {
        WorldActor previous;
        previous.model=model;
        previous.faceTraits=3;
        previous.clip="harvest";
        previous.time=3.58f;
        previous.load.pickup=true;
        const unsigned standing=shared.rise+CratePoses::riseSteps*CratePoses::loaded;
        for (int tick=1;tick<=20;tick++) {
            WorldActor next;
            next.model=model;
            next.faceTraits=3;
            next.clip="carry";
            next.z=.0216f*std::min(tick,stop);
            next.time=1.f+.03f*std::min(tick,stop);
            projectWorkerTransition(next,{previous},.02f);
            if (tick>=4) {
                for (float tail : {1.f,.5f,0.f}) {
                    auto pose=next;
                    interpolateLoad(previous,pose,tail);
                    check(wild::actors::sample(data,pose,sample,&shared),"Gate lost crate pose");
                    auto bent=[&](unsigned row){return row>=shared.rise && row<standing;};
                    check((!bent(sample.lowerA) || sample.fraction>.9999f) &&
                          (!bent(sample.lowerB) || sample.fraction<.0001f),"Gate reversed the pickup");
                }
            }
            previous=next;
        }
    }
    // A gate closes on a fractional gait key. Preserve it both at the
    // start of braking and when another publication repeats the same tick.
    for (float gap : {.04f,.126f,.16f,.20f,.25f}) {
        WorldActor moving;
        moving.model=model;
        moving.faceTraits=3;
        moving.clip="carry";
        moving.time=1.114f;
        moving.load.carry=true;
        auto stopped=moving;
        projectWorkerTransition(stopped,{moving},gap);
        check(stopped.step.from==Step::box && stopped.load.planted>0,"Lost gate anchor");
        auto repeat=moving;
        projectWorkerTransition(repeat,{stopped},0.f);
        check(repeat.step.from==Step::box && repeat.step.target==stopped.step.target &&
              repeat.load.planted==stopped.load.planted,"Paused crate changed pose");
        interpolateLoad(moving,stopped,1.f);
        wild::actors::Sample held;
        check(wild::actors::sample(data,moving,held,&shared) &&
              wild::actors::sample(data,stopped,sample,&shared) &&
              held.lowerA==sample.lowerA && held.lowerB==sample.lowerB &&
              std::abs(held.fraction-sample.fraction)<.0001f,"Jump on gate closure");
    }
    // A gate may reopen partway through a missed publication, even at the seam.
    for (float gap : {.126f,.16f,.20f,.25f}) {
        WorldActor queued;
        queued.model=model; queued.faceTraits=3; queued.clip="carry";
        queued.time=2.84f; queued.load.carry=true; queued.load.planted=1;
        auto moving=queued;
        moving.load={};
        moving.z=.1f;
        moving.time=std::fmod(queued.time+.75f*gap,2.875f);
        projectWorkerTransition(moving,{queued},gap);
        const float expected=queued.time+.75f*gap*std::min(1.f,.1495f/std::min(gap,.17f));
        check(moving.step.from==Step::box && std::abs(moving.step.target-expected)<.00001f,
              "Missed gate restart rounded a stride");
        moving.step={};
        moving.time=1.5f;
        projectWorkerTransition(moving,{queued},gap);
        check(moving.step.from==Step::none,"Rewind acquired a gate anchor");
    }
    for (float phase : {0.f,.14f,.38f,.62f}) {
        WorldActor runner;
        runner.model=model; runner.faceTraits=3; runner.clip="run"; runner.time=phase;
        runner.step.otherFoot=true;
        wild::actors::Sample swapped{},standard{};
        check(wild::actors::sample(data,runner,swapped,&shared),"Missing escape phase");
        runner.step.otherFoot=false;
        runner.time=std::fmod(phase+1.f/3,2.f/3);
        // The same key may round to the end of one interval or the beginning
        // of the next. Compare the interpolated position in the Run palette.
        auto key=[](const wild::actors::Sample &s) {
            return double(s.lowerA)+(double(s.lowerB)-s.lowerA)*s.fraction;
        };
        check(wild::actors::sample(data,runner,standard,&shared) &&
              std::abs(key(standard)-key(swapped))<.00001*CratePoses::skeleton,
              "Escape changed cadence");
    }
    for (float t : {0.f,.148f,1.67f,2.8675f}) for (float planted : {0.f,1.f}) {
        WorldActor porter;
        porter.id="porter"; porter.model=model; porter.faceTraits=3; porter.clip="carry";
        porter.time=t; porter.load.carry=true; porter.load.planted=planted;
        wild::actors::Sample held;
        check(wild::actors::sample(data,porter,held,&shared),"Missing loaded frame");
        for (int path : {0,1,2}) {
            WorldActor alarm;
            alarm.id=porter.id; alarm.model=model; alarm.faceTraits=3;
            alarm.clip=path==2 ? "idle" : "run";
            alarm.z=path==1 ? .096f : 0.f;
            alarm.time=.04f;
            projectWorkerTransition(alarm,{porter},.04f,false,true);
            interpolateLoad(porter,alarm,1.f,.04f);
            interpolateStep(porter,alarm,1.f);
            check(!alarm.load.carry && wild::actors::sample(data,alarm,sample,&shared) &&
                  held.lowerA==sample.lowerA && held.lowerB==sample.lowerB &&
                  std::abs(held.fraction-sample.fraction)<.0001f,"Alarm snapped loaded hands");
        }
    }
    // Two opposed loaded steps and a departure after releasing the box.
    for (int path : {0,1,2}) {
        WorldActor prior;
        prior.id="porter"; prior.model=model; prior.faceTraits=3; prior.clip="carry";
        prior.time=path==1 ? 1.f : .35f;
        prior.load.carry=true;
        if (path==2) {
            for (int i=0;i<8;i++) {
                WorldActor idle;
                idle.id=prior.id; idle.model=model; idle.faceTraits=3; idle.clip="idle";
                idle.time=.04f*i;
                projectWorkerTransition(idle,{prior},.04f,false,true);
                prior=idle;
            }
        }
        WorldActor dash;
        dash.id=prior.id; dash.model=model; dash.faceTraits=3; dash.clip="run";
        dash.time=.04f+(path==1 ? .20f : 0.f); dash.z=.096f;
        projectWorkerTransition(dash,{prior},.04f,false,true);
        const auto &run=data.clips.at(shared.stepIndex[unsigned(Step::run)-1]);
        check(wild::actors::sample(data,dash,sample,&shared) &&
              sample.lowerB==shared.offset(run,2,path==0 ? 18 : path==1 ? 8 : 0),
              "Lost escape support after carry");
    }
    // A gate opening one millisecond before the end of the lift must
    // not cost another 52 ms of standing still. Use an actual pickup
    // and let the carry clock cross its loop on the first step.
    {
        auto afterWait=[&](float extra) {
            WorldActor last;
            last.model=model; last.faceTraits=3; last.clip="harvest";
            last.time=3.58f; last.load.pickup=true;
            auto next=[&](float dt,bool move) {
                WorldActor frame;
                frame.model=model; frame.faceTraits=3; frame.clip="carry";
                frame.time=move ? .025f : 2.84f;
                frame.z=move ? .0432f : 0.f;
                projectWorkerTransition(frame,{last},dt);
                last=frame;
            };
            for(int i=0;i<4;i++) next(.04f,false);
            next(extra,false);
            next(.04f,true);
            check(last.step.from==Step::box,"Missing crate launch");
            wild::actors::Sample pose;
            check(wild::actors::sample(data,last,pose,&shared),"Missing carry rows");
            return pose;
        };
        const auto early=afterWait(.019f), full=afterWait(.021f);
        check(early.lowerA==full.lowerA && early.lowerB==full.lowerB &&
              full.fraction>.25f && std::abs(early.fraction-full.fraction)<.015f,
              "Almost complete lift delayed the first loaded stride");
    }
    // The gate closes for one tick, then the porter must target the
    // fresh clock without swapping support at the interpolation boundary.
    {
        WorldActor last;
        last.model=model; last.faceTraits=3; last.clip="harvest";
        last.time=3.58f; last.load.pickup=true;
        auto move=[&](float span,bool walk) {
            WorldActor a;
            a.model=model; a.faceTraits=3; a.clip="carry";
            a.z=last.z+(walk?span*1.08f:0.f);
            a.time=last.clip=="harvest"?1.275f:last.time+(walk?span*1.5f:0.f);
            projectWorkerTransition(a,{last},span);
            last=a;
        };
        for(int i=0;i<4;i++) move(.04f,false);
        move(.019f,false);
        move(.04f,true);
        move(.04f,false);
        const auto stopped=last;
        move(.04f,true);
        check(std::abs(last.step.target-(stopped.time+.129f*1.5f))<.00001f,"Stale stride after gate");
        auto boundary=last;
        interpolateLoad(stopped,boundary,1.f,.04f);
        wild::actors::Sample held, resumed;
        check(wild::actors::sample(data,stopped,held,&shared) &&
              wild::actors::sample(data,boundary,resumed,&shared) &&
              held.lowerA==resumed.lowerA && held.lowerB==resumed.lowerB &&
              std::abs(held.fraction-resumed.fraction)<.00001f,"Restart swapped feet");
        boundary=last;
        interpolateLoad(stopped,boundary,.85f,.04f);
        check(std::abs(boundary.load.planted-1.f)<.00001f,"Missing standing pivot");
    }
    // An alarm or delivery can pre-empt a pickup before the box reaches the chest.
    for (bool moving : {false,true}) {
        WorldActor picked;
        picked.model=model;
        picked.faceTraits=3;
        picked.clip="harvest";
        picked.time=3.5f;
        picked.load.pickup=true;
        for (int n=1;n<=4;++n) {
            WorldActor lift;
            lift.model=model;
            lift.faceTraits=3;
            lift.clip="carry";
            lift.z=moving ? n*.0432f : 0.f;
            lift.time=std::fmod(2.74f+(moving ? n*.06f : 0.f),2.875f);
            projectWorkerTransition(lift,{picked},.04f);
            wild::actors::Sample held;
            check(lift.load.rise<1 && wild::actors::sample(data,lift,held,&shared),"Missing pickup");
            for (auto dest : {"idle","walk","run"}) {
                WorldActor out;
                out.model=model;
                out.faceTraits=3;
                out.clip=dest;
                out.z=lift.z+(out.clip=="run" ? .096f : 0.f);
                out.time=.04f;
                projectWorkerTransition(out,{lift},.04f);
                check(out.step.pickupDash==(out.clip=="run"),"Wrong escape after pickup");
                if (out.step.pickupDash) {
                    auto next=out;
                    next.load={};
                    next.step={};
                    next.z+=.096f;
                    next.time+=.04f;
                    projectWorkerTransition(next,{out},.04f);
                    const auto &run=data.clips.at(shared.stepIndex[unsigned(Step::run)-1]);
                    const auto first=shared.offset(run,moving ? 3 : 2,0);
                    check(next.step.pickupDash && wild::actors::sample(data,next,sample,&shared) &&
                          (moving ? sample.lowerB>=first && sample.lowerB<first+run.frames*CratePoses::skeleton
                                  : sample.lowerB==first),
                          "Wrong push-off during escape");
                    if (!moving) {
                        auto opposite=next;
                        opposite.step.target+=.5f*run.duration;
                        check(wild::actors::sample(data,opposite,sample,&shared) &&
                              sample.lowerB==shared.offset(run,2,10),"Opposite recovery foot");
                        auto crossing=next;
                        crossing.step.target+=.25f*run.duration;
                        check(wild::actors::sample(data,crossing,sample,&shared) &&
                              sample.lowerB>=shared.offset(run,3,0),"Forced support across stride");
                    }
                    auto still=out;
                    still.z=lift.z;
                    still.step={};
                    still.load={};
                    projectWorkerTransition(still,{lift},.04f);
                    check(!still.step.pickupDash,"Stationary release advanced");
                    for (float phase : {0.f,.44f}) {
                        auto prior=lift;
                        prior.id="porter";
                        still.id=prior.id;
                        still.time=phase;
                        still.step={};
                        still.load={};
                        projectWorkerTransition(still,{prior},0,false,true);
                        auto matches=[&](const WorldActor &row) {
                            return !row.load.carry && wild::actors::sample(data,row,sample,&shared) &&
                                   held.lowerA==sample.lowerA && held.lowerB==sample.lowerB &&
                                   std::abs(held.fraction-sample.fraction)<.0001f;
                        };
                        check(still.step.pickupDash && matches(still),"Alarm before first stride");
                        for (bool blocked : {false,true}) {
                            WorldActor destRow;
                            destRow.model=model;
                            destRow.id=prior.id;
                            destRow.faceTraits=3;
                            destRow.clip=blocked ? "idle" : "run";
                            destRow.z=still.z+(blocked ? 0.f : .096f);
                            destRow.time=blocked ? 1.36f : phase+.04f;
                            if (blocked) {
                                auto direct=destRow;
                                projectWorkerTransition(direct,{prior},.04f,false,true);
                                interpolateLoad(prior,direct,1.f,.04f);
                                interpolateStep(prior,direct,1.f);
                                check(direct.step.pickupDash && matches(direct),
                                      "Skipped Run changed the interrupted pickup rows");
                            }
                            projectWorkerTransition(destRow,{still},.04f,false,true);
                            interpolateLoad(still,destRow,1.f,.04f);
                            interpolateStep(still,destRow,1.f);
                            check(matches(destRow),"Reservation changed lift pose");
                        }
                    }
                }
                interpolateLoad(lift,out,1.f);
                interpolateStep(lift,out,1.f);
                check(!out.load.carry && wild::actors::sample(data,out,sample,&shared) &&
                      held.lowerA==sample.lowerA && held.lowerB==sample.lowerB &&
                      std::abs(held.fraction-sample.fraction)<.0001f,"Jump leaving interrupted pickup");
            }
            picked=lift;
        }
    }
    // Interrupt a launch from a queue during each part of the transfer.
    for (float span : {.04f,.05f,.08f}) {
        WorldActor queued;
        queued.model=model;
        queued.faceTraits=3;
        queued.clip="carry";
        queued.load.carry=true;
        queued.load.planted=1;
        queued.time=2.74f;
        for (int n=1; n*span<.17f; ++n) {
            WorldActor step;
            step.model=model;
            step.faceTraits=3;
            step.clip="carry";
            step.x=1.08f*n*span;
            step.time=std::fmod(2.74f+n*span*1.5f,2.875f);
            projectWorkerTransition(step,{queued},span);
            check(step.step.from==Step::box, "Lost stride through crate lift");
            if (n==1)
                check(std::abs(step.step.target-(step.time+1.5f*(.129f-span)))<.00001f,
                      "Loaded stride must anticipate the same cadence for all ages");
            wild::actors::Sample held;
            check(wild::actors::sample(data,step,held,&shared),"Missing launch");
            for (auto next : {"idle","walk","run","carry"}) {
                WorldActor out;
                out.model=model;
                out.faceTraits=3;
                out.clip=next;
                if (out.clip=="carry") {
                    out.time=step.time;
                    out.x=step.x;
                }
                projectWorkerTransition(out,{step},.04f);
                interpolateLoad(step,out,1.f);
                interpolateStep(step,out,1.f);
                check(wild::actors::sample(data,out,sample,&shared),"Missing interrupted lift");
                check(sample.lowerA==held.lowerA && sample.lowerB==held.lowerB &&
                      std::abs(sample.fraction-held.fraction)<.0001f,"Jump leaving crate launch");
            }
            queued=step;
        }
    }
    // A future asset with real recovery motion must keep the original palette.
    CratePoses changed;
    std::vector<float> scratch;
    check(!changed.build(model, data, source, scratch) && !changed.rest && scratch.empty(),
          "Reused nonconstant recovery data");
    source.matrices.slices = original;
}
static void gripTest(const ActorPackage &data, ActorUpload &source, const std::string &model) {
    const auto original = source.matrices.slices;
    const auto bytes = source.matrices.bytes;
    std::vector<float> gripPose;
    check(grip::prepare(model, data, source, gripPose), "Worker grip missing");
    check(bytes == source.matrices.bytes, "Crate palette grew");
    for (size_t i = 0; i < data.clips.size(); ++i) {
        auto &slice = source.matrices.slices[i];
        if (data.clips[i].name != "Carry_Crate") {
            check(slice.data == original[i].data, "Grip affected another clip");
            continue;
        }
        check(slice.length == original[i].length, "Grip changed clip size");
        for (size_t frame = 0; frame < 88; ++frame) {
            auto base = frame * 37 * 16;
            auto p = gripPose.data() + base;

            for (size_t b = 0; b < 37; ++b) {
                if ((b >= 9 && b <= 12) || (b >= 14 && b <= 17))
                    continue;
                check(!std::memcmp(p + 16 * b, original[i].data + 4 * (base + 16 * b), 64),
                      "Grip moved body or crate");
            }
            for (int hand : {11, 16}) {
                float authored[32];
                std::memcpy(authored, original[i].data + hand * 64, sizeof authored);
                checkFinger(authored, p + 16 * hand);
            }
            for (int bone : {11, 12, 16, 17}) {
                for (int j : {0, 4, 8, 12}) {
                    auto local = [&](const float *start) {
                        auto crate = start + 28 * 16;
                        auto v = grip::col(start + bone * 16 + j);
                        if (j == 12)
                            v = v - grip::col(crate + 12);
                        return grip::V{grip::dot(v, grip::col(crate)), grip::dot(v, grip::col(crate + 4)),
                                       grip::dot(v, grip::col(crate + 8))};
                    };
                    auto drift = local(p) - local(gripPose.data());
                    check(grip::dot(drift, drift) < 1e-10f, "Hand slid on crate");
                }
            }
            for (auto &fit : grip::fits)
                if (fit.model == model) {
                    for (int side : {0, 1}) {
                        auto &arm = side ? fit.right : fit.left;
                        auto wrist = grip::point(p + (side ? 16 : 11) * 16, arm.wrist);
                        auto upper = p + (side ? 14 : 9) * 16;
                        auto x = grip::point(upper, arm.elbow) - grip::point(upper, arm.shoulder);
                        auto y = wrist - grip::point(upper + 16, arm.elbow);
                        check(x.y < -.10f && y.z > .075f && x.z * y.y - x.y * y.z > .01f, "Inverted elbow");
                        float trace = 0;
                        for (int j : {0, 4, 8})
                            trace += grip::dot(grip::col(upper + 16 + j), grip::col(upper + 32 + j));
                        check(trace > 1.f, "Wrist rotation over 90 degrees");
                        auto seam = wrist - grip::point(upper + 16, arm.wrist);
                        auto elbow = grip::point(upper, arm.elbow) - grip::point(upper + 16, arm.elbow);
                        check(grip::dot(seam, seam) < 1e-10f && grip::dot(elbow, elbow) < 1e-10f,
                              "Split carrying arm");
                        auto d = wrist - grip::point(p + 28 * 16, arm.target);
                        check(grip::dot(d, d) < 1e-10f && std::abs(arm.target.x) > .237f, "Wrist off rail");
                    }
                }
        }
    }
    std::vector<float> leftWater, rightWater;
    if (model=="olderMale" || model=="olderFemale")
        check(olderRest(data,source,leftWater,true,model=="olderFemale"),"Missing left arm");
    const auto withLeft=source.matrices.slices;
    auto vertices = source.vertices.slices;
    watering::Binding fingers;
    check(waterElbow(model,data,source,rightWater,fingers),"Missing water grip");
    auto raw = vertices.at(fingers.index);
    const auto &body = data.meshes[fingers.index];
    const auto &profile=*std::find_if(std::begin(grip::fits),std::end(grip::fits),
                                      [&](const auto &v){return v.model==model;});
    std::vector<uint8_t> corrected(raw.data,raw.data+raw.length);
    int cuffs=0, legs[2]{};
    for(size_t j=0;j<raw.length;j+=60){
        auto v=corrected.data()+j;
        watering::sleeveWeights(v,body,profile);
        uint16_t ids[4];
        float prev[4],now[4];
        std::memcpy(ids,v+32,8);
        std::memcpy(prev,raw.data+j+40,16);
        std::memcpy(now,v+40,16);
        float sum=0;
        for(int lane=0;lane<4;lane++){
            float change=now[lane]-prev[lane];
            const unsigned id=ids[lane];
            check(!change || (change<0 ? id==18 || id==23 : id==10 || id==15),
                  "Cuff changed unrelated weight");
            sum+=change;
            if(change<0)++cuffs;
            check(now[lane]>=0,"Negative weight");
        }
        check(std::abs(sum)<1.e-6f,"Cuff lost influence");
        for(int side:{0,1}){
            int fore=10+side*5;
            float influence=0,leg=0;
            for(int lane=0;lane<4;lane++){
                if(ids[lane]==fore)influence+=prev[lane];
                if(ids[lane]==fore+8)leg+=now[lane];
            }
            if(influence>0 && leg>0){
                grip::V p;
                std::memcpy(&p,v,12);
                const auto &arm=side?profile.right:profile.left;
                auto d=arm.wrist-arm.elbow;
                auto q=grip::point(body.bind.data(),p)-arm.elbow;
                q=q-d*std::clamp(grip::dot(q,d)/grip::dot(d,d),0.f,1.f);
                check(grip::dot(q,q)>.055f*.055f,"Thigh still drives forearm");
            }
        }
    }
    check(cuffs>0,"No sleeve correction");
    if(model=="olderMale"){
        for(size_t j=0;j<raw.length;j+=60){
            auto v=corrected.data()+j;
            uint16_t ids[4];std::memcpy(ids,v+32,8);
            float prev[4],now[4];std::memcpy(prev,v+40,16);
            watering::trouserWeights(v,body,ids);
            if(!std::memcmp(v+40,prev,16))continue;
            grip::V p;std::memcpy(&p,v,12);p=grip::point(body.bind.data(),p);
            check(p.y>.21f && p.y<.33f,"Trouser correction outside cuff");
            std::memcpy(now,v+40,16);
            float sum=0;
            for(int k=0;k<4;++k){
                sum+=now[k];
                check(now[k]>=0 && (now[k]==prev[k] ||
                      ((now[k]>prev[k])==((ids[k]>=23)==(p.x<0)))),"Wrong leg");
            }
            check(std::abs(sum-1)<.0001f,"Invalid trouser weights");
            ++legs[p.x<0];
        }
        int shirt = 0;
        for (size_t j=0; j<raw.length; j+=60) {
            auto *v=corrected.data()+j;
            uint16_t ids[4], old[4];
            float w[4], prior[4];
            std::memcpy(ids,v+32,8);
            std::memcpy(old,ids,8);
            std::memcpy(prior,v+40,16);
            watering::waistcoat(v,body,ids);
            std::memcpy(v+32,ids,8);
            std::memcpy(w,v+40,16);
            if (!std::memcmp(prior,w,16) && !std::memcmp(ids,old,8)) continue;
            grip::V p;
            std::memcpy(&p,v,12);
            p=grip::point(body.bind.data(),p);
            check(p.y>.64f && p.y<.91f && std::abs(p.x)<.158f, "Waistcoat extent");
            float total=0, thigh=0;
            for (int k=0;k<4;++k) {
                total+=w[k];
                if (ids[k]==18 || ids[k]==23) thigh+=w[k];
                check(w[k]>=0 && (ids[k]==old[k] || ((old[k]==18 || old[k]==23) && ids[k]==1)),
                      "Invalid waistcoat mapping");
                if (old[k]!=0 && old[k]!=1 && old[k]!=18 && old[k]!=23)
                    check(w[k]==prior[k], "Waistcoat pulled an arm or face");
            }
            check(std::abs(total-1)<.0001f,"Waistcoat weights");
            if (p.y>.80f && std::abs(p.x)<.033f && p.z>.04f) {
                check(thigh<.0001f, "Thigh still drives shirt");
                ++shirt;
            }
        }
        check(shirt>3, "Missing shirt repair");
        check(legs[0]>50 && legs[1]>50,"Missing trouser correction");
    }
    if (const auto *cut = watering::flared(body,profile)) {
        int cleared[2]{}, freed[2]{}, shoulderSeam = 0, panel = 0;
        for(size_t j=0;j<raw.length;j+=60){
            auto *p=corrected.data()+j;
            uint16_t ids[4];
            float before[4], after[4];
            std::memcpy(ids,p+32,8);
            std::memcpy(before,p+40,16);
            watering::freeCuff(p,body,profile,cut,ids);
            std::memcpy(after,p+40,16);
            grip::V pos;
            std::memcpy(&pos,p,12);
            pos=grip::point(body.bind.data(),pos);
            unsigned arm=pos.x<0 ? 14 : 9;
            float total=0;
            for(int k=0;k<4;k++){
                float change=after[k]-before[k];
                total+=change;
                check(after[k]>=0 && (!change || (change<0 ? ids[k]==18 || ids[k]==23 :
                      ids[k]==arm || ids[k]==arm+1)), "Flared sleeve changed another joint");
                if(change<-.3f)++freed[pos.x<0];
            }
            check(std::abs(total)<1.e-6f,"Flared cuff lost influence");
            if (model == "olderMale") {
                if (std::abs(pos.x) <= .158f)
                    check(!std::memcmp(before,after,16), "Cuff moved the waistcoat");
                if (std::abs(pos.x) > .21f && std::abs(pos.x) < .25f && pos.y > .66f &&
                    pos.y < .69f && pos.z > -.055f && pos.z < .02f) {
                    for (int k=0;k<4;++k) {
                        if (ids[k]!=18 && ids[k]!=23) continue;
                        check(after[k] < .0001f, "Thigh still drives rolled cuff");
                        if (before[k] > .3f) ++cleared[pos.x<0];
                    }
                }
            }
            // Shared sleeve/sash boundary at the front of the young farmer's left arm.
            if (model == "youngFemale" && pos.x > .125f && pos.x < .165f &&
                pos.y > .805f && pos.y < .88f && pos.z > .095f && pos.z < .125f) {
                float leg = 0;
                for (int k = 0; k < 4; ++k)
                    if (ids[k] == 18 || ids[k] == 23)
                        leg += after[k];
                check(leg < .25f, "Left upper sleeve pulled into skirt");
                ++shoulderSeam;
            }
            if (model == "youngFemale") {
                float balance[28]{};
                for(int k=0;k<4;++k) balance[ids[k]] -= after[k];
                watering::vest(p,body,ids);
                std::memcpy(p+32,ids,8);
                std::memcpy(after,p+40,16);
                for(int k=0;k<4;++k) {
                    check(ids[k]<28 && after[k]>=0, "Invalid vest weight");
                    balance[ids[k]] += after[k];
                }
                float sum=0;
                for(int k=0;k<28;++k) {
                    sum+=balance[k];
                    if(std::abs(balance[k])<1.e-6f)continue;
                    check(balance[k]>0 ? (k==1 || (k==9 && pos.x>.084f && pos.x<.125f && pos.y<.82f)) : (k==0 || k==8 || k==9 || k==13 || k==14 || k==18 || k==23),
                          "Vest changed an unrelated joint");
                }
                check(std::abs(sum)<1.e-6f, "Vest lost weight");
                if(balance[1]>.01f) {
                    check(pos.y>.69f && pos.y<1.02f && std::abs(pos.x)<.17f, "Vest changed another region");
                    ++panel;
                }
            }
        }
        check(model != "youngFemale" || panel>500,"Missing vest correction");
        check(model != "youngFemale" || shoulderSeam >= 10, "Missing shoulder seam");
        if (model == "olderMale")
            check(cleared[0] && cleared[1], "Missing rolled cuff controls");
        check(freed[0]>10 && freed[1]>10, "No flared cuff correction");
    }
    if (model=="youngMale") {
        unsigned changed=0;
        for (size_t j=0;j<raw.length;j+=60) {
            auto *p=corrected.data()+j;
            uint16_t ids[4];
            std::memcpy(ids,p+32,sizeof ids);
            if (!watering::shirtFront(p,body,ids)) continue;
            std::memcpy(p+32,ids,sizeof ids);
            float w[4],sum=0;
            std::memcpy(w,p+40,sizeof w);
            for (int k=0;k<4;++k) {
                sum+=w[k];
                if (j/60==1868 || j/60==1872 || j/60==332 || (j/60>=8507 && j/60<=8511 && j/60!=8509))
                    check(!w[k] || (ids[k]>=1 && ids[k]<=5), "Placket pulled by limbs");
            }
            check(std::abs(sum-1)<.00001f,"Shirt weight sum");
            ++changed;
        }
        check(changed==256,"Missing young worker shirt region");
    }
    raw.data=corrected.data();
    check(raw.length == fingers.bytes.size(), "Hand mesh grew");
    size_t curled = 0, leftCurled = 0;
    for (size_t j=0; j<raw.length; j+=60) {
        const auto *a = raw.data+j, *b = fingers.bytes.data()+j;
        check(!std::memcmp(a,b,32) && !std::memcmp(a+56,b+56,4), "Water modified geometry");
        float diff[28]{};
        for (int k=0;k<4;k++) {
            uint16_t x,y;
            float u,v;
            std::memcpy(&x,a+32+2*k,2);
            std::memcpy(&y,b+32+2*k,2);
            std::memcpy(&u,a+40+4*k,4);
            std::memcpy(&v,b+40+4*k,4);
            unsigned normal=y&1023u, alt=y>>10;
            check(x<28 && normal<28 && alt<28 && v>=0, "Invalid joint");
            if (normal!=alt) {
                check(((normal==16 || normal==17) && (alt==16 || alt==17)) ||
                      ((normal==11 || normal==12) && (alt==11 || alt==12)), "Changed unrelated joint");
                if (alt==17 && v>.5f) ++curled;
                if (alt==12 && v>.5f) ++leftCurled;
            }
            diff[x]+=u;
            diff[normal]-=v;
        }
        for (float v : diff) check(std::abs(v)<1e-6f, "Grip leaked into ordinary clips");
    }
    check(curled>20 && leftCurled>20, "No fingers on handle");
    std::vector<float> hoe;
    const auto dig=std::find_if(data.clips.begin(),data.clips.end(),[](auto &c){return c.name=="Dig";});
    const bool ready=repair::prepare(model,data,source,fingers,hoe);
    check(ready==(dig!=data.clips.end()), "Unexpected hoe layout");
    if (ready) {
        constexpr size_t stride=32*16;
        if (model=="olderMale") {
            unsigned checked=0;
            for (size_t j=0; j<fingers.bytes.size(); j+=60) {
                uint16_t ids[4];
                float weights[4];
                std::memcpy(ids, fingers.bytes.data()+j+32, sizeof ids);
                std::memcpy(weights, fingers.bytes.data()+j+40, sizeof weights);
                for (int k=0;k<4;++k) {
                    const auto bone=ids[k]&31;
                    if (!weights[k] || (bone!=2 && bone!=4 && bone!=18 && bone!=23)) continue;
                    check(((ids[k]>>5)&31)==bone, "Hoe reassigned a thigh or neck to the waistcoat");
                    ++checked;
                }
            }
            check(checked>1000, "Missing waistcoat control");
        }
        WorkerPoses planting;
        SeedBed bed;
        std::vector<float> work;
        ActorUpload prepared;
        prepared.matrices = source.matrices;
        std::vector<float> unladen;
        grip::freeHands(model, data, prepared, unladen);
        const auto before=prepared.matrices.slices;
        check(planting.build(model,data,prepared,work) &&
              bed.prepare(model,data,prepared,planting,work,hoe),"Plant handoff unavailable");
        planting.handMesh = fingers.index;
        planting.hoeReady = true;
        WorldActor actor{};
        actor.model = model;
        actor.faceTraits = 1;
        actor.clip = "walk";
        actor.time = .15f;
        actor.step = {Step::water, 3.36f, .22f, .05f, 0};
        wild::actors::Sample release{};
        check(wild::actors::sample(data, actor, release, &planting) &&
              release.shift == 10 && release.hand == &body && release.clip->name == "Walk_Skip" &&
              release.clip->attachments.empty(), "Water release lost the hand or retained the tool");
        actor.step.age = .30f;
        check(wild::actors::sample(data, actor, release, &planting) && release.shift == 0,
              "Water grip persisted into normal stride");
        // The last positive task remainder can round to the exact WGA
        // duration. Release both hands from the pose displayed at that key.
        for (auto next : {"idle","walk","run"}) {
            auto wet=actor, dry=actor;
            wet.clip="water"; wet.step={}; wet.load.field=true;
            const auto end=float(data.clips.at(planting.waterIndex).duration);
            for (float t : {std::nextafter(end,0.f),end}) {
                wet.time=t;
                dry.clip=next;
                dry.step={Step::water,t,.22f,0,0};
                wild::actors::Sample last{}, first{};
                check(wild::actors::sample(data,wet,last,&planting) &&
                      wild::actors::sample(data,dry,first,&planting) &&
                      first.lowerA==last.lowerA && first.lowerB==last.lowerB &&
                      std::abs(first.fraction-last.fraction)<.00001f &&
                      first.shift==last.shift && first.clip->attachments.empty(),
                      "Water release replayed first pose");
            }
        }
        for (auto from : {Step::walk, Step::run, Step::rest}) {
            WorldActor x=actor;
            x.clip="water";
            x.load.field=true;
            x.step={from,.05f,0,0,0};
            const auto &src=data.clips.at(planting.stepIndex[unsigned(from)-1]);
            const auto calls=allocation_test::calls;
            for (int k=0;k<=300;++k) {
                x.step.age=k*.001f;
                x.time=std::max(0.f,x.step.age-.05f)*1.5f;
                const bool reaching=x.step.age<stepDuration(from,Step::water);
                wild::actors::Sample s;
                check(wild::actors::sample(data,x,s,&planting) && s.skeletonOnly==reaching &&
                      s.fraction>=0 && s.fraction<=1,"Invalid can approach");
                if(!k)check(s.lowerA==planting.offset(src,0,1) && std::abs(s.fraction-.5f)<.00001f &&
                            s.shift==0,"Can approach missed prior pose");
                if(!reaching)check(s.shift==10,"Water grip not restored");
                if(k%10==0) {
                    int count=0;
                    for(const auto &m:data.meshes)if(!m.rigged) {
                        wild::actors::Pose pose{};
                        wild::actors::Material material{};
                        if(wild::actors::uniforms(data,x,s,m,pose,material))++count;
                    }
                    check(count==(reaching?0:6),"Can appeared before contact or lost a piece");
                }
            }
            for (float initial : {.016f,.05f,.083f,.125f}) {
                WorldActor prev=actor;
                prev.step={};
                prev.clip=from==Step::walk ? "walk" : from==Step::run ? "run" : "idle";
                WorldActor arriving=x;
                arriving.step={};
                arriving.time=.012f;
                projectStep(arriving,prev,initial);
                check(arriving.step.from==from,"Missing standalone can reach");
                const float end=stepDuration(from,Step::water);
                arriving.time+=(end-initial)*(model=="youngMale" || model=="youngFemale"?1.5f:1.f);
                arriving.step.age=end-.000001f;
                wild::actors::Sample early, onTime;
                check(wild::actors::sample(data,arriving,early,&planting) && early.skeletonOnly,
                      "Can visible before handoff");
                arriving.step.age=end;
                check(wild::actors::sample(data,arriving,onTime,&planting) && !onTime.skeletonOnly &&
                      early.lowerA==onTime.lowerA && early.lowerB==onTime.lowerB &&
                      std::abs(early.fraction-onTime.fraction)<.0001f,"Can caught a moving hand");
            }
            check(calls==allocation_test::calls,"Allocation during can approach");
            x.step.age=.03f;
            x.load.field=false;
            check(wild::actors::sample(data,x,release,&planting) && !release.skeletonOnly,
                  "Inactive field retained approach");
            x.load.field=true;
            x.recoveryExit=.3f;
            check(wild::actors::sample(data,x,release,&planting) && !release.skeletonOnly,
                  "Recovery inherited can approach");
            x.recoveryExit=0;
            x.sampleId=1;
            check(wild::actors::sample(data,x,release,&planting) && !release.skeletonOnly,
                  "Live owner inherited can approach");
        }
        actor.step = {};
        auto previous = actor;
        previous.clip = "water";
        previous.time = 3.36f;
        projectWorkerTransition(actor, {previous}, .2f);
        check(actor.step.from == Step::none, "Stale publication bridged a task");
        const auto offset=bed.start-(planting.rest-352*112);
        check(bed.start>=planting.returnOffset(planting.returnRows)+112 && (offset+13*112)*4==work.size(),"Plant overlap");
        check(!std::memcmp(work.data()+offset*4,hoe.data()+12*stride,28*64),"Hoe release popped");
        const auto *last=work.data()+work.size()-28*16;
        if (model=="olderMale") {
            const auto plant = std::find_if(data.clips.begin(),data.clips.end(),
                                             [](const auto &c){return c.name=="Plant";});
            check(plant!=data.clips.end(), "Missing Plant");
            const auto index = size_t(plant-data.clips.begin());
            for (int j : {2,4,18,23})
                check(!std::memcmp(last+16*j,prepared.matrices.slices[index].data+(30*28+j)*64,64),
                      "Hoe release changed neck or leg");
        }
        // The finger joints must not sweep out past both endpoint poses.
        // Check the actual packed skin, including the second hinge.
        const auto *firstSeed = work.data() + offset * 4;
        for (size_t j=0; j<raw.length; j+=60) {
            const auto *v=fingers.bytes.data()+j;
            uint16_t ids[4];
            float weights[4];
            std::memcpy(ids,v+32,8);
            std::memcpy(weights,v+40,16);
            float influence[2]{};
            for (int lane=0; lane<4; ++lane) {
                unsigned id=ids[lane]=(ids[lane]>>5)&31;
                if(id==11 || id==12 || id==21 || id==22)influence[0]+=weights[lane];
                if(id==16 || id==17 || id==26 || id==27)influence[1]+=weights[lane];
            }
            if(std::max(influence[0],influence[1])<=.75f)continue;
            grip::V bind;
            std::memcpy(&bind,v,12);
            bind=grip::point(body.bind.data(),bind);
            const bool right=influence[1]>.75f;
            const auto &arm=right?profile.right:profile.left;
            auto radius=[&](const float *row) {
                grip::V p{};
                for(int lane=0;lane<4;++lane)
                    p=p+grip::point(row+16*ids[lane],bind)*weights[lane];
                auto delta=p-grip::point(row+(right?16:11)*16,arm.wrist);
                return std::sqrt(grip::dot(delta,delta));
            };
            const auto limit=std::max(radius(firstSeed),radius(last))+.020f;
            for(unsigned k=1;k<SeedBed::steps;++k)
                check(radius(firstSeed+k*28*16)<limit,"Finger stretched during hoe release");
        }
        for (size_t n=0;n<data.clips.size();n++) if(data.clips[n].name=="Plant") {
            std::array<float,28*16> end;
            std::memcpy(end.data(),before[n].data+30*28*64,sizeof end);
            // Compare the actual skinned vertex at the switch back to Plant.
            for(size_t j=0;j<raw.length;j+=60) {
                auto p=fingers.bytes.data()+j;
                grip::V v;
                std::memcpy(&v,p,12);
                v=grip::point(data.meshes[fingers.index].bind.data(),v);
                grip::V plain{},hoeEnd{};
                float totals[28]{};
                for(int lane=0;lane<4;lane++){
                    uint16_t code,org;
                    float wt,old;
                    std::memcpy(&code,p+32+lane*2,2);
                    std::memcpy(&org,raw.data+j+32+lane*2,2);
                    std::memcpy(&wt,p+40+lane*4,4);
                    std::memcpy(&old,raw.data+j+40+lane*4,4);
                    unsigned normal=code&31u,tool=(code>>5)&31u;
                    check(tool<28 && normal<28 && (code>>10)<28,"Packed worker joint");
                    if(normal>=20 && normal<=22)check(tool==20,"Left boot moved");
                    if(normal>=25 && normal<=27)check(tool==25,"Right boot moved");
                    totals[org]+=old;
                    totals[normal]-=wt;
                    plain=plain+grip::point(end.data()+16*org,v)*old;
                    hoeEnd=hoeEnd+grip::point(last+16*tool,v)*wt;
                }
                for(float diff:totals)check(std::abs(diff)<1.e-6f,"Ordinary grip changed");
                auto delta=plain-hoeEnd;
                check(grip::dot(delta,delta)<1.e-9f,"Seed handoff popped");
            }
        }
        // A low elbow can still fold forwards. Check both the signed bend and
        // the angle, including interpolation by the vertex shader.
        auto workingArms = [&](const uint8_t *rows, unsigned count, unsigned bones) {
            for (unsigned tick = 0; tick <= (count - 1) * 4; ++tick) {
                unsigned k = std::min(tick / 4, count - 2);
                for (int side : {0, 1}) {
                    float m[48], next[48];
                    const auto *p = rows + (k * bones + (side ? 14 : 9)) * 64;
                    std::memcpy(m, p, sizeof m);
                    std::memcpy(next, p + bones * 64, sizeof next);
                    for (int j = 0; j < 48; ++j)
                        m[j] += (next[j] - m[j]) * (.25f * tick - k);
                    const auto &arm = side ? profile.right : profile.left;
                    for (int pivot : {0, 16}) {
                        const auto e = grip::point(m + pivot, arm.elbow);
                        const auto a = e - grip::point(m, arm.shoulder);
                        const auto b = grip::point(m + 32, arm.wrist) - e;
                        float len = std::sqrt(grip::dot(a, a) * grip::dot(b, b));
                        check(a.y < -.02f && len > .01f && grip::cross(b, a).x > .015f * len &&
                                  grip::dot(a, b) > -.8f * len, "Reversed or overflexed working elbow");
                    }
                }
            }
        };
        workingArms(reinterpret_cast<const uint8_t *>(hoe.data()), 70, 32);
        workingArms(reinterpret_cast<const uint8_t *>(work.data()+offset*4), SeedBed::steps+1, 28);
        for (size_t n = 0; n < data.clips.size(); ++n)
            if (data.clips[n].name == "Plant")
                workingArms(before[n].data, 115, 28);
        auto inward=[&](const float *row) {
            for(int side:{0,1}) {
                const auto *basis=fingers.restBasis.data();
                auto normal=watering::local(basis,grip::col(basis+16));
                if(!side)normal.x=-normal.x;
                auto palm=grip::axis(row+(side?16:11)*16,normal);
                const float sign=side?1.f:-1.f;
                check(sign*palm.x>.19f && sign*grip::dot(palm,grip::col(row+3*16))>.2f,
                      "Outward hoe palm");
            }
        };
        for(unsigned k=0;k<=SeedBed::steps;k++)inward(work.data()+(offset+k*112)*4);
        planting.seed = bed;
        const auto runIndex = planting.stepIndex[unsigned(Step::run)-1];
        const auto &run = data.clips[runIndex];
        auto &slot = prepared.matrices.slices[runIndex];
        const auto originalRun = slot;
        const auto bytesBefore = prepared.matrices.bytes;
        std::vector<float> reach;
        std::vector<uint8_t> distinct(slot.data, slot.data+slot.length);
        distinct.back() ^= 1;
        slot.data = distinct.data();
        check(!planting.prepareReach(model,data,prepared,hoe,reach) && !planting.hoeReach &&
              slot.data==distinct.data(), "Changed a distinct recovery pose");
        slot = originalRun;
        check(planting.prepareReach(model,data,prepared,hoe,reach) && planting.hoeReach &&
              slot.length==originalRun.length && prepared.matrices.bytes==bytesBefore, "Missing hoe reach");
        for (unsigned l=0;l<5;++l) for (unsigned k=0;k<21;++k) {
            unsigned off = planting.offset(run,l,k)-run.baseFloat4;
            check(!std::memcmp(originalRun.data+(l*21+k)*28*64,slot.data+off*16,28*64),
                  "Hoe reach changed running or recovery");
        }
        check(planting.catchUp==run.baseFloat4+99*28*4, "Missing pickup arcs");
        {
            WorldActor crop;
            crop.id="worker-1";crop.model=model;crop.faceTraits=42;
            crop.clip="harvest";crop.time=3.56f;crop.load.field=true;
            const auto pose=planting.select(crop,{7,9,.5f});
            const auto hold=planting.rise+CratePoses::riseSteps*CratePoses::loaded;
            check(pose.a==hold+CratePoses::loaded && pose.mix==0,"Harvest missed the handles");
            std::vector<WorldActor> before{crop};
            for (float dz : {0.f,.04f}) {
                auto box=crop;box.clip="carry";box.load={};box.z=dz;box.time=.72f;
                projectWorkerTransition(box,before,.04f);
                interpolateLoad(crop,box,1.f);
                const auto loaded=planting.select(box,{7,9,.5f});
                check(box.load.carry && box.load.planted==1 && box.load.rise==1 &&
                      loaded.b==hold && loaded.mix==1,"First crate frame missed standing grip");
            }
            crop.load.field=false;
            check(planting.select(crop,{7,9,.5f}).a==7,"Plain harvest changed");
        }
        for (float first : {.44f, .73f, 1.24f, 2.12f, 2.4f, 2.8f}) {
            WorldActor worker{};
            worker.id="worker-1";
            worker.model=model;
            worker.faceTraits=1;
            worker.clip="harvest";
            worker.time=first;
            std::vector<WorldActor> before{worker};
            const float rate=model=="youngMale" || model=="youngFemale" ? 1.5f : 1.f;
            worker.time+=rate*.05f;
            projectWorkerTransition(worker,before,.05f);
            check(!worker.load.pickup, "Ordinary crop turned into crate");
            worker.time=first+3.6f*rate*.05f;
            const auto prior=allocation_test::calls;
            projectWorkerTransition(worker,before,.05f);
            check(worker.load.pickup==(first<=2.4f), "Missed pickup rate or started too late");
            if (!worker.load.pickup) continue;
            const CratePoses::Sample normal{12,13,.4f};
            worker.time=first;
            auto sample=planting.select(worker,normal);
            check(sample.a==normal.a && sample.b==normal.b && sample.mix==normal.mix, "Pickup seek");
            worker.time+=.21f;
            sample=planting.select(worker,normal);
            check(sample.a!=normal.a && sample.mix>=0 && sample.mix<=1, "Late pickup blend");
            worker.time=3.6f;
            sample=planting.select(worker,normal);
            check(sample.b==planting.reach+24*28*4 && sample.mix>.999f, "Late grip drift");
            check(prior==allocation_test::calls, "Pickup allocation");
        }
        workingArms(slot.data+85*28*64, SeedBed::steps+1, 28);
        {
            auto adjusted = reach;
            const bool woman = model == "olderFemale";
            const auto prior = allocation_test::calls;
            const bool changed = stride::hemClearance(model, data, adjusted);
            check(allocation_test::calls == prior && changed, "Missing running arc or unexpected allocation");
            if (!woman) {
                unsigned changedArms[2]{};
                for(unsigned k=0;k<105;++k) for(unsigned j=0;j<28;++j){
                    const unsigned n=(k*28+j)*16;
                    if(!std::memcmp(adjusted.data()+n,reach.data()+n,64))continue;
                    const bool left = j>=9 && j<=12;
                    check(k<84 && (left || (model!="youngMale" && j>=14 && j<=17)),
                          "Run arc changed another joint");
                    if(j==9 || j==14) {
                        auto pivot=left ? profile.left.shoulder : profile.right.shoulder;
                        auto p=grip::point(adjusted.data()+n,pivot)-grip::point(reach.data()+n,pivot);
                        check(grip::dot(p,p)<1.e-10f,"Running shoulder moved");
                        ++changedArms[!left];
                    }
                }
                check(changedArms[0] && (model=="youngMale" ? !changedArms[1] : changedArms[1]),
                      "Unexpected passing arm");
                auto hand=(17*28+11)*16;
                auto delta=grip::point(adjusted.data()+hand,profile.left.wrist)-
                           grip::point(reach.data()+hand,profile.left.wrist);
                check(delta.x>.025f,"Hand missed passing arc");
            } else {
                for (unsigned l=0;l<5;++l) for (unsigned k=0;k<21;++k) for(unsigned j=0;j<28;++j) {
                    const unsigned n = ((l*21+k)*28+j)*16;
                    const bool air = l<2 && ((j>=19 && j<=22 && (k<3 || k>=13)) ||
                                             (j>=24 && k>=4 && k<=11));
                    const bool arm = l<4 && ((j>=9 && j<=12 && k%20>=4) ||
                                             (j>=14 && j<=17 && ((k>=2 && k<=11) || (k>=15 && k<20))));
                    check((std::memcmp(adjusted.data()+n,reach.data()+n,64)!=0)==(air || arm),
                          "Hem changed stance or missed airborne joint");
                }
                for(unsigned side : {0u,1u}) {
                    auto pivot = side ? grip::V{-.1368f,.9641f,.0152f} : grip::V{.1417f,.9671f,.0133f};
                    for(unsigned k=0;k<84;k++){
                        auto a=(k*28+(side ? 14 : 9))*16;
                        auto p=grip::point(adjusted.data()+a,pivot)-grip::point(reach.data()+a,pivot);
                        check(grip::dot(p,p)<1.e-10f,"Running shoulder moved");
                    }
                    const unsigned hand=((side ? 7u : 17u)*28+(side ? 16u : 11u))*16;
                    auto wrist=side ? grip::V{-.3529f,.6665f,.0193f} : grip::V{.3503f,.6504f,.023f};
                    auto x=grip::point(adjusted.data()+hand,wrist).x;
                    check((side ? -x : x)>.235f,"Wrist inside sash");
                    auto n=((side ? 8u : 0u)*28+(side ? 25u : 20u))*16;
                    auto ankle=side ? grip::V{-.139402f,.130005f,.039232f} : grip::V{.146691f,.133669f,.039232f};
                    auto y = grip::point(adjusted.data()+n,ankle).y;
                    check(y>.16f && y<.32f, "Heel inside skirt or on ground");
                }
                ActorPackage incompatible;
                incompatible.clips=data.clips;
                incompatible.clips[runIndex].bones[27]="other";
                adjusted=reach;
                check(!stride::hemClearance(model,incompatible,adjusted) && adjusted==reach,
                      "Changed incompatible Run rig");
            }
        }
        // A glance may reuse only validated, post-clearance Run endpoints.
        {
            auto frames=reach;
            auto cues=planting;
            const auto prior=slot;
            check(stride::hemClearance(model,data,frames),"Missing clearance before glance");
            slot.data=reinterpret_cast<const uint8_t*>(frames.data());
            const auto full=frames;
            frames[62*28*16]+=.01f;
            const auto bad=frames;
            cues.prepareFarewell(model,data,prepared,frames);
            check(!cues.farewellReady && frames==bad,"Reused distinct recovery endpoint");
            frames[62*28*16]=full[62*28*16];
            ActorPackage swapped;
            swapped.clips=data.clips;
            swapped.neckPivot=data.neckPivot;
            swapped.lookJoints=data.lookJoints;
            for (auto &clip:swapped.clips) std::swap(clip.bones.at(2),clip.bones.at(8));
            cues.prepareFarewell(model,swapped,prepared,frames);
            check(!cues.farewellReady && frames==full,"Accepted swapped shoulder and spine");
            const auto calls=allocation_test::calls;
            cues.prepareFarewell(model,data,prepared,frames);
            check(cues.farewellReady && calls==allocation_test::calls && prepared.matrices.bytes==bytesBefore,
                  "Farewell preparation budget");
            for (unsigned l=0;l<5;l++) for (unsigned k=0;k<21;k++) {
                const auto off=cues.offset(run,l,k);
                const auto *actual=off==cues.rest ? work.data()+352*28*16 :
                                   frames.data()+4*(off-run.baseFloat4);
                const auto *expected=full.data()+28*16*(l==4 ? 84 : 21*l+k);
                for (int j=0;j<28*16;j++)
                    check(std::abs(actual[j]-expected[j])<=.0000004f,"Run loop leaked a farewell pose");
            }
            WorldActor old;
            old.id="leaving";old.faceTraits=3;old.model=model;old.clip="idle";old.time=.3f;
            for (float yaw : {-.56f,.56f}) for (float tilt : {-.07f,.055f}) {
                old.glance=yaw;old.lift=tilt;
                auto move=old;move.clip="walk";move.time=.06f;move.glance=move.lift=0;
                projectWorkerTransition(move,{old},.04f);
                wild::actors::Sample shown;
                check(move.step.farewell && wild::actors::sample(data,move,shown,&cues) &&
                      shown.lowerA==cues.farewellRow(yaw>0,tilt<0) && shown.fraction>0 && shown.fraction<1,
                      "Dropped departing glance");
                auto halt=old;halt.glance=halt.lift=0;
                projectWorkerTransition(halt,{move},.04f);
                interpolateStep(move,halt,1);
                wild::actors::Sample edge;
                check(wild::actors::sample(data,halt,edge,&cues) && edge.lowerA==shown.lowerA &&
                      edge.lowerB==shown.lowerB && std::abs(edge.fraction-shown.fraction)<.00001f,
                      "Cancelled departure jumped");
                move.step.age=.08f;
                check(wild::actors::sample(data,move,edge,&cues) && edge.lowerA!=shown.lowerA,
                      "Farewell outlived first step");
                for (float age : {.01f,.04f,.08f,.16f}) {
                    move.step.age=age;
                    auto stop=old;stop.glance=stop.lift=0;
                    projectWorkerTransition(stop,{move},.04f);
                    check(stop.step.redirect.to==Step::none,"Departure bypassed ordinary brake");
                    for (auto *bank : {&cues,&planting}) {
                        if (bank==&cues && age<.074f) continue;
                        auto plain=stop;plain.step.farewell=0;
                        wild::actors::Sample expected;
                        check(wild::actors::sample(data,plain,expected,bank) &&
                              wild::actors::sample(data,stop,edge,bank) &&
                              expected.lowerA==edge.lowerA && expected.lowerB==edge.lowerB &&
                              expected.fraction==edge.fraction,"Cancelled inactive gesture changed brake");
                    }
                }
            }
            slot=prior;
        }
        // A shared terrain bias remains on the actor. Only the second
        // clearance is released on standing poses. Check the actual uniform.
        {
            WorldActor x{"worker-1",model,"idle",0,.025f,0,0,0};
            const auto body=std::find_if(data.meshes.begin(),data.meshes.end(),[](auto &m){return m.rigged;});
            check(body!=data.meshes.end(),"No body mesh");
            const auto at=[&](const char *name,float t,bool portrait=false){
                x.clip=name;x.time=t;
                wild::actors::Sample sample;
                wild::actors::Pose p{};
                wild::actors::Material material{};
                check(wild::actors::sample(data,x,sample,&planting) &&
                      wild::actors::uniforms(data,x,sample,*body,p,material,-1,-1,false,portrait),
                      "Missing support pose");
                return p.placement[1];
            };
            for(auto name:{"walk","run","idle","alert","carry","harvest"})
                check(at(name,.25f)==x.y,"Extra standing clearance");
            check(at("Dig",.2f)==x.y && at("Dig",.2f,true)==.05f,
                  "Repair or portrait height");
            planting.hoeReady=false;
            check(at("Dig",.2f)==.05f,"Lost unprepared Dig clearance");
            planting.hoeReady=true;
            x.load.furrow=true;
            check(at("Dig",.2f)==.05f,"Lost planting contact");
            x.load.furrow=false;
            check(at("water",0)==x.y && at("water",.3f)==.05f &&
                  at("fall",0)==x.y && at("fall",.35f)==.05f && at("getup",0)==.05f,
                  "Changed work or downed contact");
            check(at("idle",.4f,true)==.05f,"Portrait moved");
            x.motionId=13;
            check(at("idle",.4f)==.05f,"Live pose moved");
            x.motionId=0;x.scale=.5f;
            check(at("idle",.4f)==.05f,"Scaled fallback moved");
        }
        for (auto from : {Step::walk, Step::run}) {
            WorldActor x{"worker-1",model,"plant",0,.025f,0,0,0};
            x.load.field=true;
            x.step={from,.05f,0,0,0};
            std::vector<WorldItem> items{{"crop:maiz:1",0,.012f,.83f}};
            const auto &src=data.clips[planting.stepIndex[unsigned(from)-1]];
            const auto calls=allocation_test::calls;
            for (int k=0;k<=300;++k) {
                auto projected=x;
                projected.time=k*.001f;
                projected.step.age=projected.time/1.5f+.05f;
                if(!k)projected.step.age=0;
                planting.project(projected,items);
                wild::actors::Sample sample;
                check(projected.clip=="Dig" && wild::actors::sample(data,projected,sample,&planting) &&
                      sample.fraction>=0 && sample.fraction<=1, "Missing initial stroke");
                check(std::abs(sample.stanceLift-.025f*SeedBed::alignment(k*.001f))<.000001f,
                      "Sow placement out of phase");
                if(!k)check(sample.lowerA==planting.offset(src,0,1) && sample.shift==0 &&
                            std::abs(sample.fraction-.5f)<.00001f, "Sowing lost the last stride");
                if(k!=200)check(sample.skeletonOnly==(k<200), "Hoe appeared before the grasp");
                if(k>200) {
                    projected.step={};
                    wild::actors::Sample ref;
                    check(wild::actors::sample(data,projected,ref,&planting) && sample.shift==5 &&
                          sample.lowerA==ref.lowerA && sample.lowerB==ref.lowerB &&
                          sample.fraction==ref.fraction,"Sowing shifted the strike");
                }
            }
            check(calls==allocation_test::calls,"Allocation during sowing");
        }
        for(float d:{.83f,1.03f}) for(int deg=0;deg<360;deg+=5){
            const float yaw=deg*.0174532925f;
            WorldActor a{"worker-1",model,"plant",24,.025f,-17,yaw,.30f};
            a.load.field=true;
            WorldItem sprout{"crop:maiz:1",a.x+d*std::sin(yaw),.012f,a.z+d*std::cos(yaw)};
            check(!bed.place(a,{}) && !bed.place(a,{sprout,sprout}),"Guessed sowing target");
            check(bed.place(a,{sprout}),"Missing sowing target");
            const auto v=grip::point(hoe.data()+6*stride+30*16,{0,-.55975f,.15555f});
            float x=a.x+v.x*std::cos(a.yaw)+v.z*std::sin(a.yaw);
            float z=a.z-v.x*std::sin(a.yaw)+v.z*std::cos(a.yaw);
            check(std::hypot(x-sprout.x,z-sprout.z)<.00001f && std::abs(a.y+.025f+v.y)<.00001f,
                  "Blade missed sprout");
        }
        check(hoe.size()==70*stride && source.matrices.bytes==bytes,"Dig grew");
        check(!std::memcmp(hoe.data(),hoe.data()+69*stride,stride*4),"Hoe loop seam");
        const auto &fit=*std::find_if(std::begin(grip::fits),std::end(grip::fits),
                                      [&](const auto &v){return v.model==model;});
        const auto *rawDig=original[dig-data.clips.begin()].data;
        for (unsigned k=0;k<70;k++) {
            const auto *row=hoe.data()+stride*k;
            inward(row);
            // Reflect the full palm frame about the plane through the shaft.
            auto basis=fingers.restBasis.data();
            const float half=repair::sleeves[&fit-grip::fits].around*.5f;
            const auto across=grip::col(row+28*16)*std::cos(half)-grip::col(row+28*16+8)*std::sin(half);
            for(int axis:{0,4,8}) {
                auto v=watering::local(basis,grip::col(basis+16+axis));
                auto right=grip::axis(row+16*16,v);
                v.x=-v.x;
                auto left=grip::axis(row+11*16,v);
                auto error=left-(right-across*(2.f*grip::dot(across,right)));
                check(grip::dot(error,error)<.000001f,"Asymmetric hoe grip");
            }
            for (int foot : {20,25})
                check(!std::memcmp(row+foot*16,rawDig+foot*64,64),"Hoe slid foot");
            for (int i : {9,14}) {
                const auto &arm=i==9?fit.left:fit.right;
                const auto *m=row+16*i;
                auto shoulder=grip::point(m,arm.shoulder);
                auto seam=shoulder-grip::point(m-16,arm.shoulder);
                auto elbow=grip::point(m,arm.elbow);
                auto joint=elbow-grip::point(m+16,arm.elbow);
                check(grip::dot(seam,seam)<1.e-9f && grip::dot(joint,joint)<1.e-9f &&
                      elbow.y<shoulder.y,"Split or inverted hoe arm");
                if (i == 9 && model == "youngFemale") {
                    float trace = 0;
                    for (int c : {0, 4, 8})
                        trace += grip::dot(grip::col(m - 16 + c), grip::col(m + c));
                    check(trace > 1.f, "Shoulder cap twists through a right angle");
                }
                auto upper=arm.elbow-arm.shoulder;
                check(std::abs(grip::dot(elbow-shoulder,elbow-shoulder)-grip::dot(upper,upper))<1.e-6f,
                      "Stretched upper arm");
                auto fore=arm.wrist-arm.elbow;
                check(grip::dot(grip::axis(m+16,fore),grip::axis(m+32,fore))>.88f*grip::dot(fore,fore),
                      "Bent hoe wrist");
                auto delta=grip::point(m+16,arm.wrist)-grip::point(m+32,arm.wrist);
                check(grip::dot(delta,delta)<1.e-8f,"Hoe wrist split");
            }
            for (int i : {28,29,30,31}) {
                auto p=row+i*16;
                float det=grip::dot(grip::col(p),grip::cross(grip::col(p+4),grip::col(p+8)));
                check(std::abs(det-(i==28?1.15f:1.f))<1.e-4f,"Hoe part distorted");
            }
            // Keep the rear hand outside the apron at maximum pull. Measure
            // from the cutting edge so world placement cannot affect this test.
            if (k == 12) {
                const auto edge = grip::point(row+30*16, {0, -.55975f, .15555f});
                const auto wrist = grip::point(row+16*16, fit.right.wrist);
                const auto lateral = edge.x - wrist.x;
                const float clearance[] = {.55f, .48f, .52f, .46f};
                check(lateral > clearance[&fit-grip::fits], "Hoe rear hand drifted");
            }
            const auto butt=grip::point(row+28*16,{0,.55f,0});
            const auto shoulder=grip::point(row+14*16,fit.right.shoulder);
            check(butt.y<shoulder.y-.08f,"Hoe above armpit");
            const auto edge=grip::point(row+28*16,{0,-.6425f/1.15f,.151f});
            if (k==6 || k==20 || k==34 || k==47 || k==61)
                check(std::abs(edge.y+.025f)<.001f,"Missed ground");
            if (k==0 || k==14 || k==28 || k==42 || k==55)
                check(edge.y>.045f,"Hoe never lifted");
        }
    }
    source.vertices.slices = vertices;
    for(size_t i=0;i<data.clips.size();++i) {
        if(data.clips[i].name!="Water")continue;
        for(unsigned k=0;k<104;k++){
            const auto *a=withLeft[i].data+k*34*64;
            const auto *b=source.matrices.slices[i].data+k*34*64;
            check(!std::memcmp(a,b,14*64) && !std::memcmp(a+18*64,b+18*64,10*64),
                  "Water changed body outside the right arm");
            // Only a rigid turn around the spout and pickup and release are allowed.
            // Verify every column of every attachment independently of the solver.
            float src[96], dst[96];
            std::memcpy(src,a+28*64,sizeof src);
            std::memcpy(dst,b+28*64,sizeof dst);
            const auto outlet=grip::col(src+2*16+12);
            const float arc=model=="olderFemale"?.408f:model=="youngFemale"?.246f:
                            model=="olderMale"?.410f:.114f;
            const float phase=std::min(float(k),std::max(0.f,102.f-float(k))*16.f/12.f);
            const float u=std::min(1.f,phase/16.f), angle=arc*u*u*(3.f-2.f*u);
            const float cs=std::cos(angle), sn=std::sin(angle);
            const float side=model=="olderFemale"?.124f:model=="youngFemale"?.096f:
                             model=="olderMale"?.068f:.039f;
            const float t=std::clamp((phase-3.f)/13.f,0.f,1.f);
            const auto shift=grip::V{.34f*sn-side,model=="olderFemale"?-.128f:-.15f,.025f}
                             *(1.f-t*t*(3.f-2.f*t));
            if(k>=16 && k<=90)check(!std::memcmp(src+44,dst+44,12),"Water nozzle missed contact path");
            for(int j=0;j<96;j+=4){
                auto v=grip::col(src+j);
                const bool position=j%16==12;
                if(position)v=v-outlet;
                grip::V expected{cs*v.x+sn*v.z,v.y,cs*v.z-sn*v.x};
                if(position)expected=expected+outlet+shift;
                auto diff=expected-grip::col(dst+j);
                check(grip::dot(diff,diff)<1.e-11f && src[j+3]==dst[j+3],"Water part drift");
            }
            float joint[64];
            std::memcpy(joint,b+14*64,sizeof joint);
            const auto &fit=*std::find_if(std::begin(grip::fits),std::end(grip::fits),
                                          [&](const auto &v){return v.model==model;});
            const auto &r=fit.right;
            const auto seam=grip::point(joint+16,r.wrist)-grip::point(joint+32,r.wrist);
            check(grip::dot(seam,seam)<1.e-8f,"Water wrist split");
            const auto elbow=grip::point(joint,r.elbow)-grip::point(joint+16,r.elbow);
            check(grip::dot(elbow,elbow)<1.e-8f,"Water elbow split");
            check(grip::point(joint,r.elbow).y < grip::point(joint,r.shoulder).y,"Inverted water elbow");
            float trace=0;
            for(int col:{0,4,8})trace+=grip::dot(grip::col(joint+32+col),grip::col(joint+48+col));
            check(trace<1.6f && trace>-.3f,"Open or reversed water grip");
        }
    }
    loadTest(data, source, model);
    std::vector<float> retry;
    check(!grip::prepare(model, data, source, retry), "Grip applied twice");
    source.matrices.slices = original;
}
static void earTest(const ActorPackage &data, ActorUpload &source) {
    auto original = source.vertices.slices;
    auto bytes = source.vertices.bytes;
    std::vector<uint8_t> scratch;
    check(separateEarUV(data, source, scratch), "Ear seam missing");
    check(bytes == source.vertices.bytes, "Head stream grew");
    size_t changed = 0, shaded = 0;
    for (size_t i = 0; i < original.size(); ++i) {
        auto &slice = source.vertices.slices[i];
        if (i != 17) {
            check(slice.data == original[i].data, "Ear changed another mesh");
            continue;
        }
        const auto &im = source.images[data.materials[data.meshes[i].material].albedo];
        for (size_t k = 0; k < data.meshes[i].vertices; ++k) {
            auto *a = original[i].data + k * 60, *b = slice.data + k * 60;
            check(!std::memcmp(a, b, 24) && !std::memcmp(a + 32, b + 32, 24) && a[59] == b[59],
                  "Ear changed geometry, weights or alpha");
            if (std::memcmp(a + 56, b + 56, 3)) {
                ++shaded;
                float xyz[3];
                std::memcpy(xyz, b, sizeof xyz);
                check(xyz[0] > .19f && xyz[1] > 1.28f && xyz[1] < 1.43f && std::abs(xyz[2]) < .08f &&
                          b[56] >= 170 && b[56] == b[57] && b[57] == b[58],
                      "Ear crease shading outside local fold");
            }
            if (k == 1212 || k == 1213 || k == 838 || k == 835 || k == 836 || k == 842 || k == 845 ||
                k == 848 || k == 850 || k == 851 || k == 1226 || k == 1229)
                check(!std::memcmp(a + 24, b + 24, 8), "Lost original ear relief");
            if (!std::memcmp(a + 24, b + 24, 8))
                continue;
            ++changed;
            float v[8];
            std::memcpy(v, b, sizeof v);
            check(std::abs(v[0]) > .17f && v[1] > 1.28f && v[1] < 1.43f && std::abs(v[2]) < .08f,
                  "Outside ear seam");
            check(v[6] >= 0 && v[6] < 1 && v[7] >= 0 && v[7] < 1, "Ear atlas bounds");
            if (std::abs(v[0]) > .221f)
                check(im.rgb(Uint32(v[6] * 2048), Uint32(v[7] * 2048))[0] > 75,
                      "Hair on helix");
        }
    }
    check(changed == 62 && shaded == 28 && !separateEarUV(data, source, scratch),
          "Ear seam count or duplicate repair");
    source.vertices.slices = original;
}
static void gatherTest(const ActorPackage &data, const ActorUpload &source, const std::string &name) {
    using namespace grip;
    constexpr size_t stride = 28 * 16;
    for (size_t i = 0; i < data.clips.size(); ++i) {
        auto c = data.clips[i];
        if (c.name != "Harvest") continue;
        const auto &slice = source.matrices.slices[i];
        check(slice.length == 109 * stride * sizeof(float), "Harvest size");
        std::vector<float> raw(109 * stride);
        std::memcpy(raw.data(), slice.data, slice.length);
        auto rows = raw;
        auto rig = c;
        rig.bones[10] = "unknown";
        field::gatherHands(rows.data(), rig, name);
        check(rows == raw, "Partial reach on incompatible rig");
        field::gatherHands(rows.data(), c, name);
        check(rows != raw, "Missing harvest reach");
        for (const auto &fit : fits) if (fit.model == name) {
            for (unsigned k = 0; k <= 108; ++k) {
                for (int j = 0; j < 28; ++j) {
                    auto offset = k * stride + j * 16;
                    if (!k || k == 108 || j < 9 || j == 13 || j > 17)
                        check(!std::memcmp(raw.data()+offset, rows.data()+offset, 64), "Harvest boundary");
                }
                for (int j : {9, 14}) {
                    const auto &arm = j == 9 ? fit.left : fit.right;
                    auto from = raw.data() + k * stride + 16 * j;
                    auto to = rows.data() + k * stride + 16 * j;
                    auto delta = point(from, arm.shoulder) - point(to, arm.shoulder);
                    check(dot(delta, delta) < 1e-10f, "Harvest shoulder drift");
                    auto bend = [&](const float *m) {
                        auto e = point(m, arm.elbow);
                        return dot(point(m, arm.shoulder) - e, point(m + 16, arm.wrist) - e);
                    };
                    check(std::abs(bend(from) - bend(to)) < 1e-6f, "Harvest elbow bend");
                }
            }
        }
        return;
    }
    check(false, "Missing Harvest");
}
static void strideTest(const ActorPackage &data, const ActorUpload &original, const std::string &name) {
    ActorUpload trial;
    trial.matrices = original.matrices;
    std::vector<float> scratch;
    check(stride::prepare(name, data, trial, scratch), "Missing skip arm correction");
    check(trial.matrices.bytes == original.matrices.bytes, "Stride palette grew");
    constexpr size_t rowFloats = 28 * 16;
    bool found = false;
    for (size_t i = 0; i < data.clips.size(); ++i) {
        const auto &before = original.matrices.slices[i], &after = trial.matrices.slices[i];
        if (data.clips[i].name != "Walk_Skip") {
            check(before.data == after.data, "Stride touched another action");
            continue;
        }
        found = true;
        check(before.length == after.length && scratch.size() == 88*5*rowFloats, "Stride layout changed");
        for (size_t k = 0; k < 88*5; ++k) {
            const auto *old = before.data + k*rowFloats*sizeof(float);
            const auto *row = scratch.data() + k*rowFloats;
            for (int j = 0; j < 28; ++j) {
                if (k < 88*4 && ((j >= 9 && j <= 12) || (j >= 14 && j <= 17))) continue;
                check(!std::memcmp(row+16*j, old+64*j, 64), "Stride changed support or recovery layer");
            }
            if (k < 88*4) {
                for (int hand : {11, 16}) {
                    float authored[32]; std::memcpy(authored, old+64*hand, sizeof authored);
                    checkFinger(authored, row+16*hand);
                }
                for (const auto &fit : grip::fits) if (fit.model == name) {
                    for (int hand : {11,16}) {
                        const auto &a = hand==11 ? fit.left : fit.right;
                        auto gap = point(row+16*hand,a.wrist)-point(row+16*(hand-1),a.wrist);
                        check(dot(gap,gap)<1.e-10f, "Walking wrist detached");
                    }
                }
            }
            if (k >= 88) continue;
            for (const auto &fit : grip::fits) if (fit.model == name) {
                for (int arm : {9,14}) {
                    const auto &a = arm==9 ? fit.left : fit.right;
                    float m[16]; std::memcpy(m, old+64*arm, 64);
                    auto shoulder = point(m,a.shoulder), delta = point(row+16*arm,a.shoulder)-shoulder;
                    check(dot(delta,delta)<1.e-10f, "Stride moved shoulder");
                    check(point(row+16*(arm+1),a.wrist).y<shoulder.y-.085f, "High wrist");
                }
            }
        }
        for (size_t j=0; j<rowFloats; ++j)
            check(std::abs(scratch[j]-scratch[87*rowFloats+j])<.0001f, "Stride repeat jump");
    }
    check(found, "Missing Walk_Skip");
}
static void groundCrate(const ActorPackage &asset, const ActorUpload &upload, const std::string &model) {
    WorldActor box{};
    box.model = model;
    box.clip = "ground-crate";
    box.x = -3; box.y = 1.5f; box.z = 9;
    wild::actors::Sample sample{};
    check(wild::actors::sample(asset, box, sample) && !sample.person && sample.fraction == 0,
          "Loose crate has a moving pose");
    const auto index = size_t(sample.clip - asset.clips.data());
    const auto &palette = upload.matrices.slices.at(index);
    unsigned parts = 0;
    float low[3]{}, high[3]{};
    for (size_t i = 0; i < asset.meshes.size(); ++i) {
        const auto &mesh = asset.meshes[i];
        wild::actors::Pose pose{};
        wild::actors::Material material{};
        if (!wild::actors::uniforms(asset, box, sample, mesh, pose, material)) continue;
        check(!mesh.rigged && pose.offsets[2] == 1 && pose.offsets[0] == sample.clip->baseFloat4 &&
              mesh.attachment.rfind("Prop_FruitCrate", 0) == 0, "Worker visible in loose crate");
        float matrix[16];
        const size_t offset = size_t(pose.offsets[3]) * sizeof matrix;
        check(offset + sizeof matrix <= palette.length, "Crate palette outside clip");
        std::memcpy(matrix, palette.data + offset, sizeof matrix);
        for (size_t j = 0; j < mesh.vertices; ++j) {
            float v[3];
            std::memcpy(v, upload.vertices.slices.at(i).data + j * 60, sizeof v);
            for (int k = 0; k < 3; ++k) {
                float value = matrix[k+12] + pose.placement[k];
                for (int axis = 0; axis < 3; ++axis) value += matrix[4*axis+k]*v[axis];
                if ((!parts && !j) || low[k] > value) low[k] = value;
                if ((!parts && !j) || high[k] < value) high[k] = value;
            }
        }
        ++parts;
    }
    check(parts == 9 && std::abs(low[1]-box.y) < .0001f &&
          std::abs((low[0]+high[0])*.5f-box.x) < .0001f &&
          std::abs((low[2]+high[2])*.5f-box.z) < .0001f, "Loose crate misses confirmed position");
}

static void idleLoop(const fs::path &path) {
    ActorPackage data;
    ActorUpload source;
    std::string err;
    check(readActorPackage(path, data, source, err), "Idle worker load");
    {
        using namespace wild::render;
        const auto model = path.stem().string();
        WorldActor actor{"worker-1",model,"walk",1,2,3,.44f,.38f,1,0,{}};
        const unsigned id = wild::actors::actorIndex(model);
        PreparedActor prepared;
        const ActorSurface surface{-1,-1,false,false,812,nullptr,nullptr};
        check(prepared.prepare(id,data,actor,nullptr,surface) && !prepared.live &&
              !prepared.surface.offset && prepared.sample.actor == &actor, "Static sample");
        std::vector<ActorDraw> all;
        actorMeshes(prepared,MaterialPass::all,[&](const auto &draw){ all.push_back(draw); });
        check(!all.empty(),"Worker commands");
        size_t count = 0;
        for (auto layer : materialOrder) {
            const bool blend = layer == MaterialPass::blended;
            if (!prepared.passes.includes(layer)) continue;
            size_t next = 0;
            actorMeshes(prepared,layer,[&](const auto &draw){
                while (next < all.size() && all[next].blended != blend) ++next;
                check(next < all.size(),"Extra material command");
                const auto &expected = all[next++];
                check(draw.model == id && draw.mesh == expected.mesh && draw.blended == blend &&
                      !std::memcmp(&draw.pose,&expected.pose,sizeof(draw.pose)) &&
                      !std::memcmp(&draw.material,&expected.material,sizeof(draw.material)),
                      "Split material passes differ from one prepared sample");
                ++count;
            });
        }
        check(count == all.size(),"Missing material command");
        actor.clip = "missing-worker-clip";
        check(!prepared.prepare(id,data,actor,nullptr,surface),"Invalid clip accepted");
    }
    groundCrate(data, source, path.stem().string());
    if (path.stem() == "youngMale") earTest(data, source);
    std::vector<float> rest, closed;
    if (path.stem() == "olderMale" || path.stem() == "olderFemale")
        check(wild::acting::olderRest(data, source, rest, false, path.stem() == "olderFemale"),
              "Older worker relaxed arms");
    gatherTest(data, source, path.stem().string());
    strideTest(data, source, path.stem().string());
    {
        ActorUpload trial;
        trial.matrices = source.matrices;
        std::vector<float> hands;
        grip::freeHands(path.stem().string(), data, trial, hands);
        check(hands.size() == (123 + 108 + 97 + 115) * 28 * 16 &&
              trial.matrices.bytes == source.matrices.bytes, "Unexpected free-hand layout");
        for (size_t i = 0; i < data.clips.size(); ++i) {
            const auto &clip = data.clips[i];
            const auto *old = source.matrices.slices[i].data;
            const auto *now = trial.matrices.slices[i].data;
            if (clip.name == "Plant") {
                for (unsigned k = 0; k < clip.frames; ++k) {
                    const auto model = path.stem().string();
                    const bool older = model == "olderFemale", young = model == "youngFemale";
                    const bool leftFree = (older && k && k < 114) || (young && k > 20 && k < 62);
                    const bool rightFree = (older && ((k && k < 17) || (k > 97 && k < 114))) ||
                                           (young && k > 5 && k < 18) ||
                                           (model == "olderMale" && k > 84 && k < 107);
                    for (int j = 0; j < 28; ++j) {
                        if (j == 9 || j == 10 || j == 14 || j == 15) continue;
                        const bool left = j == 11 || j == 12;
                        const bool right = j == 16 || j == 17;
                        auto offset = (k * 28 + j) * 64;
                        if (!(left && leftFree) && !(right && rightFree)) {
                            check(!std::memcmp(now + offset, old + offset, 64), "Plant changed another joint");
                            continue;
                        }
                        const auto &fit = *std::find_if(std::begin(grip::fits), std::end(grip::fits),
                                                       [&](const auto &f) { return f.model == model; });
                        const auto &arm = left ? fit.left : fit.right;
                        float upper[16], before[16], after[16];
                        std::memcpy(upper, old + (k * 28 + (left ? 9 : 14)) * 64, 64);
                        std::memcpy(before, old + offset, 64);
                        std::memcpy(after, now + offset, 64);
                        const auto shoulder = grip::point(upper, arm.shoulder);
                        for (auto v : {arm.wrist, arm.wrist + grip::V{0, -.08f, .03f}}) {
                            auto a = grip::point(before, v) - shoulder;
                            auto b = grip::point(after, v) - shoulder;
                            check(std::abs(grip::dot(a,a) - grip::dot(b,b)) < 2.e-6f,
                                  "Skirt clearance stretched the arm");
                            if ((older && (k == 10 || (left && k == 45))) ||
                                (model == "olderMale" && k == 96) ||
                                (young && (k == 11 || k == 35)))
                                check((left ? 1.f : -1.f) * (b.x - a.x) > (young ? .004f : .015f),
                                      "Plant hand brushed clothing");
                        }
                    }
                }
                continue;
            }
            if (clip.name != "Alert" && clip.name != "Fall" && clip.name != "Worker_GetUp") {
                check(now == old, "Free hand changed another action");
                continue;
            }
            const auto model = path.stem().string();
            const auto fit = std::find_if(std::begin(grip::fits), std::end(grip::fits),
                                          [&](const auto &v) { return v.model == model; });
            check(fit != std::end(grip::fits), "Worker arm profile");
            for (unsigned k = 0; k < clip.frames; ++k) {
                const bool rise = clip.name == "Worker_GetUp" && k < 96;
                const bool freeLeft = rise && k > (model == "youngMale" ? 28u : 21u);
                if (freeLeft) {
                    float a[64], b[64];
                    std::memcpy(a, old + (28*k+9)*64, sizeof a);
                    std::memcpy(b, now + (28*k+9)*64, sizeof b);
                    const auto &arm = fit->left;
                    const auto s = grip::point(b, arm.shoulder);
                    const auto delta = s - grip::point(a, arm.shoulder);
                    const auto before = grip::point(a+32, arm.wrist) - grip::point(a, arm.shoulder);
                    const auto after = grip::point(b+32, arm.wrist) - s;
                    check(grip::dot(delta,delta) < 1e-10f &&
                          std::abs(grip::dot(before,before)-grip::dot(after,after)) < 1e-6f,
                          "Rise moved shoulder or stretched arm");
                    if (k == 45 || k == 59 || k == 62)
                        check(after.x > .23f, "Free hand inside knee");
                }
                for (int j = 0; j < 28; ++j) {
                    const auto *p = now + (k * 28 + j) * 64;
                    const auto *q = old + (k * 28 + j) * 64;
                    if ((freeLeft && j >= 9 && j <= 12) || (rise && k > 65 && (j == 16 || j == 17))) {
                        if (j == 12 || j == 17)
                            check(!std::memcmp(p + 48, p - 16, 12), "Rise separated fingertip");
                        if (j == 16) {
                            float a[16], b[16];
                            std::memcpy(a,p,64);
                            std::memcpy(b,q,64);
                            const auto d = grip::point(a,fit->right.wrist) - grip::point(b,fit->right.wrist);
                            check(grip::dot(d,d) < 1e-10f, "Rise displaced supporting wrist");
                        }
                        continue;
                    }
                    if (j == 12 || j == 17) {
                        check(!std::memcmp(p, q, 48) && !std::memcmp(p + 48, p - 16, 12) &&
                              !std::memcmp(p + 60, q + 60, 4), "Detached free finger or changed rotation");
                    } else {
                        check(!std::memcmp(p, q, 64), "Free hand moved a parent");
                    }
                }
            }
        }
        trial.matrices = source.matrices;
        hands.clear();
        grip::freeHands("guardian", data, trial, hands);
        check(hands.empty(), "Free hand touched guardian");
    }
    const auto original = source.matrices.slices;
    const auto bytes = source.matrices.bytes;
    check(wild::acting::closeWorkerIdle(data, source, closed), "Missing idle loop correction");
    check(bytes == source.matrices.bytes, "Idle palette grew");
    {
        WorldActor fall;
        fall.model=path.stem().string();
        for (auto action : {"plant", "water", "harvest"}) {
            WorldActor worker;
            worker.model=fall.model;
            worker.clip=action;
            worker.load.field=true;
            const auto *clip=wild::actors::actorClip(data,worker.model,worker.clip);
            check(clip && clip->frames>1,"Missing worker field action");
            const auto stride=4*(clip->bones.size()+clip->attachments.size());
            wild::actors::Sample pose{};
            worker.time=clip->duration;
            check(wild::actors::sample(data,worker,pose) &&
                  pose.lowerB==clip->baseFloat4+(clip->frames-1)*stride && pose.fraction==1.f,
                  "Field task wrapped to its first pose");
            worker.time=0;
            check(wild::actors::sample(data,worker,pose) &&
                  pose.lowerA==clip->baseFloat4 && pose.fraction==0,"Field task lost its start");
        }
        fall.clip="fall";
        auto *clip=wild::actors::actorClip(data,fall.model,fall.clip);
        check(clip && clip->frames>1 && clip->bones.size()==28,"Missing worker Fall");
        const auto last=clip->baseFloat4+(clip->frames-1)*112;
        for(double t : {clip->duration-1.e-8,double(clip->duration),clip->duration+.02}) {
            fall.time=float(t);
            wild::actors::Sample pose{};
            check(wild::actors::sample(data,fall,pose) && pose.lowerB==last && pose.fraction==1.f,
                  "Fall wrapped to standing at the last frame");
        }
        fall.time=0;
        wild::actors::Sample pose{};
        check(wild::actors::sample(data,fall,pose) && pose.lowerA==clip->baseFloat4 && pose.fraction==0,
              "Fall lost the entry frame");
    }
    gripTest(data, source, path.stem().string());
    constexpr size_t stride = 28 * 16;
    for (size_t i = 0; i < data.clips.size(); ++i) {
        const auto &slice = source.matrices.slices[i];
        if (data.clips[i].name != "Idle") {
            check(slice.data == original[i].data, "Idle affected another clip");
            continue;
        }
        check(!std::memcmp(slice.data, original[i].data, 79 * stride * sizeof(float)),
              "Idle changed the recovery target");
        // The global clock can wrap while GetUp hands control to Idle.
        // Do not race through the middle of Idle on the way to key zero.
        WorldActor landing;
        landing.model=path.stem().string();
        landing.clip="idle";
        const auto base=data.clips[i].baseFloat4;
        for(float t : {3.799f,.001f}) {
            landing.time=t;
            landing.recoveryExit=.5f;
            wild::actors::Sample pose{};
            const auto prior=allocation_test::calls;
            const bool ok=wild::actors::sample(data,landing,pose);
            check(ok && allocation_test::calls==prior && pose.lowerA==base &&
                  (pose.lowerB==base || pose.lowerB==base+114*112) &&
                  pose.fraction>.5f && pose.fraction<.6f && pose.layer==0,
                  "Idle recovery crossed the whole loop");
        }
        landing.time=2.3f;
        landing.recoveryExit=1.f;
        wild::actors::Sample joined{};
        check(wild::actors::sample(data,landing,joined) && joined.lowerA==base && joined.fraction==0,
              "Idle recovery missed GetUp endpoint");
        landing.recoveryExit=0;
        check(wild::actors::sample(data,landing,joined) &&
              (joined.lowerA==base+68*112 || joined.lowerA==base+69*112),
              "Idle recovery did not return to live phase");
        for (size_t j = 79; j <= 114; ++j) {
            const size_t off = j * stride * sizeof(float);
            check(!std::memcmp(slice.data + off, original[i].data + off, 32 * sizeof(float)) &&
                  !std::memcmp(slice.data + off + 288 * sizeof(float),
                               original[i].data + off + 288 * sizeof(float), 160 * sizeof(float)),
                  "Idle moved hips or feet");
        }
        for (size_t j = 79; j < 114; ++j)
            for (size_t bone = 2; bone < 18; ++bone) {
                auto *m = closed.data() + j*stride + 16*bone;
                for (int u = 0; u < 3; ++u)
                    for (int v = u; v < 3; ++v) {
                        float dot = 0;
                        for (int k = 0; k < 3; ++k) dot += m[4*u+k]*m[4*v+k];
                        check(std::abs(dot - (u==v ? 1.f : 0.f)) < .00004f, "Idle shear");
                    }
            }
        for (size_t k = 32; k < 288; ++k) {
            const float v0 = closed[stride+k] - closed[k];
            const float v1 = closed[114*stride+k] - closed[113*stride+k];
            check(closed[k] == closed[114*stride+k] && std::abs(v1-v0) < .0005f,
                  "Idle wrap lost position or velocity");
        }
    }
}

static void olderFarmer(const fs::path &path) {
    ActorPackage data;
    ActorUpload source;
    std::string error;
    if (!readActorPackage(path, data, source, error)) throw std::runtime_error(error);
    const auto original = source.matrices.slices;
    std::vector<float> rest, water, lids;
    const bool woman = path.stem() == "olderFemale";
    check(olderRest(data, source, rest, false, woman) && olderRest(data, source, water, true, woman) &&
          (woman || olderLids(data, source, lids)), "older farmer pose or lid mapping unavailable");
    int changed = 0;
    for (size_t i = 0; i < data.clips.size(); ++i) {
        const auto &clip = data.clips[i];
        const auto &slice = source.matrices.slices[i];
        const auto &before = original[i];
        const bool watering = clip.name == "Water";
        const bool walking = clip.name == "Walk_Skip" || clip.name == "Run";
        const bool rising = clip.name == "Worker_GetUp";
        const bool harvest = clip.name == "Harvest";
        const bool plant = woman && clip.name == "Plant";
        const size_t reach = woman && harvest ? 12 : 18;
        if (!plant && !harvest && !watering && !walking && !rising && clip.name != "Idle") {
            check(slice.data == before.data, "unrelated pose modified");
            continue;
        }
        check(slice.length == before.length && std::memcmp(slice.data, before.data, slice.length),
              "missing arm correction");
        ++changed;
        const size_t stride = clip.bones.size() + clip.attachments.size();
        if (woman && (watering || clip.name == "Idle")) {
            for (size_t j = 0; j < clip.frames; ++j) {
                std::array<float, 28*16> pose;
                std::memcpy(pose.data(),slice.data+j*stride*64,sizeof(pose));
                for (size_t arm : {9u,14u}) {
                    if (watering && arm==14) continue;
                    const auto &fit = arm==9 ? womanLeft : womanRight;
                    const auto elbow = restPivot(pose.data()+arm*16,fit.elbow);
                    const auto wrist = restPivot(pose.data()+(arm+1)*16,fit.wrist);
                    check(std::abs(elbow[0])<.252f && std::abs(wrist[0])>.27f &&
                          std::abs(wrist[0])<.32f && wrist[1]<.665f, "Sleeve or hand clearance");
                }
            }
        }
        if (harvest || plant) {
            check(stride==28 && clip.frames==(plant ? 115u : 109u), "unexpected reach layout");
            for (size_t frame : {0u,clip.frames-1u}) {
                std::array<float,28*16> pose;
                std::memcpy(pose.data(),slice.data+frame*stride*64,sizeof(pose));
                for (size_t arm : {9u,14u})
                    check(std::abs(pose[16*arm+1]-rest[16*arm+1])<.06f,
                          "harvest elbows no longer meet rest");
            }
        }
        // A valid set of changed bones can still end in the old elbows-out pose.
        // Match every exit to Idle in hip-relative space, preserving get-up travel.
        if (walking || rising) {
            check(stride == 28 && rest.size() >= stride * 16, "unexpected recovery layout");
            const size_t rows = clip.frames * clip.layers;
            for (size_t row = rows - (rising ? 1 : clip.frames); row < rows; ++row) {
                std::array<float, 28 * 16> pose;
                std::memcpy(pose.data(), slice.data + row * stride * 64, sizeof(pose));
                for (size_t j : {9, 10, 11, 12, 14, 15, 16, 17})
                    for (size_t k = 0; k < 15; ++k) {
                        const float shift = k >= 12 ? pose[k] - rest[k] : 0.f;
                        check(std::abs(pose[16*j+k] - rest[16*j+k] - shift) < .00001f,
                              "recovery arms no longer meet Idle");
                    }
            }
        }
        for (size_t row = 0; row < clip.frames * clip.layers; ++row) {
            for (size_t j = 0; j < stride; ++j) {
                const bool affected = (j >= 9 && j <= 12) || (!watering && j >= 14 && j <= 17);
                if (affected && ((!harvest && !plant) || row < reach || row >= clip.frames-reach) &&
                    (!walking || row >= clip.frames) && (!rising || row >= 90)) continue;
                const auto k = (row * stride + j) * 64;
                check(!std::memcmp(slice.data + k, before.data + k, 64),
                      "arm correction changed grip, prop, normal locomotion or unrelated joint");
            }
        }
    }
    check(changed == (woman ? 7 : 6), "incomplete older farmer motion set");
}
static void lashes(const fs::path &path) {
    ActorPackage data; ActorUpload source; std::string error;
    if (!readActorPackage(path,data,source,error)) throw std::runtime_error(error);
    const auto original = source.vertices.slices;
    const auto vertexBytes = source.vertices.bytes;
    std::vector<uint8_t> boots;
    check(prepareBoots(data,source,boots)>0 && source.vertices.bytes==vertexBytes,"Missing boot weights");
    unsigned fixed[2]{}, trim[2]{};
    for(size_t i=0;i<original.size();++i) {
        const auto *before=original[i].data,*after=source.vertices.slices[i].data;
        if(before==after)continue;
        check(after==boots.data() && original[i].length==boots.size(),"Boot stream changed");
        const auto &m=data.meshes[i].bind;
        for(size_t k=0;k<boots.size();k+=60){
            check(!std::memcmp(before+k,after+k,40) && !std::memcmp(before+k+56,after+k+56,4),
                  "Boot changed geometry, UV or joints");
            float p[3],weights[4];uint16_t ids[4];
            std::memcpy(p,after+k,12);std::memcpy(ids,after+k+32,8);std::memcpy(weights,after+k+40,16);
            const float x=m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12];
            const float y=m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13];
            const bool changed=std::memcmp(before+k+40,after+k+40,16)!=0;
            check(!changed || y<.27f,"Boot change outside calf");
            if(y>=.16f) {
                if(!changed)continue;
                float prior[4],total=0,other=0,old=0;
                std::memcpy(prior,before+k+40,16);
                for(int j=0;j<4;++j) {
                    check(weights[j]>=0 && (!weights[j] || (ids[j]>=18 && ids[j]<28)), "Invalid calf joint");
                    total+=weights[j];
                    if((ids[j]>=23)!=(x<0)) {
                        old+=prior[j];
                        other+=weights[j];
                    }
                }
                check(std::abs(total-1)<.0001f && other<=old+.00001f, "Increased calf cross influence");
                if(y>.23f) {
                    const float z=m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14];
                    const float dx=std::abs(x)-.08f, dz=z-.047f;
                    check(dx*dx+dz*dz<.092f*.092f,"Changed skirt outside boot");
                    if(old-other>.005f)++trim[x<0];
                }
                continue;
            }
            float total=0;
            for(int j=0;j<4;j++){
                check(weights[j]>=0 && (!weights[j] || ((ids[j]>=23)==(x<0) && ids[j]>=18)),
                      "Opposite leg still pulling boot");
                total+=weights[j];
            }
            check(std::abs(total-1)<.0001f,"Invalid boot weight sum");
            fixed[x<0]+=changed;
        }
    }
    check(fixed[0]>80 && fixed[1]>80,"One-sided boot fix");
    check(trim[0] && trim[1],"Missing calf correction");
    check(prepareNape(data,source,boots)==125,"Unexpected nape region");
    for (size_t vertex : {2225u,2226u}) {
        const auto *v=boots.data()+60*vertex;
        uint16_t ids[4]; float weights[4], total=0;
        std::memcpy(ids,v+32,sizeof ids);
        std::memcpy(weights,v+40,sizeof weights);
        for (int k=0;k<4;++k) {
            check(weights[k]>=0 && (!weights[k] || (ids[k]>=3 && ids[k]<=5)), "Arm pulls nape");
            total+=weights[k];
        }
        check(std::abs(total-1)<.00001f,"Unnormalised nape");
    }
    LashChart chart;
    check(chart.build(data,source),"lash remap unavailable");
    for (int side:{0,256}) {
        int col=114+side;
        check(chart.pixels[4*col+3]>185 && chart.pixels[4*col+1]>120,"crease too high");
        int dark=0;
        for(int y=50;y<90;y++) dark+=chart.pixels[4*(y*512+col)+3]>128;
        check(dark>12 && dark<30,"missing or oversized upper liner");
        check(chart.pixels[4*(156*512+col)+3]==0,"iris transferred");
    }
}
static void swimming(const fs::path &root) {
    for(int id=0;id<9;++id){
        const auto &rig=swim::rigs[id];
        const std::string name(rig.model);
        ActorPackage data;
        ActorUpload source;
        std::string error;
        if(!readActorPackage(root/(name+".wga"),data,source,error))throw std::runtime_error(error);
        actors::Preparation prepared;
        prepared.prepare(name,data,source);
        const auto bones=data.clips.front().bones.size();
        check(name==actors::actorNames[id] && rig.count==bones && bones<=96,"swimming rig mismatch");
        if(id>=4) {
            WorldActor animal{"animal-12",name,"walk",1,2,3,0,.2f,1,0,{}};
            animal.sampleId=12;
            std::vector<motion::JointMatrix> joints(bones);
            for(auto &joint:joints)for(int k=0;k<4;++k)joint.v[k*5]=1;
            motion::SampleRows rows;
            motion::PaletteBatch batch(1,bones,0);
            check(batch.appendPalette(12,{1,2,3},joints.data(),bones) && rows.add(0,batch),"swimmer fixture");
            for(float depth:{.13f,1.9f}) {
                animal.water.level=2.06f;
                animal.water.depth=depth;
                auto drawn=animal;
                check(rows.apply(0,drawn),"swimmer sample");
                render::swimActor(0,id,animal,drawn,data,prepared.poses,&rows);
                uint32_t offset=0;
                check(depth<.2f ? (drawn.water.sink<0 && motion::resolveRenderPalette(drawn,&batch,bones,offset)) :
                                  (drawn.water.inlinePose && render::validInlinePose(drawn,bones)),
                      "Broken origin while leaving the river");
            }
        }
        std::cerr<<"Swim "<<name;
        for(auto clip:{"walk","run","carry"}) {
            const bool box=std::string_view(clip)=="carry";
            if(id>=4 && box)continue;
            WorldActor a{"swimmer",name,clip,2,3,4,.63f,.2f,1,0,{}};
            a.water.level=3.62f;
            a.water.wet=1;
            const auto renderAt=[&](float t,float depth){
                a.water.phase=t;
                a.time=.2f+t;
                a.water.depth=depth;
                auto row=a;
                render::swimActor(0,id,a,row,data,prepared.poses,nullptr);
                return row;
            };
            check(renderAt(.2f,0).bones.empty(),"Dry palette changed");
            const auto first=renderAt(0,2);
            check(first.water.inlinePose && render::validInlinePose(first,bones),"Invalid swim pose");
            check(renderAt(0,2).bones==first.bones,"Swim drift while paused");
            actors::Sample sample;
            check(actors::sample(data,first,sample,&prepared.poses),"Bad swim sample");
            int pieces=0;
            for(const auto &mesh:data.meshes){
                actors::Pose p{}; actors::Material m{};
                if(!actors::uniforms(data,first,sample,mesh,p,m))continue;
                if(!mesh.rigged)++pieces;
                else check(m.pbr[3]==(id<4?1.25f:.25f),"Missing wet material");
            }
            check(pieces==(box?9:0),"Crate detached in water");
            float peak=0,partial=0,low=10;
            for(float ratio:{.70f,1.f}){
                const float d=ratio*rig.depth;
                auto previous=renderAt(0,d);
                for(int f=1;f<=78;++f){
                    auto frame=renderAt(f/60.f,d);
                    check(render::validInlinePose(frame,bones),"Shore blend");
                    for(size_t j=0;j<bones;++j){
                        const auto &joint=rig.joints[j];
                        const auto current=swim::point(frame.bones.data()+j*16,joint.pivot);
                        const auto delta=current-swim::point(previous.bones.data()+j*16,joint.pivot);
                        const auto distance=std::sqrt(delta.x*delta.x+delta.y*delta.y+delta.z*delta.z);
                        auto &bound=ratio==1?peak:partial;
                        bound=std::max(bound,distance);
                        if(joint.channel==5 && ratio==1)low=std::min(low,current.y+frame.y-a.water.level);
                    }
                    previous=std::move(frame);
                }
            }
            std::cerr<<" "<<clip<<" head="<<low<<" step="<<peak<<" shore="<<partial;
            check(low>0 && peak<.30f && partial<.25f,"Submerged head or discontinuous stroke");
        }
        std::cerr<<"\n";
    }
}
int main(int argc,char **argv) {
    try {
        {
            WorldActor a;
            a.model="hyena";a.scale=1;a.x=3;a.z=4;a.y=8;
            std::vector<render::ThreatMarker> markers;
            render::EffectMesh effects;
            const auto &vertices = effects.vertices();
            DefenseTerrain floorMesh;
            auto draw = [&] {
                return effects.prepare(floorMesh, markers, nullptr, nullptr, WorldCamera{});
            };
            render::missingActor(markers, actors::guardianId, a);
            render::missingActor(markers, actors::actorIndex("olderMale"), a);
            render::missingActor(markers, actors::actorIndex(a.model), a);
            a.x = 6;
            render::missingActor(markers, actors::actorIndex(a.model), a);
            draw();
            check(vertices.size()==24 && vertices[0].x==3 && vertices[12].x==6, "pending herd markers");
            check(!draw(), "stable threat markers");
            markers.clear();
            check(draw() && vertices.empty(), "resident models clear the final markers");
            effects.publish({{"growth",0,0,0,1,1,1}});
            draw();
            check(vertices.empty(), "expired growth has no geometry");
            a.x = 3;
            wild::render::WorldInstance disk{};
            int reads=0;
            struct Floor {
                int &reads;
                float height(float x, float z, float) const { ++reads; return x + z; }
            } floor{reads};
            std::vector<WorldEffect> items{{"aim",0,0,0,1,.1f,1},{"cast-growth",3,1,4,1,.4f,2.2f}};
            WorldCamera camera{};
            ActorPackage bank;
            auto &clip = bank.clips.emplace_back();
            clip.name = "cast";
            clip.rate = 30;
            clip.frames = 2;
            clip.emit.resize(2);
            WorldActor caster;
            caster.model = "guardian";
            caster.clip = clip.name;
            auto mesh = [&](const WorldActor *source = nullptr) {
                effects.publish(items);
                return effects.prepare(floor, markers, source, &bank, camera);
            };
            check(mesh() && reads && !vertices.empty(), "effect terrain build");
            const auto ground = vertices.size();
            reads = 0;
            check(!mesh() && !reads, "repeated publication reuses terrain");
            markers.push_back({2,3,4});
            check(mesh(&caster) && effects.beamCount() && vertices.size()==ground+12+effects.beamCount() &&
                  vertices[ground].x==2 && !reads, "ground then threat then beams");
            check(!mesh(&caster), "stable cast");
            caster.time = .01f;
            check(mesh(&caster), "advance hand sample");
            camera.distance += 12;
            check(mesh(&caster) && !reads, "zoom beams without resampling terrain");
            caster.id = "tutorial-guide";
            check(mesh(&caster) && !effects.beamCount() && vertices.size()==ground+12 && !reads, "clear last cast");
            markers.clear();
            check(mesh() && vertices.size()==ground && !reads, "retain only ground");
            items[0].radius += 1;
            check(mesh() && reads, "changed ground effect");
            reads = 0;
            effects.invalidate();
            check(mesh() && reads, "terrain replacement");
            items.clear();
            check(mesh() && vertices.empty() && !mesh(), "clear last effect once");
            reads = 0;
            check(wild::render::actorContact(a,floor,disk) && disk.y==8 && !reads,"authored origin");
            a.motionId=1;
            check(wild::render::actorContact(a,floor,disk) && disk.y==7.025f && reads==1,"sampled contact");
            a.motionId=0;a.bones.resize(16);a.y=-1;
            check(wild::render::actorContact(a,floor,disk) && disk.y==7.025f && reads==2,"physical contact");
            check(!wild::render::actorContact(a,floorMesh,disk),"unavailable terrain");
            a.model="guardian";
            check(!wild::render::actorContact(a,floor,disk) && reads==2,"guardian contact");
        }
        {
            // The first actor has no model. Sampling must still use publication
            // index 2, not its compacted position or the preceding inline pose.
            struct Model {
                WorkerPoses poses;
                ActorPackage asset;
                const ActorPackage &swimAsset() const { return asset; }
            } model;
            std::array<const Model *, std::size(actors::actorNames)> models{};
            models[actors::actorIndex("lion")] = &model;
            models[actors::actorIndex("youngFemale")] = &model;
            std::vector<WorldActor> source{
                {"missing","hyena","walk",0,0,0,0,0,1,0,{}},
                {"inline","lion","walk",0,0,0,0,0,1,0,{}},
                {"live","lion","walk",1,0,3,0,0,1,0,{}},
                {"late","lion","walk",0,0,0,0,0,1,0,{}},
                {"worker","youngFemale","plant",0,0,0,0,0,1,0,{}}};
            source[1].bones.resize(16);
            auto physical = source[1];
            check(render::validInlinePose(physical, 1) && !render::validInlinePose(physical, 2), "inline rig");
            physical.bones.back() = std::numeric_limits<float>::quiet_NaN();
            check(!render::validInlinePose(physical, 1), "inline nonfinite");
            physical = source[1]; physical.yaw = 1;
            check(!render::validInlinePose(physical, 1), "inline yaw");
            physical = source[1]; physical.scale = 2;
            check(!render::validInlinePose(physical, 1), "inline scale");
            physical = source[1]; physical.model = "youngFemale";
            check(!render::validInlinePose(physical, 1), "inline worker");
            source[2].sampleId = 12;
            source[3].sampleId = 13;
            source[4].load.field = true;
            motion::SampleRows rows;
            motion::PaletteBatch batch(1,1,0);
            motion::JointMatrix joint{};
            for (int k = 0; k < 4; ++k) joint.v[k*5] = 1;
            check(batch.appendPalette(12,{1,2,3},&joint,1) && rows.add(2,batch), "scene row fixture");
            std::vector<render::ThreatMarker> markers;
            WorldActor scratch;
            std::array<WorldActor,5> deferred{};
            auto absent = models;
            absent[actors::actorIndex("lion")] = nullptr;
            render::ActorPalettes unused{{0}}, shortPlan{{15}};
            check(unused.begin(source,absent,&batch,&rows) && !unused.batch && !unused.layout.floats,
                  "nonresident samples reserve no prefix");
            check(!shortPlan.begin(source,models,&batch,&rows) && !shortPlan.batch && !shortPlan.layout.floats,
                  "resident prefix must fit");
            for (bool retain : {true,false}) {
                render::ActorPalettes palettes{{80}};
                check(palettes.begin(source,models,&batch,&rows) && palettes.batch == &batch, "resident sample prefix");
                size_t used = 0;
                check(render::sceneActors(source,models,&rows,{},markers,
                    retain ? render::MissingPose::bakedClip : render::MissingPose::wait,
                    [&](bool edit) { return retain ? &deferred[used] : (edit ? &scratch : nullptr); },
                    [&](size_t i, int, const WorldActor &row) {
                        check(i == used + 1 + (!retain && used == 2), "scene order");
                        std::uint32_t slot = 999;
                        check(palettes.bind(row, 1, slot), "scene palette resolution");
                        if (i == 1) check(slot == 4 && (retain || &row == &source[i]), "first inline after batch");
                        if (i == 2) check(slot == 0, "external row before inline");
                        if (i == 2) check(row.motionId == 12 && row.y == 2 && row.clip.empty(), "sample skipped");
                        if (i == 3) check(retain && row.clip == "walk", "missing palette policy");
                        if (i == 4) check(&row != &source[i], "plant projected on publication");
                        ++used;
                        return true;
                    }), "scene actor preparation");
                check(used == (retain ? 4u : 3u) && markers.size() == 1 &&
                      !source[2].motionId && source[2].clip == "walk" && source[2].y == 0, "publication changed");
                std::uint32_t slot = 999;
                WorldActor portrait{};
                portrait.bones.resize(32);
                check(palettes.layout.floats == 32 && palettes.bind(source[1],1,slot) && slot == 8 &&
                      palettes.bind(portrait,0,slot) && slot == 12 && palettes.layout.floats == 80 &&
                      !palettes.bind(source[1],1,slot) && slot == 12, "second inline and guide at capacity");
                if (retain) {
                    const std::vector<WorldActor> compact(deferred.begin(), deferred.begin()+used);
                    render::ActorPalettes replay{{32}};
                    check(replay.begin(compact,models,&batch) && replay.batch == &batch &&
                          replay.bind(compact[0],1,slot) && slot == 4 &&
                          replay.bind(compact[1],1,slot) && slot == 0, "retained model prefix without rows");
                }
            }
        }
        check(argc==4,"expected guardian-tracks.json motion-packs-directory youngFemale.wga");
        swimming(fs::u8path(argv[3]).parent_path());
        guardianSockets(fs::u8path(argv[3]).parent_path() / "guardian.wga");
        followPalmTest();guardianTracksTest(argv[1]);cadence();spells();workers();beasts(argv[2]);lashes(argv[3]);
        olderFarmer(fs::u8path(argv[3]).parent_path() / "olderMale.wga");
        olderFarmer(fs::u8path(argv[3]).parent_path() / "olderFemale.wga");
        for (const char *id : {"olderMale", "olderFemale", "youngMale", "youngFemale"})
            idleLoop(fs::u8path(argv[3]).parent_path() / (std::string(id) + ".wga"));
        std::cout<<"Character acting OK\n";
        return 0;
    } catch (const std::exception& e) {std::cerr<<e.what()<<'\n';return 1;}
}
