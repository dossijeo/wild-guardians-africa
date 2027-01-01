#include "recovery.h"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <limits>

namespace wild::animation {
namespace {
double smooth(double x) noexcept {
    x = std::max(0.0, std::min(1.0, x));
    return x * x * (3 - 2 * x);
}
bool slerp(const double *a, const double *b, double t, double *out) noexcept {
    double x[4], y[4], an = 0, bn = 0;
    for (int i = 0; i < 4; i++) {
        an += a[i] * a[i];
        bn += b[i] * b[i];
    }
    an = std::sqrt(an);
    bn = std::sqrt(bn);
    if (!(an > 0 && bn > 0) || !std::isfinite(an) || !std::isfinite(bn))
        return false;
    double dot = 0;
    for (int i = 0; i < 4; i++) {
        x[i] = a[i] / an;
        y[i] = b[i] / bn;
        dot += x[i] * y[i];
    }
    if (dot < 0) {
        dot = -dot;
        for (auto &v : y)
            v = -v;
    }
    dot = std::min(1.0, dot);
    double u = 1 - t, v = t;
    if (1 - dot * dot > std::numeric_limits<double>::epsilon()) {
        const double theta = std::acos(dot), s = std::sin(theta);
        u = std::sin((1 - t) * theta) / s;
        v = std::sin(t * theta) / s;
    }
    double n = 0;
    for (int i = 0; i < 4; i++) {
        out[i] = x[i] * u + y[i] * v;
        n += out[i] * out[i];
    }
    n = std::sqrt(n);
    if (!(n > 0) || !std::isfinite(n))
        return false;
    for (int i = 0; i < 4; i++)
        out[i] /= n;
    return true;
}
} // namespace
bool sampleRecovery(const RecoveryClip &recovery, double age, const motion::Transform *standing,
                    const motion::Transform *fallen, motion::Transform *out, std::size_t count,
                    RecoveryEntry path) noexcept {
    if (!standing || !fallen || !out || count != recovery.bones || recovery.hip >= count ||
        !std::isfinite(age) || age < 0 || !std::isfinite(recovery.duration) || recovery.duration <= 0 ||
        count > std::numeric_limits<std::size_t>::max() / sizeof(motion::Transform))
        return false;
    const auto bytes = count * sizeof(motion::Transform);
    auto range = [&](const void *p, std::uintptr_t &a, std::uintptr_t &b) {
        a = reinterpret_cast<std::uintptr_t>(p);
        if (bytes > std::numeric_limits<std::uintptr_t>::max() - a)
            return false;
        b = a + bytes;
        return true;
    };
    std::uintptr_t s, se, f, fe, o, oe;
    if (!range(standing, s, se) || !range(fallen, f, fe) || !range(out, o, oe))
        return false;
    if ((o < se && s < oe) || (o < fe && f < oe))
        return false;
    for (int k = 0; k < 3; k++)
        if (!std::isfinite(recovery.endHip[k]))
            return false;
    for (std::size_t i = 0; i < count; i++)
        for (int k = 0; k < 10; k++)
            if (!std::isfinite(standing[i].v[k]) || !std::isfinite(fallen[i].v[k]))
                return false;
    const double exit = path == RecoveryEntry::brace ? smooth((age - 3.2) / .85)
                                                      : smooth((age - .65 - 3.1) / .3);
    double entry = smooth(age / .65);
    double phase = (age - .65) / 3.1;
    if (path == RecoveryEntry::brace && age < 3.75) {
        // Guardian hits leave arbitrary orientations. Blend to a fixed folded
        // pose instead of rolling to the supine start. A fixed target keeps
        // each joint on one quaternion arc even across opposite headings.
        constexpr double gather = .95;
        entry = smooth(age / gather);
        // Load the folded legs before driving upwards. Run through the
        // standing keys at normal speed while transferring into Walking.
        const double u = std::max(0., age - gather) / (3.75 - gather);
        phase = .60 + .40 * u * u;
    }
    const double time = std::clamp(phase, 0., 1.) * recovery.duration;
    if (!recovery.clip.sample(time, standing, out, count))
        return false;
    for (int k = 0; k < 3; k++)
        out[recovery.hip].v[k] += standing[recovery.hip].v[k] - recovery.endHip[k];
    for (std::size_t i = 0; i < count; i++) {
        auto &dst = out[i].v;
        for (int k = 0; k < 3; k++) {
            dst[k] += (fallen[i].v[k] - dst[k]) * (1 - entry);
            dst[k] += (standing[i].v[k] - dst[k]) * exit;
            if (!std::isfinite(dst[k]))
                return false;
        }
        double q[4];
        if (entry < 1) {
            if (!slerp(dst.data() + 3, fallen[i].v.data() + 3, 1 - entry, q))
                return false;
        } else if (exit > 0) {
            if (!slerp(dst.data() + 3, standing[i].v.data() + 3, exit, q))
                return false;
        } else
            continue;
        for (int k = 0; k < 4; k++)
            dst[k + 3] = q[k];
    }
    return true;
}
} // namespace wild::animation
