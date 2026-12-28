// Freestanding differential test for ARM64, x86-64 and wasm32. The reference
// keeps the original distance ordering and checks only one-way rejections.
#include "../../../src/world/wild-engine/spatial-route-simd.h"
#ifndef WILD_ROUTE_SIMD
#error The test requires a SIMD build
#endif
using namespace wild::route_simd;

extern "C" int check_routes(unsigned seed){
  auto next=[&](){
    seed=1664525u*seed+1013904223u;
    return (double(seed)/2147483648.-1.);
  };
  auto length=[](float x,float z){
    return float(__builtin_sqrt(double(x)*x+double(z)*z));
  };
  unsigned easy=0,skipped=0;
  for(unsigned i=0;i<65536;i++){
    double x[]={next(),next()},z[]={next(),next()};
    const auto ij=cell(x[0]*8192,z[1]*8192);
    if(ij.x!=int(__builtin_floor(x[0]*8192))||ij.z!=int(__builtin_floor(z[1]*8192)))return 5;
    if(i%4==0){
      const unsigned j=(i>>2)&1;
      x[j]=.8+next()*1e-10;
      z[j]=0.;
    }
    if(easySlopes(x,z)){
      easy++;
      for(int lane=0;lane<2;lane++)
        if(__builtin_sqrt(x[lane]*x[lane]+z[lane]*z[lane])/1.6>.5)return 1;
    }
    const float scale=i%3==0?.01f:(i%3==1?128.f:1e6f);
    const float a=next()*scale,b=next()*scale,c=next()*scale,d=next()*scale;
    const float ref=length(a,b)+length(c,d);
    const float cutoff=i%4==0?ref:(i%4==1?ref*.8f:ref*float(1.+next()*1e-6));
    if(tooLong(a,b,c,d,cutoff)){
      skipped++;
      if(ref<=cutoff)return 2;
    }
  }
  double invalid[]={__builtin_nan(""),0},zero[]={0,0};
  if(easySlopes(invalid,zero)||easySlopes(zero,invalid))return 3;
  return easy>1000&&skipped==16384?0:4;
}
