#include "body-launch.h"
#include <algorithm>
#include <cmath>
namespace wild::physics {
bool prepareImpulse(const LaunchInput &input, LaunchImpulse &out) noexcept {
    if (!std::isfinite(input.intensity) || !std::isfinite(input.mass) || input.mass <= 0 ||
        !std::isfinite(input.scale) || input.scale <= 0 || !std::isfinite(input.heading))
        return false;
    for (double v : input.direction)
        if (!std::isfinite(v))
            return false;
    for (double v : input.velocity)
        if (!std::isfinite(v))
            return false;
    LaunchImpulse value{};
    const double horizontal = std::hypot(input.direction[0], input.direction[2]),
                 h = horizontal == 0 ? 1 : horizontal,
                 power = std::clamp(input.intensity, .2, 1.8) / std::sqrt(std::max(1.0, input.mass));
    value.velocity = {input.direction[0] / h * 2.25 * power + std::clamp(input.velocity[0], -1.0, 1.0) * .3,
                      std::max(.55, 1.65 * power + std::clamp(input.direction[1], -.8, .4)),
                      input.direction[2] / h * 2.25 * power + std::clamp(input.velocity[2], -1.0, 1.0) * .3};
    value.torque = {input.direction[2] * 3 * power, 0, -input.direction[0] * 3 * power};
    for (double v : value.velocity)
        if (!std::isfinite(v))
            return false;
    for (double v : value.torque)
        if (!std::isfinite(v))
            return false;
    out = value;
    return true;
}
bool prepareLaunch(const BodyFrame &frame, const Links &links, const LinkSpecs &specs,
                   const LaunchInput &input, Launch &out) noexcept {
    LaunchImpulse impulse{};
    if (!prepareImpulse(input, impulse))
        return false;
    Launch value{};
    for (std::size_t i = 0; i < 14; i++) {
        const auto &segment = frame[i];
        for (double v : segment.start)
            if (!std::isfinite(v))
                return false;
        for (double v : segment.end)
            if (!std::isfinite(v))
                return false;
        const double x = segment.end[0] - segment.start[0], y = segment.end[1] - segment.start[1],
                     z = segment.end[2] - segment.start[2], len = std::hypot(x, y, z);
        if (!std::isfinite(segment.length) || std::abs(segment.length - len) > 1e-9 * len ||
            !std::isfinite(len) || len < 1e-5 || !std::isfinite(specs[i].radius) || specs[i].radius <= 0)
            return false;
        Quaternion q{};
        const double yn = y / len;
        if (yn < -.99999)
            q = {1, 0, 0, 0};
        else {
            const double qx = z / len, qz = -x / len, qw = 1 + yn, n = std::hypot(qx, qz, qw);
            if (!std::isfinite(n) || n <= 0)
                return false;
            q = {qx / n, 0, qz / n, qw / n};
        }
        auto &p = value.parts[i];
        for (int k = 0; k < 3; k++)
            p.body.center[k] = (segment.start[k] + segment.end[k]) / 2;
        p.body.orientation = q;
        p.radius =
            i == 3 ? specs[i].radius * input.scale : std::min(specs[i].radius * input.scale, len * .45);
        p.halfHeight = std::max(.005, len / 2 - p.radius);
        p.mass = (i < 2 ? 8 : 2) * input.mass;
        const auto name = specs[i].bone;
        p.angularDamping = name.size() >= 7 && name.substr(name.size() - 7) == "ForeArm" ? 4 : 2.5;
        if (!std::isfinite(p.radius) || p.radius <= 0 || !std::isfinite(p.halfHeight) ||
            !std::isfinite(p.mass))
            return false;
        for (double v : p.body.center)
            if (!std::isfinite(v))
                return false;
    }
    value.velocity = impulse.velocity;
    value.torque = impulse.torque;
    if (!prepareHinges(frame, links, specs, value.parts, input.heading, value.hinges))
        return false;
    out = value;
    return true;
}
} // namespace wild::physics
