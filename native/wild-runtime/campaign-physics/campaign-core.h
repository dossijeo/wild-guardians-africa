#pragma once
#include <cstdint>
#if defined(__EMSCRIPTEN__)
#include <emscripten/emscripten.h>
#define WG_API extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define WG_API extern "C"
#endif
namespace wild::motion {
struct JointMatrix;
struct Transform;
} // namespace wild::motion
// One synchronous campaign per runtime. Group, camera and exit storage is shared.
// Pointers returned to the host are borrowed until the next mutation.
struct Driver;
WG_API Driver *wg_create() noexcept;
WG_API void wg_destroy(Driver *) noexcept;
WG_API int wg_set_motion_path(Driver *, const char *) noexcept;
WG_API char *wg_input(Driver *, unsigned) noexcept;
WG_API float *wg_tile(Driver *, int, int) noexcept;
WG_API void wg_clear_boxes(Driver *) noexcept;
WG_API int wg_box(Driver *, double, double, double, double, double, double) noexcept;
WG_API int wg_start(Driver *, unsigned, double, double) noexcept;
WG_API int wg_strike(Driver *, unsigned, double, double) noexcept;
WG_API int wg_step(Driver *, double, unsigned) noexcept;
WG_API Driver **wg_group_input(unsigned) noexcept;
WG_API const double *wg_step_group(unsigned, double, unsigned) noexcept;
WG_API const double *wg_pair_stats() noexcept;
WG_API const double *wg_origin(const Driver *) noexcept;
WG_API int wg_retains(const Driver *, double) noexcept;
WG_API unsigned wg_joints(const Driver *) noexcept;
WG_API const wild::motion::JointMatrix *wg_palette(Driver *) noexcept;
WG_API unsigned wg_exit_bones(const Driver *) noexcept;
WG_API const wild::motion::Transform *wg_exit(Driver *, double, double) noexcept;
WG_API void wg_reset(Driver *) noexcept;
WG_API double *wg_camera_data() noexcept;
WG_API int wg_camera_open(unsigned) noexcept;
WG_API double wg_camera_right_x() noexcept;
WG_API double wg_camera_right_z() noexcept;
WG_API void wg_camera_project(double, double, double) noexcept;
WG_API double wg_camera_penalty(double, double, double, double) noexcept;
WG_API int wg_camera_volume() noexcept;
