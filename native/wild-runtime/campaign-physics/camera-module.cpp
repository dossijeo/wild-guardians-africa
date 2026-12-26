// Command-scoped camera query. The host writes input once and borrows the
// output only until the next call. The module handles one authority at a time.
#include "camera.h"
#include <algorithm>
#include <emscripten/emscripten.h>

namespace {
wild::camera::View view;
double data[25 + 64 * 4];
} // namespace

#define WG extern "C" EMSCRIPTEN_KEEPALIVE
WG double *wg_camera_data() noexcept { return data; }
WG int wg_camera_open(unsigned count) noexcept { return count <= 64 && view.open(data, count); }
WG double wg_camera_right_x() noexcept { return view.rightX(); }
WG double wg_camera_right_z() noexcept { return view.rightZ(); }
WG void wg_camera_project(double x, double y, double z) noexcept { view.project(x, y, z, data); }
WG double wg_camera_penalty(double x, double y, double z, double scale) noexcept {
    return view.framePenalty(x, y, z, scale);
}
WG int wg_camera_volume() noexcept {
    double out[7];
    if (!wild::camera::volume(data, out))
        return 0;
    std::copy_n(out, 7, data);
    return 1;
}
