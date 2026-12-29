#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <vector>

extern "C" {
int spatial_generate_biome(uint32_t,int,int,int);
int spatial_add_chunk(int,int);
int spatial_build_nav_profile(int,float,int);
int spatial_prepare_nav_chunk(int,float,int,int);
int spatial_pending_nav_chunks(int,float,int);
int spatial_add_oriented_barrier(float,float,float,float,float,int);
float spatial_set_settlement(float,float,float,float);
int lazy_selected_context();
int lazy_loaded_sectors();
int lazy_stage_sector(int,int);
uint32_t lazy_route_revision();
uint8_t *lazy_pass_ptr();
uint8_t *lazy_steps_ptr();
uint8_t *lazy_inbound_ptr();
}

namespace wild::campaign::test {
// Compare complete sector inputs, including the seam at x=24. Timing
// preparation must never change which edges the route planner may use.
inline void navigationDraft() {
#ifndef WILD_PROFILE_TWO_PASS
    enum Change { none, barrier, terrain, resident, radius };
    auto build=[](int biome,int steps,Change change,int parts=1) {
        if (spatial_generate_biome(813,biome,0,0)<0 || spatial_add_chunk(1,0)<0 ||
            spatial_build_nav_profile(1,.28f,1)!=32) throw std::runtime_error("Navigation draft setup");
        const auto revision=lazy_route_revision();
        for (int i=0;i<steps;++i) {
            if (spatial_pending_nav_chunks(0,1.1f,0)!=std::max(0,2-i/parts) ||
                spatial_prepare_nav_chunk(0,1.1f,0,parts)!=(i<2*parts) ||
                lazy_selected_context()!=1 || lazy_route_revision()!=revision || lazy_loaded_sectors()!=32)
                throw std::runtime_error("Draft changed live navigation");
        }
        if (change==barrier && spatial_add_oriented_barrier(23,0,3,.25f,.6f,0)<=0)
            throw std::runtime_error("Barrier setup");
        if (change==terrain && !std::isfinite(spatial_set_settlement(7,3,12,10)))
            throw std::runtime_error("Terrain setup");
        if (change==resident && spatial_add_chunk(-1,0)<0) throw std::runtime_error("Residency setup");
        const int west=change==resident?-6:-2;
        if (spatial_build_nav_profile(0,change==radius?.9f:1.1f,0)!=4*(6-west))
            throw std::runtime_error("Incomplete profile");
        std::vector<uint8_t> data;
        for (int z=-2;z<2;++z) for (int x=west;x<6;++x) {
            if (!lazy_stage_sector(x,z)) throw std::runtime_error("Missing navigation sector");
            for (const auto *bytes:{lazy_pass_ptr(),lazy_steps_ptr(),lazy_inbound_ptr()})
                data.insert(data.end(),bytes,bytes+12*12);
        }
        return data;
    };
    for (int biome=0;biome<6;++biome) {
        const auto cold=build(biome,0,none);
        for (int parts:{1,3,4}) for (int n:{1,parts+1,2*parts+1})
            if (build(biome,n,none,parts)!=cold) throw std::runtime_error("Different prepared graph");
    }
    for (Change c:{barrier,terrain,resident,radius}) if (build(0,2,c)!=build(0,0,c) || build(0,5,c,3)!=build(0,0,c))
        throw std::runtime_error("Stale navigation draft");
    std::cout<<"Navigation: six biomes, partial and full drafts, four invalidations"<<std::endl;
#endif
}
} // namespace wild::campaign::test
