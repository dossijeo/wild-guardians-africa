#pragma once
#include "wall-defense.h"
#include "farm-access.h"
#include "../../../src/world/wild-engine/spatial-barrier-draft.h"

namespace wild::campaign::walls {
using spatial::BarrierSpan;
using spatial::Point;

// Derive the two worker obstacles from the authored posts. The complete
// masked span between them blocks animals and keeps the seed bed clear.
struct Passage {
    BarrierSpan span;
    double scale;
    std::array<BarrierSpan,2> posts;
    std::array<double,2> depths;
    Point portal;
    double clearance;
    Point point(double x,double z) const {
        const double c=std::cos(span.angle),s=std::sin(span.angle);
        return {span.at[0]+x*c-z*s,span.at[1]+x*s+z*c};
    }
    explicit Passage(const Json &wall):span(physicalSpan(wall)),scale(materialOf(wall.at("material")).gateScale) {
        const auto &source=materialOf(wall.at("material")).posts;
        const double sx=span.width/wallUnit;
        for (size_t i=0;i<2;++i) {
            const auto &p=source[i];
            posts[i]={point((p.left+p.right)*.5*sx,(p.nearZ+p.farZ)*.5*scale),span.angle,(p.right-p.left)*sx};
            depths[i]=(p.farZ-p.nearZ)*.5*scale;
        }
        clearance=(source[1].left-source[0].right)*sx;
        portal=point((source[1].left+source[0].right)*.5*sx,0);
    }
    bool fits() const { return clearance>2*workerRadius+.01; }
    void add(spatial::BarrierDraft &draft) const {
        if (!fits()) throw std::invalid_argument("Narrow gate");
        draft.passage(span,.22*scale,posts,depths);
    }
};
inline void append(spatial::BarrierDraft &draft,const Json &wall) {
    if (wall.value("gate",false)) Passage(wall).add(draft);
    else draft.add(physicalSpan(wall),.22);
}

// A straight stroke closes a loop when it joins two ends of the same
// connected boundary. Do not treat a clipped, discontinuous stroke as one.
inline bool closesBoundary(const Json &game,const Json &pieces) {
    for (size_t i=1;i<pieces.size();++i)
        if (!contiguous(physicalSpan(pieces[i-1]),physicalSpan(pieces[i]))) return false;
    const auto a=physicalSpan(pieces.front()).end(-1),b=physicalSpan(pieces.back()).end(1);
    if (pieces.size() >= 3 && std::hypot(a[0]-b[0],a[1]-b[1]) < .1) return true;
    // Two strokes can be joined through the same solid footprint.
    const int first=spatial::buildingAt(a),last=spatial::buildingAt(b);
    if (first && first==last) return true;
    struct Link {
        BarrierSpan span;
        int left,right;
        bool meets(int id) const { return id && (left==id || right==id); }
    };
    std::vector<Link> unvisited,active;
    for (const auto &row:game.at("structures")) if (standing(row)) {
        const auto s=physicalSpan(row);
        const Link link{s,spatial::buildingAt(s.end(-1)),spatial::buildingAt(s.end(1))};
        (s.covers(a,.1,.01) || link.meets(first)?active:unvisited).push_back(link);
    }
    for (size_t i=0;i<active.size();++i) {
        const auto here=active[i];
        if (here.span.covers(b,.1,.01) || here.meets(last)) return true;
        for (size_t j=unvisited.size();j--;) {
            const auto &next=unvisited[j];
            if (!here.meets(next.left) && !here.meets(next.right) && !contiguous(here.span,next.span)) continue;
            active.push_back(next);
            unvisited[j]=unvisited.back();
            unvisited.pop_back();
        }
    }
    return false;
}

inline bool preservesAccess(const FarmAccess &access,const spatial::BarrierDraft &trial,
                            const std::vector<spatial::Removal> &remove,const Passage *opening=nullptr) {
    const auto *local=opening?&access.nearest(opening->span.at):nullptr;
    for (const auto &group:access.groups) {
        if (&group!=local) {
            if (!group.targets.empty() && !trial.connects(group.entry,group.targets,remove)) return false;
            continue;
        }
        auto targets=group.targets;
        targets.push_back(opening->portal);
        for (double sign:{-1.,1.}) targets.push_back(opening->point(0,sign*1.1*opening->scale));
        if (!trial.connects(group.entry,targets,remove)) return false;
    }
    return true;
}

inline bool openPassage(const Json &game,Json &pieces,const FarmAccess &access,
                        std::vector<spatial::Removal> &remove,spatial::BarrierDraft &draft) {
    std::vector<size_t> candidates;
    for (size_t i=0;i<pieces.size();++i) candidates.push_back(i);
    auto score=[&](size_t i) {
        const auto p=physicalSpan(pieces[i]).at;
        const auto &local=access.nearest(p);
        return spatial::distance(p,local.entry)+(local.targets.empty()?0.:spatial::distance(p,local.targets.front()));
    };
    std::stable_sort(candidates.begin(),candidates.end(),[&](size_t a,size_t b){return score(a)<score(b);});
    for (size_t i:candidates) {
        Json gate=pieces[i];
        gate["gate"]=true;
        const Passage opening(gate);
        if (!opening.fits()) continue;
        auto extras=remove;
        auto clear=[&](const BarrierSpan &s,double depth) {
            spatial::Plot plot(s.at,s.hull(depth));
            if (!plot.dry() || !plot.buildable(spatial::Plot::Foundation::FollowGround)) return false;
            for (const auto &v:game.at("villages")) {
                const auto &p=v.contains("entry")?v.at("entry"):v;
                if (s.covers({p.at("x"),p.at("z")},depth,workerRadius)) return false;
            }
            for (const auto &p:game.at("plants"))
                if (p.at("alive")==true && s.covers({p.at("x"),p.at("z")},depth,.4)) return false;
            for (auto r:plot.remove) if (std::none_of(extras.begin(),extras.end(),[&](auto &v){
                return v.group==r.group && v.gx==r.gx && v.gz==r.gz;
            })) extras.push_back(r);
            return true;
        };
        if (!clear(opening.span,.22*opening.scale) || !clear(opening.posts[0],opening.depths[0]) ||
            !clear(opening.posts[1],opening.depths[1])) continue;
        spatial::BarrierDraft trial;
        opening.add(trial);
        for (size_t j=0;j<pieces.size();++j) if (i!=j) append(trial,pieces[j]);
        if (!preservesAccess(access,trial,extras,&opening)) continue;
        gate["hp"]=gate["maxHp"]=materialOf(gate.at("material")).gateHp;
        gate["autoGate"]=true;
        pieces[i]=std::move(gate);
        draft=std::move(trial);
        remove=std::move(extras);
        return true;
    }
    return false;
}
} // namespace wild::campaign::walls
