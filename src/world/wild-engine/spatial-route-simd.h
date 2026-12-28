#pragma once
// Only screen candidates. The original predicates decide borderline cases,
// and only the reference distance is used for sorting and breaking ties.
#include <cmath>
#if !defined(WILD_SPATIAL_SCALAR) && defined(__x86_64__) && (defined(__clang__) || defined(__GNUC__))
#include <smmintrin.h>
#define WILD_ROUTE_X64 1
#endif

#if !defined(WILD_SPATIAL_SCALAR) && (defined(WILD_ROUTE_X64) || (defined(__aarch64__) && defined(__ARM_NEON)) || defined(__wasm_simd128__))
#define WILD_ROUTE_SIMD 1
#if defined(__wasm_simd128__)
#include <wasm_simd128.h>
#elif !defined(WILD_ROUTE_X64)
#include <arm_neon.h>
#endif
#endif

namespace wild::route_simd {
struct Cell {int x,z;};
#ifdef WILD_ROUTE_X64
// Keep the baseline binary portable. Only this function may emit ROUNDPD.
__attribute__((target("sse4.2"))) inline Cell floor42(double x,double z){
  const auto rounded=_mm_cvttpd_epi32(_mm_floor_pd(_mm_set_pd(z,x)));
  return {_mm_cvtsi128_si32(rounded),_mm_extract_epi32(rounded,1)};
}
#endif
inline Cell cell(double x,double z){
#ifdef WILD_ROUTE_X64
  if(__builtin_cpu_supports("sse4.2"))return floor42(x,z);
#endif
#if defined(WILD_ROUTE_SIMD) && defined(__wasm_simd128__)
  const auto ij=wasm_f64x2_floor(wasm_f64x2_make(x,z));
  return {int(wasm_f64x2_extract_lane(ij,0)),int(wasm_f64x2_extract_lane(ij,1))};
#elif defined(WILD_ROUTE_SIMD) && defined(__aarch64__)
  const float64x2_t point={x,z};
  const auto ij=vmovn_s64(vcvtmq_s64_f64(point));
  return {vget_lane_s32(ij,0),vget_lane_s32(ij,1)};
#else
  return {int(std::floor(x)),int(std::floor(z))};
#endif
}
}

#ifdef WILD_ROUTE_SIMD
namespace wild::route_simd {
#if defined(__wasm_simd128__)
inline v128_t squared(v128_t x,v128_t z){
  return wasm_f64x2_add(wasm_f64x2_mul(x,x),wasm_f64x2_mul(z,z));
}
#elif defined(WILD_ROUTE_X64)
inline __m128d squared(__m128d x,__m128d z){
  return _mm_add_pd(_mm_mul_pd(x,x),_mm_mul_pd(z,z));
}
#else
inline float64x2_t squared(float64x2_t x,float64x2_t z){
  return vaddq_f64(vmulq_f64(x,x),vmulq_f64(z,z));
}
#endif

// 0.8 is the exact travel threshold before rounding. Keep a wide guard
// below its square for the division in the scalar test. NaNs fail the mask.
inline bool easySlopes(const double (&x)[2],const double (&z)[2]){
  constexpr double limit=.63999999;
#if defined(__wasm_simd128__)
  const auto lengths=squared(wasm_v128_load(x),wasm_v128_load(z));
  return wasm_i64x2_all_true(wasm_f64x2_lt(lengths,wasm_f64x2_splat(limit)));
#elif defined(WILD_ROUTE_X64)
  const auto lengths=squared(_mm_loadu_pd(x),_mm_loadu_pd(z));
  return _mm_movemask_pd(_mm_cmplt_pd(lengths,_mm_set1_pd(limit)))==3;
#else
  const auto lengths=squared(vld1q_f64(x),vld1q_f64(z));
  return vminvq_u32(vreinterpretq_u32_u64(vcltq_f64(lengths,vdupq_n_f64(limit))))!=0;
#endif
}

// Evaluate the two legs of a shortcut together. Differences have already
// rounded to float, as in distance(). The margin exceeds the combined
// rounding of the two hypotf calls and the addition, even near zero.
inline bool tooLong(float dx0,float dz0,float dx1,float dz1,float bound){
#if defined(__wasm_simd128__)
  const auto d=wasm_f64x2_sqrt(squared(wasm_f64x2_make(dx0,dx1),wasm_f64x2_make(dz0,dz1)));
  const double length=wasm_f64x2_extract_lane(d,0)+wasm_f64x2_extract_lane(d,1);
#elif defined(WILD_ROUTE_X64)
  const auto d=_mm_sqrt_pd(squared(_mm_set_pd(dx1,dx0),_mm_set_pd(dz1,dz0)));
  const double length=_mm_cvtsd_f64(d)+_mm_cvtsd_f64(_mm_unpackhi_pd(d,d));
#else
  const float64x2_t x={dx0,dx1},z={dz0,dz1};
  const double length=vaddvq_f64(vsqrtq_f64(squared(x,z)));
#endif
  return length>double(bound)*1.000002+1e-8;
}
}
#endif
