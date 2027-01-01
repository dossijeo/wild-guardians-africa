#pragma once
#include "spatial-stroke.h"

extern "C" {
float *spatial_barrier_batch_ptr(int);
int *spatial_barrier_batch_ids_ptr();
std::int32_t *spatial_overlay_prop_ptr(int);
float *spatial_overlay_reach_input_ptr(int);
float *spatial_overlay_reach_portal_ptr(int);
int spatial_overlay_local_clear(float,float,float,float,int,int,int,int);
std::int32_t *spatial_overlay_reach_result_ptr();
int spatial_overlay_reach_batch(float,float,int,int,int,int,int,int,int,int,int);
}

namespace wild::spatial {
// A group of physical rectangles changes topology once. The provisional
// reachability query and the commit feed exactly the same engine inputs.
class BarrierDraft {
    struct Box { float x,z,hx,hz,yaw,mask; };
    std::vector<Box> shapes;
    int passages=0;
    bool write() const {
        auto *v=spatial_barrier_batch_ptr(int(shapes.size()));
        if (!v) return false;
        for (auto &s:shapes) {
            *v++=s.x; *v++=s.z; *v++=s.hx; *v++=s.hz; *v++=s.yaw; *v++=s.mask;
        }
        return true;
    }
  public:
    // The engine batch is capped at 1024 rectangles. Populated saves may
    // contain several purchases. Flush only under a fresh spatial owner.
    bool full(size_t extra=1) const { return shapes.size()+extra>1024; }
    bool empty() const { return shapes.empty(); }
    void add(const BarrierSpan &s,double depth,int mask=0) {
        shapes.push_back({float(s.at[0]),float(s.at[1]),float(s.width*.5),float(depth),float(-s.angle),float(mask)});
    }

    void passage(const BarrierSpan &s,double depth,const std::array<BarrierSpan,2> &posts,
                 const std::array<double,2> &thickness) {
        const auto first=shapes.size();
        for (size_t i=0;i<2;++i) add(posts[i],thickness[i]);
        add(s,depth,1);
        // Keep all post pairs and their worker passages together at the front.
        std::rotate(shapes.begin()+3*passages,shapes.begin()+first,shapes.end());
        ++passages;
    }

    bool connects(Point source,const std::vector<Point> &targets,const std::vector<Removal> &remove,
                  const std::array<Point,2> *crossing=nullptr) const {
        if (shapes.empty() || shapes.size()>128 || remove.size()>128 || !write()) return false;
        if (!remove.empty()) {
            auto *p=spatial_overlay_prop_ptr(int(remove.size()));
            if (!p) return false;
            for (const auto &row:remove) { *p++=row.group; *p++=row.gx; *p++=row.gz; }
        }
        // Test the real opening between the posts, even when no metre
        // grid line crosses it. Both directions must be physically clear.
        if (crossing) {
            const auto &[a,b]=*crossing;
            auto clear=[&](Point p,Point q) {
                return spatial_overlay_local_clear(float(p[0]),float(p[1]),float(q[0]),float(q[1]),
                    0,int(shapes.size()),int(remove.size()),0)==1;
            };
            if (!clear(a,b) || !clear(b,a)) return false;
            auto *p=spatial_overlay_reach_portal_ptr(1);
            if (!p) return false;
            for (auto v:{a,b}) { *p++=float(v[0]); *p++=float(v[1]); }
        }
        for (size_t i=0;i<targets.size();) {
            const int count=int(std::min<size_t>(256,targets.size()-i));
            auto *p=spatial_overlay_reach_input_ptr(count);
            if (!p) return false;
            for (int j=0;j<count;++j) {
                *p++=float(targets[i][0]);
                *p++=float(targets[i++][1]);
            }
            for (int reverse:{0,1}) {
                if (spatial_overlay_reach_batch(float(source[0]),float(source[1]),count,0,
                        int(shapes.size()),int(remove.size()),crossing?1:0,reverse,48,0,0)<0) return false;
                const auto *out=spatial_overlay_reach_result_ptr();
                if (!out || !std::all_of(out,out+count,[](int status){return status==1;})) return false;
            }
        }
        return true;
    }

    bool commit(std::vector<int> &ids) const {
        std::vector<int> next(shapes.size());
        if (!write() || !installBarriers(int(next.size()),passages)) return false;
        std::copy_n(spatial_barrier_batch_ids_ptr(),next.size(),next.begin());
        ids.swap(next);
        return true;
    }
};
} // namespace wild::spatial
