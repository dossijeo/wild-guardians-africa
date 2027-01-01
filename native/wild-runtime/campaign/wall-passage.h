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
    std::array<Point,2> crossing() const {
        const double reach=1.1*scale;
        const double x=std::sin(span.angle)*reach,z=std::cos(span.angle)*reach;
        return {Point{portal[0]+x,portal[1]-z},Point{portal[0]-x,portal[1]+z}};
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
        const auto crossing=opening->crossing();
        targets.insert(targets.end(),crossing.begin(),crossing.end());
        if (!trial.connects(group.entry,targets,remove,&crossing)) return false;
    }
    return true;
}

template<class Fits>
inline bool openPassage(const Json &game,Json &pieces,const FarmAccess &access,
                        std::vector<spatial::Removal> &remove,spatial::BarrierDraft &draft,Fits fits) {
    std::vector<size_t> candidates;
    for (size_t i=0;i<pieces.size();++i) candidates.push_back(i);
    auto score=[&](size_t i) {
        const auto p=physicalSpan(pieces[i]).at;
        const auto &local=access.nearest(p);
        return spatial::distance(p,local.entry)+(local.targets.empty()?0.:spatial::distance(p,local.targets.front()));
    };
    std::stable_sort(candidates.begin(),candidates.end(),[&](size_t a,size_t b){return score(a)<score(b);});
    auto attempt=[&](size_t i,Json &layout) {
        Json gate=layout[i];
        gate["gate"]=true;
        const Passage opening(gate);
        if (!opening.fits()) return false;
        if (&layout!=&pieces) for (size_t j=0;j<layout.size();++j) {
            if (j==i) continue;
            const auto part=physicalSpan(layout[j]),prior=physicalSpan(pieces[j]);
            if ((spatial::distance(part.at,prior.at)>1e-8 || std::abs(part.width-prior.width)>1e-8) &&
                !fits(j,part)) return false;
        }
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
            !clear(opening.posts[1],opening.depths[1])) return false;
        spatial::BarrierDraft trial;
        opening.add(trial);
        for (size_t j=0;j<pieces.size();++j) if (i!=j) append(trial,layout[j]);
        if (!preservesAccess(access,trial,extras,&opening)) return false;
        gate["hp"]=gate["maxHp"]=materialOf(gate.at("material")).gateHp;
        gate["autoGate"]=true;
        layout[i]=std::move(gate);
        draft=std::move(trial);
        remove=std::move(extras);
        return true;
    };
    for (size_t i:candidates) if (attempt(i,pieces)) return true;

    // Equal subdivisions can all be too narrow, or put every post across
    // the same approach. Move seams on a straight run, never its endpoints
    // or a bend. Keep the piece count, price and the full two-way route test.
    if (pieces.size()+2>128) return false;
    Json adjusted=pieces;
    for (size_t i:candidates) {
        const auto axis=physicalSpan(pieces[i]);
        auto same=[&](size_t j) {
            const auto s=physicalSpan(pieces[j]);
            const auto p=axis.end(-1);
            return std::abs(s.angle-axis.angle)<1e-8 &&
                std::abs((s.at[0]-p[0])*std::sin(axis.angle)-(s.at[1]-p[1])*std::cos(axis.angle))<1e-7;
        };
        size_t first=i,last=i;
        while (first && same(first-1)) --first;
        while (last+1<pieces.size() && same(last+1)) ++last;
        if (first==last) continue;
        const auto a=physicalSpan(pieces[first]).end(-1),b=physicalSpan(pieces[last]).end(1);
        const double length=spatial::distance(a,b);
        const double scale=materialOf(pieces[i].at("material")).gateScale;
        const double left=i-first,right=last-i;
        // The gate includes its authored scale. Leave real wall sections
        // either side, with the same maximum length as a regular stroke.
        const double width=std::min(wallUnit*scale,length-.35*(left+right));
        const double rest=length-width;
        const double lo=std::max(.35*left,rest-wallUnit*right);
        const double hi=std::min(wallUnit*left,rest-.35*right);
        if (width<=0 || lo>hi+1e-8) continue;
        const double center=rest*left/(left+right);
        // The navigation grid uses metre-spaced edges. Also test where the
        // physical opening intersects the nearest such line, including on
        // oblique runs. A post must still clear the full worker radius.
        const int major=std::abs(b[0]-a[0])>=std::abs(b[1]-a[1])?0:1;
        const double dir=(b[major]-a[major])/length;
        const double mid=a[major]+dir*(center+width*.5);
        const double aligned=(std::round(mid)-mid)/dir;
        const std::array<double,6> offsets{0.,aligned,-.25,.25,-.5,.5};
        for (auto it=offsets.begin();it!=offsets.end();++it) {
            const double offset=*it;
            if (std::any_of(offsets.begin(),it,[&](double v){return std::abs(v-offset)<.001;})) continue;
            const double start=center+offset;
            if (start<lo-1e-8 || start>hi+1e-8) continue;
            double pos=0;
            for (size_t j=first;j<=last;++j) {
                const double size=j<i?start/left:j==i?width:(rest-start)/right;
                const double f=(pos+.5*size)/length;
                auto &row=adjusted[j];
                row["x"]=a[0]+(b[0]-a[0])*f;
                row["z"]=a[1]+(b[1]-a[1])*f;
                row["baseScaleX"]=size/(wallUnit*(j==i?scale:1.));
                pos+=size;
            }
            if (attempt(i,adjusted)) {
                pieces.swap(adjusted);
                return true;
            }
        }
        for (size_t j=first;j<=last;++j) adjusted[j]=pieces[j];
    }
    return false;
}
} // namespace wild::campaign::walls
