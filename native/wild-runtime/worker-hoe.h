#pragma once
#include "worker-hoe-phase.h"
#include "worker-tools.h"
namespace wild::acting::repair {
using namespace grip;
struct Handle {
    // Paired grips in fits order, front (left) hand then rear (right).
    float across, depth, curl, knuckle, poleY, poleZ, hinge, sleeve, tip, bend, tx, ty, tz;
};
// Both palms mirror the young farmer's orientation in shaft space.
// Depth, thumb opposition and finger joints follow each hand's proportions.
inline constexpr float gripYaw = 2.49032164f, gripPitch = -0.53172803f, gripRoll = -3.03627205f;
inline constexpr Handle profiles[] = {
    {0.03382220f, 0.06579031f, 1.22940755f, 0.00737215f, -.33258f, -.28039f, 0.08740266f, 0.4f,
     0.12805390f, 1.61227798f, 0.01995122f, 0.00831224f, -0.01899963f},
    {0.04998049f, 0.05500000f, 1.07973456f, 0.01850419f, -.101276f, .010486f, 0.08829445f, -0.22f,
     0.12844960f, 1.40586293f, 0.01996780f, -0.02004609f, -0.01022378f},
    {0.03520386f, 0.08462434f, 0.80582875f, 0.00639644f, -0.35f, -0.28f, 0.10584848f, 1.04f,
     0.13441551f, 1.17076552f, 0.02382347f, 0.00641589f, -0.03202694f},
    {0.04644506f, 0.10682601f, 0.63767737f, -0.00957472f, -0.11f, -0.073f, 0.10800000f, -0.26f,
     0.13871890f, 1.97507143f, 0.01567273f, -0.01247375f, 0.00315109f},
    {0.04515827f, 0.05500000f, 1.55069828f, 0.00137482f, -.3026f, -.23515f, 0.07660454f, 0.26f,
     0.12880230f, 1.86524093f, -0.00327433f, -0.00067938f, -0.00091371f},
    {0.04457834f, 0.09564562f, 0.60655528f, 0.00260539f, .195214f, -.095187f, 0.08396614f, -0.28f,
     0.13072860f, 1.19647551f, -0.00296229f, -0.01205665f, 0.00065014f},
    {0.03761997f, 0.07788359f, 1.20176446f, -0.00001298f, -0.22f, -0.14f, 0.10071128f, 0.78f,
     0.11814450f, 1.45219243f, 0.01549829f, -0.00080573f, -0.00344781f},
    {0.05421169f, 0.07978068f, 1.16137147f, 0.00000000f, 0.079f, -0.085f, 0.09320835f, 0.12f,
     0.11738180f, 1.47133660f, 0.02850153f, -0.00314578f, 0.00151991f},
};
static_assert(std::size(profiles) == 2 * std::size(fits));
// Calibrated against the sleeve volume. The front palm is reflected in
// a longitudinal plane through the handle, turned to clear the apron.
// Rotation around the handle preserves all three axial projections.
struct Sleeve {
    float x, y, z, forearmRoll, around;
    V rear;
};
inline constexpr Sleeve sleeves[] = {
    {.038f, .02968f, .00183f, 0.31922420f, -0.30416200f, {-.008888f, .000538f, .013616f}},
    {-0.00097950f, 0.02870760f, 0.03154970f, 0.17494900f, -0.28240250f, {-.030f,-.016f,.013f}},
    {.00505f, -.00614f, .05088f, -0.39f, -0.54834430f, {-.038763f, .027029f, .050591f}},
    {0.03804880f, 0.04178350f, 0.01865110f, 0.00008740f, -0.11828830f, {.015f,.032f,.029f}},
};
static_assert(std::size(sleeves) == std::size(fits));
inline bool setArm(float *row, const float *rest, const Arm &arm, const Handle &g, bool right, float height,
                   unsigned profile) {
    const float sign = right ? 1.f : -1.f;
    float shaft[16];
    std::memcpy(shaft, row + 28 * 16, 64);
    for (int j : {0, 1, 2, 8, 9, 10})
        shaft[j] = -shaft[j];
    const auto &sleeve = sleeves[profile];
    if (!right)
        twist(shaft, col(shaft + 12), col(shaft + 4), sleeve.around);
    float yaw = gripYaw;
    auto upper = row + (right ? 14 : 9) * 16, lower = upper + 16, hand = lower + 16, fingers = hand + 16;
    const V shoulder = point(upper, arm.shoulder), elbow = point(upper, arm.elbow),
            seam = point(lower, arm.elbow);
    const V a = elbow - shoulder, b = point(lower, arm.wrist) - seam;
    V d{sign * std::sin(yaw) * std::cos(gripPitch), std::sin(gripPitch), std::cos(yaw) * std::cos(gripPitch)};
    V x{sign * std::cos(yaw), 0, -std::sin(yaw)}, z = cross(d, x) * sign;
    V across = x * std::cos(gripRoll) + z * std::sin(gripRoll),
      thumb = z * std::cos(gripRoll) - x * std::sin(gripRoll);

    V wrist = point(shaft, V{0, height, 0} - across * g.across - d * g.depth);
    // Let the right clavicle follow the wider rear grip on shorter arms.
    V follow = right ? sleeve.rear : V{sleeve.x, sleeve.y, sleeve.z};
    V path = wrist - follow - shoulder;
    float length = std::sqrt(dot(path, path));
    if (!(length > .01f))
        return false;
    V n = path * (1.f / length);
    const float reach = std::sqrt(dot(a, a)) + std::sqrt(dot(b, b)) - .007f;
    // Let the shoulder follow the last part of the reach without a kink at full extension.
    float excess = length - reach;
    float advance = .5f * (excess + std::sqrt(excess * excess + .0001f));
    if (!(advance < .09f))
        return false;
    V origin = shoulder + follow + n * advance;
    length -= advance;
    float along = (dot(a, a) - dot(b, b) + length * length) / (2 * length);
    float radius = dot(a, a) - along * along;
    // Keep the elbow outside the rib cage and behind the shoulder-to-wrist line.
    V down{-sign, g.poleY, g.poleZ};
    V radial = down - n * dot(n, down);
    if (!(dot(radial, radial) > 1.e-6f && radius > 0))
        return false;
    V u = n * along + watering::unit(radial) * std::sqrt(radius);
    std::memcpy(hand, rest, 64);
    transform(hand, point(hand, arm.wrist), wrist, [&](V v) {
        V bind = watering::local(rest, v);
        if (!right)
            bind.x = -bind.x;
        V q = watering::local(rest + 16, axis(rest, bind));
        return axis(shaft, across * q.x - d * q.y + thumb * q.z);
    });
    std::memcpy(fingers, hand, 64);
    twist(fingers, wrist + axis(shaft, d * g.hinge + across * g.knuckle), axis(shaft, thumb), sign * g.curl);
    auto opposed = row + (right ? 26 : 21) * 16, tip = opposed + 16;
    std::memcpy(opposed, hand, 64);
    V offset = axis(shaft, across * g.tx + d * g.ty + thumb * g.tz);
    for (int j : {12, 13, 14})
        opposed[j] += j == 12 ? offset.x : j == 13 ? offset.y : offset.z;
    std::memcpy(tip, fingers, 64);
    V second =
        wrist + axis(shaft, across * g.knuckle + d * g.hinge +
                                (d * std::cos(g.curl) + across * std::sin(g.curl)) * (g.tip - g.hinge));
    twist(tip, second, axis(shaft, thumb), sign * g.bend);
    std::memcpy(lower, hand, 64);
    if (!swing(lower, wrist, wrist, axis(hand, arm.wrist - arm.elbow), n * length - u))
        return false;
    if (!right)
        twist(lower, wrist, n * length - u, sleeve.forearmRoll);
    std::memcpy(upper, lower, 64);
    if (!swing(upper, point(lower, arm.shoulder), origin, axis(lower, arm.elbow - arm.shoulder), u))
        return false;
    // Ease the sleeve into the raised arm.
    if (g.sleeve)
        twist(upper, origin, u, g.sleeve);
    float *clav = upper - 16;
    V old = point(clav, arm.shoulder);
    // A single shared shoulder pivot keeps the sleeve attached.
    if (dot(origin - shoulder, origin - shoulder) > .070f * .070f)
        return false;
    V from = axis(clav, arm.elbow - arm.shoulder);
    if (!swing(clav, old, origin, from, from * .72f + u * .28f))
        return false;
    // The front sleeve shares the shoulder cap with the clavicle.
    if (!right && profile == 2)
        twist(clav, origin, u, -.48f);
    return true;
}
struct Stroke {
    float angle, azimuth, x, z, pitch, yaw, gap, pivot, roll, sweep;
};
inline constexpr Stroke strokes[] = {
    {1.14255230f, 0.47206560f, -0.08273830f, 0.17022800f, 0.31238730f, -0.32150340f, 0.30864510f,
     0.50000000f, .008f, .09f},
    {1.06349700f, 0.43962200f, -0.12651190f, 0.17143690f, 0.30863550f, -0.26799070f, 0.34582550f,
     0.55500000f, -.042f, .02f},
    {1.07385060f, 0.42420980f, -0.10861330f, 0.17527600f, 0.37460600f, -0.19313930f, 0.29521440f,
     0.58500000f, .108f, .10f},
    {0.97865720f, 0.48794190f, -0.16679690f, 0.15382970f, 0.30446510f, -0.07374730f, 0.27500000f,
     0.60000000f, -.042f, 0.f},
};
static_assert(std::size(strokes) == std::size(fits));
inline V motion(float t) {
    // Blade clearance, pull and torso effort. Five strokes in the 3.8 s task.
    constexpr float knots[] = {0, .25f, .40f, .60f, .78f, .89f, 1};
    constexpr V keys[] = {{0, 0, 1},          {.009f, -.11f, .76f},  {.044f, -.185f, .27f},
                          {.117f, -.131f, 0}, {.102f, -.035f, .16f}, {.056f, -.004f, .57f},
                          {0, 0, 1}};
    int i = 0;
    while (i < 5 && t > knots[i + 1])
        ++i;
    float dt = knots[i + 1] - knots[i], x = (t - knots[i]) / dt;
    auto slope = [&](int k) {
        if (k == 0 || k == 6)
            return V{};
        auto a = (keys[k] - keys[k - 1]) * (1.f / (knots[k] - knots[k - 1]));
        auto b = (keys[k + 1] - keys[k]) * (1.f / (knots[k + 1] - knots[k]));
        auto tangent = [](float u, float v) { return u * v > 0 ? 2 * u * v / (u + v) : 0.f; };
        return V{tangent(a.x, b.x), tangent(a.y, b.y), tangent(a.z, b.z)};
    };
    return keys[i] + (keys[i + 1] - keys[i]) * (x * x * (3 - 2 * x)) +
           (slope(i) * (1 - x) - slope(i + 1) * x) * (dt * x * (1 - x));
}
inline bool sample(float *row, const float *rest, unsigned i, unsigned k, const float *squat) {
    const auto &s = strokes[i];
    // The original loop spans 69 intervals. Each strike lands on a sample.
    unsigned stroke;
    float phase = hoePhaseAtFrame(float(k), stroke);
    constexpr float accent[] = {.91f, 1.04f, 1.f, .83f, .955f};
    float force = accent[(stroke + i) % 5];
    V key = motion(phase);
    float height = key.x * force, travel = key.y * force;
    float body = motion(phase + .045f - std::floor(phase + .045f)).z;
    float theta = s.angle + .082f * height / .117f + travel * .22f, phi = s.azimuth + .045f * (1 - body);
    V X{std::cos(phi), 0, -std::sin(phi)}, front{std::sin(phi), 0, std::cos(phi)};
    V Y = front * (-std::sin(theta)) + V{0, std::cos(theta), 0};
    V Z = cross(X, Y);
    V rear{s.x - .008f + travel * .07f, -.025f + height + Y.y * 1.028f + Z.y * .151f,
           s.z + travel * .395f + .019f * (1 - body)};
    V center = rear - Y * .468f;
    float *tool = row + 28 * 16;
    float old[16];
    std::memcpy(old, tool, 64);
    for (int j = 0; j < 4; j++)
        transform(tool + 16 * j, col(old + 12), center, [&](V v) {
            V q = watering::local(old, v);
            return Y * q.y - X * q.x - Z * q.z;
        });
    // Turn the whole implement about the cutting edge before solving both grips.
    const auto contact = point(tool + 32, {0, -.55975f, .15555f});
    if (s.sweep != 0.f)
        for (int j = 0; j < 4; ++j)
            twist(tool + 16 * j, contact, {0, 1, 0}, s.sweep);
    V pivot{0, s.pivot, -.035f};
    for (int j = 1; j <= 17; j++) {
        float *joint = row + j * 16;
        float weight = j == 1 ? .55f : 1.f;
        twist(joint, pivot, {1, 0, 0}, weight * (s.pitch + .063f * body));
        twist(joint, pivot, {0, 1, 0}, weight * (s.yaw - .09f * body));
        twist(joint, pivot, {0, 0, 1}, s.roll * weight);
    }
    // Borrow flexion from the authored loaded stance with a short delay.
    float weight = .57f * motion(phase + .96f - std::floor(phase + .96f)).z;
    float drop = (squat[13] - row[13]) * weight;
    for (int bone = 0; bone < 18; ++bone)
        row[bone * 16 + 13] += drop;
    for (int bone : {18, 19, 23, 24})
        for (int c = 16 * bone; c < 16 * (bone + 1); ++c)
            row[c] += (squat[c] - row[c]) * weight;
    V neck = point(row + 3 * 16, (fits[i].left.shoulder + fits[i].right.shoulder) * .5f);
    for (int j = 4; j <= 7; ++j) {
        twist(row + j * 16, neck, {1, 0, 0}, .026f + .018f * body);
        twist(row + j * 16, neck, {0, 1, 0}, .25f + .14f * body);
    }
    for (unsigned side = 0; side < 2; ++side) {
        const auto &arm = side ? fits[i].right : fits[i].left;
        if (!setArm(row, rest, arm, profiles[2 * i + side], side, side ? .468f : .468f - s.gap, i))
            return false;
    }
    if (i == 0) {
        // Move upper waistcoat weights with the spine instead of the legs.
        std::memcpy(row + 4 * 16, row + 3 * 16, 64);
    }
    // Extend the wooden shaft only. Pin the bottom to the socket and
    // retain the collar at the rear hand and leave both blade pieces rigid.
    for (int c = 0; c < 3; c++) {
        tool[12 + c] += .0825f * tool[4 + c];
        tool[16 + 12 + c] += .068f * tool[4 + c];
        tool[4 + c] *= 1.15f;
    }
    return true;
}
// Three 5-bit selections in each existing USHORT. The ordinary and watering
// weights remain the same. Dig has four independent finger pivots because
// each planted boot moves as one piece in this particular clip.
inline void bindHoe(const ActorMesh &mesh, const grip::Fit &fit, watering::Binding &binding,
                    unsigned profile) {
    const auto rest = binding.restBasis.data();
    auto smooth = [](float x) {
        x = std::clamp(x, 0.f, 1.f);
        return x * x * (3 - 2 * x);
    };
    for (size_t n = 0; n < binding.bytes.size(); n += 60) {
        auto p = binding.bytes.data() + n;
        uint16_t ids[4];
        float wt[4];
        V v;
        std::memcpy(ids, p + 32, 8);
        std::memcpy(wt, p + 40, 16);
        std::memcpy(&v, p, 12);
        v = point(mesh.bind.data(), v);
        bool assigned[4]{};
        for (int k = 0; k < 4; k++) {
            if (assigned[k])
                continue;
            unsigned bone = ids[k] & 31, h = ids[k] >> 10;
            if (h == 21 || h == 22)
                h = 20;
            if (h == 26 || h == 27)
                h = 25;
            if (profile == 0) {
                // The neck shares the spine basis at release. Slots 2
                // and 4 each restore one thigh
                // influence on the vest as the worker returns to Plant.
                if (bone == 2 || bone == 4)
                    h = 3;
                if ((bone == 18 || bone == 23) && v.y > .64f && v.y < .92f && std::abs(v.x) < .17f)
                    h = bone == 18 ? 2 : 4;
            }
            unsigned packed = ids[k] | (h << 5);
            ids[k] = uint16_t(packed);
            if (!wt[k] || (h != 11 && h != 12 && h != 16 && h != 17))
                continue;
            bool right = h >= 16;
            auto &arm = right ? fit.right : fit.left;
            V delta = v - arm.wrist;
            if (!right)
                delta.x = -delta.x;
            V q = watering::local(rest + 16, axis(rest, delta));
            bool curled = h == 12 || h == 17;
            const auto &g = profiles[2 * profile + unsigned(right)];
            float t = curled ? smooth((-q.y - g.tip + .018f) / .036f)
                             : smooth((q.z + .65f * q.y + .038f) / .037f) * smooth((q.z - .013f) / .041f);
            if (t <= 0)
                continue;
            unsigned dst = (right ? 26u : 21u) + unsigned(curled);
            uint16_t code = uint16_t((packed & ~(31u << 5)) | (dst << 5));
            if (t >= 1) {
                ids[k] = code;
                continue;
            }
            int f = 0;
            while (f < 4 && wt[f] != 0)
                ++f;
            if (f == 4) {
                if (t > .5f)
                    ids[k] = code;
                continue;
            }
            ids[f] = code;
            assigned[f] = true;
            wt[f] = wt[k] * t;
            wt[k] -= wt[f];
        }
        std::memcpy(p + 32, ids, 8);
        std::memcpy(p + 40, wt, 16);
    }
}

// Build once into the existing 70 rows. Leave pre-repair packages and
// unknown tool layouts on their original animation.
inline bool prepare(std::string_view model, const ActorPackage &asset, ActorUpload &source,
                    watering::Binding &binding, std::vector<float> &storage) {
    if (!binding.bothHands || binding.index >= asset.meshes.size() || !storage.empty())
        return false;
    unsigned i = 0;
    while (i < std::size(fits) && fits[i].model != model)
        ++i;
    if (i == std::size(fits))
        return false;
    constexpr unsigned stride = 32 * 16;
    for (size_t n = 0; n < asset.clips.size() && n < source.matrices.slices.size(); ++n) {
        const auto &c = asset.clips[n];
        if (c.name != "Dig")
            continue;
        auto &slice = source.matrices.slices[n];
        if (c.frames != 70 || c.layers != 1 || !c.loop || std::abs(c.duration - 2.3) > .001 ||
            c.bones.size() != 28 || c.bones[9] != "mixamorigLeftArm" || c.bones[16] != "mixamorigRightHand" ||
            c.attachments.size() != 4 || c.attachments[0] != "Repair_Hoe_0" ||
            c.attachments[1] != "Repair_Hoe_1" || c.attachments[2] != "Repair_Hoe_2" ||
            c.attachments[3] != "Repair_Hoe_3" || !slice.data || slice.length != 70 * stride * sizeof(float))
            return false;
        std::array<float, stride> squat;
        std::memcpy(squat.data(), slice.data + 47 * stride * sizeof(float), sizeof squat);
        storage.resize(70 * stride);
        for (unsigned k = 0; k < 70; k++) {
            auto row = storage.data() + k * stride;
            std::memcpy(row, slice.data, stride * sizeof(float));
            if (!sample(row, binding.restBasis.data(), i, k, squat.data()))
                return false;
        }
        // The extra toe transforms must be duplicates across the planted pose.
        // Leave unfamiliar packages on their authored layout.
        std::array<float, stride> boot;
        std::memcpy(boot.data(), slice.data, sizeof boot);
        for (int foot : {20, 25})
            for (int j = 0; j < 32; j++)
                if (std::abs(boot[(foot + 1) * 16 + j] - boot[foot * 16 + j % 16]) > .00002f)
                    return false;
        bindHoe(asset.meshes[binding.index], fits[i], binding, i);
        slice.data = reinterpret_cast<const uint8_t *>(storage.data());
        return true;
    }
    return false;
}
} // namespace wild::acting::repair
