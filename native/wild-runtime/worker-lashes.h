#pragma once
#include "actor-assets.h"

// The two painted eyes are separate UV islands. Project the original ink to the
// bind-space lid chart once, on the reader thread. No edited source textures.
namespace wild::acting {
struct LashChart {
    static constexpr int width = 512, height = 256;
    static constexpr float scale = 1400.f, eyeY = 1.30352f;
    std::vector<uint8_t> pixels;
    int face = -1, lid = -1;
    struct Vertex { float x,y,z,u,v; };
    static float number(const uint8_t *src) {
        float f;
        std::memcpy(&f,src,4);
        return f;
    }
    static Vertex point(const uint8_t *v) {
        return {number(v)*scale,150+(eyeY-number(v+4))*scale,number(v+8),number(v+24),number(v+28)};
    }
    // Lower edge of the upper ink in the open WGA, at ten-texel intervals.
    // The matte comes from the actual albedo, never from a mirrored eye.
    static float openEdge(float x) {
        constexpr float y[]{160,151,121,107,96,88,84,80,78,78,78,81,85,91,97,108,119,135,152,154,151,145,140};
        const float u=std::clamp((x-60)*.1f,0.f,22.f);
        const int i=std::min(int(u),21);
        return y[i]+(u-i)*(y[i+1]-y[i]);
    }
    bool build(const ActorPackage &data, const ActorUpload &upload) {
        if (std::abs(data.eyeCentre[1]-eyeY)>.0001f) return false;
        int skin=-1, lids=-1;
        for (size_t i=0;i<data.meshes.size();++i) {
            const auto &m=data.meshes[i];
            if (m.name=="Mesh0_2" && m.vertices==823 && m.indices==3006) skin=int(i);
            if (m.name=="ActorFacialLids" && m.blinkOffset && m.vertices==5330) lids=int(i);
        }
        if (skin<0 || lids<0) return false;
        const auto &a=data.meshes[skin], &b=data.meshes[lids];
        const int texture=data.materials[a.material].albedo;
        if (texture<0 || data.materials[a.material].metallicRoughness>=0 ||
            data.materials[b.material].metallicRoughness>=0) return false;
        const uint8_t *deltas=nullptr;
        size_t start=0;
        for (const auto &slice:upload.matrices.slices) {
            if (start==b.blinkOffset && slice.length==96*b.vertices) deltas=slice.data;
            start+=slice.length;
        }
        if (!deltas) return false;
        const auto *lidVertices=upload.vertices.slices[lids].data;
        const auto &image=upload.images[texture];
        const auto *vertices=upload.vertices.slices[skin].data;
        const auto *indices=upload.indices.slices[skin].data;
        pixels.assign(width*height*4,0);
        std::vector<float> depth(width*height,.14f);
        auto vert=[&](size_t k) {
            uint32_t idx;
            std::memcpy(&idx,indices+k*4,4);
            return point(vertices+idx*60);
        };
        for (size_t k=0;k<a.indices;k+=3) {
            const Vertex A=vert(k),B=vert(k+1),C=vert(k+2);
            const float det=(B.x-A.x)*(C.y-A.y)-(B.y-A.y)*(C.x-A.x);
            if (!std::isfinite(det) || std::abs(det)<1e-5f) continue;
            if (std::max({std::abs(A.x),std::abs(A.y),std::abs(B.x),std::abs(B.y),std::abs(C.x),std::abs(C.y)})>1e6f) continue;
            const int left=int(std::max(-279.f,std::min({A.x,B.x,C.x})));
            const int right=int(std::min(279.f,std::max({A.x,B.x,C.x})));
            const int top=int(std::max(28.f,std::min({A.y,B.y,C.y})));
            const int bottom=int(std::min(168.f,std::max({A.y,B.y,C.y})));
            for(int y=top;y<=bottom;++y) for(int x=left;x<=right;++x) {
                if (std::abs(x)<60) continue;
                float s=((x-A.x)*(C.y-A.y)-(y-A.y)*(C.x-A.x))/det;
                float t=((B.x-A.x)*(y-A.y)-(B.y-A.y)*(x-A.x))/det;
                float r=1-s-t;
                if (std::min({r,s,t})<-.00001f) continue;
                const int col=std::abs(x)-40+(x>0 ? 256 : 0), i=y*width+col;
                float z=r*A.z+s*B.z+t*C.z;
                if (!(z>depth[i])) continue;
                depth[i]=z;
                auto uv=[](float v,unsigned dim) {
                    return std::min(dim-1,unsigned(std::clamp(v,0.f,1.f)*dim));
                };
                unsigned u=uv(A.u*r+B.u*s+C.u*t,image.width),v=uv(A.v*r+B.v*s+C.v*t,image.height);
                std::memcpy(&pixels[i*4],image.pixels+(u+v*image.width)*4,3);
            }
        }
        // The authored grids have 41 rows of 65 vertices. Row 34 is the
        // crease. Pin the line to it at closure, and to row 40 on the way.
        for(int side=0;side<2;++side) {
            auto grid=[&](int column,int row,int stage) {
                int index=side*2665+row*65+column;
                auto v=point(lidVertices+index*60);
                const auto *d=deltas+index*96+stage*24;
                v.x=std::abs(v.x+scale*number(d));
                v.y-=scale*number(d+4);
                return v;
            };
            for(int x=60;x<=279;++x) {
                const int col=side*256+x-40;
                const float end=openEdge(float(x));
                int j=0;
                bool rising=grid(0,34,3).x<grid(64,34,3).x;
                while(j<63 && ((grid(j+1,34,3).x<x)==rising)) ++j;
                for(int s=0;s<4;++s) {
                    const int row=s<3 ? 40 : 34;
                    const auto p=grid(j,row,s),q=grid(j+1,row,s);
                    if (!std::isfinite(q.x-p.x) || std::abs(q.x-p.x)<.001f) return false;
                    const float t=std::clamp((x-p.x)/(q.x-p.x),0.f,1.f);
                    const float anchor=p.y+(q.y-p.y)*t;
                    if (!std::isfinite(anchor)) return false;
                    const float travel=anchor-end+(s==3 ? 7.f : 0.f);
                    const float outer=std::clamp((x-219.f)/37.f,0.f,1.f);
                    const float dy=travel+(10.f*(s+1)-travel)*outer;
                    pixels[col*4+s]=uint8_t(std::clamp(dy+64.5f,0.f,255.f));
                }
                // Sample warm, unpainted skin above the liner. Keep brows,
                // lashes' fine outer tips and iris apart, even near the corners.
                const float upper=std::max(33.f,end-(x>179 ? 80.f : 38.f));
                auto *replacement=&pixels[(width+col)*4];
                replacement[3]=uint8_t(end+.5f);
                for (int c=0;c<3;c++) {
                    int n=0,value=0;
                    for (int y=int(upper);y<=int(upper)+15;y++) {
                        const auto *q=&pixels[(y*width+col)*4];
                        if (q[0]>156 && q[0]<187 && q[1]<123 && q[1]>73) { value+=q[c]; ++n; }
                    }
                    replacement[c]=uint8_t(n>3 ? value/n : c==0?167:c==1?92:58);
                }
                for (int y=28;y<=168;++y) {
                    auto *p=&pixels[(y*width+col)*4];
                    // A cool fleck from the adjoining UV island sits above the outer fan.
                    // Erase only on the painted side, never transfer it as moving pigment.
                    if (!side && x>=230 && x<=242 && y>=54 && y<=65 && y<upper &&
                        depth[y*width+col]>.14f && p[0]<p[1] && p[2]>70) {
                        p[0]=255;
                        continue;
                    }
                    if (depth[y*width+col]<=.14f || y<upper || y>end+2 || x<66) {p[0]=0;continue;}
                    float ink=std::clamp((161.f-p[0])/148.f,0.f,1.f);
                    p[3]=uint8_t(ink*255+.5f);
                    p[0]=255; // Coverage of the eyeliner region, independent of the pigment.
                }
            }
        }
        for (int x=4;x<width-4;++x) {
            for (int c=0;c<3;c++) {
                int value=0;
                for (int i=-4;i<=4;++i)
                    value+=pixels[(width+std::clamp(x+i,x<256 ? 20 : 276,x<256 ? 239 : 495))*4+c];
                pixels[(width+x)*4+c]=uint8_t(value/9);
            }
        }
        face=int(a.material);
        lid=int(b.material);
        return true;
    }
};
}
