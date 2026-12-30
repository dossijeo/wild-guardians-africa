#pragma once
#include "worker-grip.h"
namespace wild::acting {
namespace watering {
using namespace grip;
struct Hold {
    V direction, wrist, pole;
    float pitch, yaw, roll, hinge, curl;
};
// Bind positions measured in the handle frame. Same order as grip::fits.
inline constexpr Hold holds[] = {
    {{0.05563f, 0.58914f, 0.80611f},
     {-0.04208f, 0.21162f, -0.09071f},
     {-1.95442f, -1.00000f, -0.79226f},
     0.20819f,
     0.14391f,
     -1.21783f,
     0.07526f,
     1.52772f},
    {{-0.17363f, 0.50629f, 0.84470f},
     {-0.02518f, 0.21822f, -0.09950f},
     {-1.19784f, -1.00000f, -0.59369f},
     0.19477f,
     0.03459f,
     -1.08286f,
     0.08982f,
     1.83432f},
    {{-0.45904f, 0.11948f, 0.88035f},
     {0.02328f, 0.25215f, -0.10019f},
     {-2.67361f, -1.00000f, -1.43214f},
     0.57746f,
     0.53464f,
     -1.19917f,
     0.09099f,
     1.94822f},
    {{-0.06508f, 0.16472f, 0.98419f},
     {-0.03065f, 0.24477f, -0.09526f},
     {-0.67330f, -1.00000f, -1.87437f},
     0.61391f,
     0.15823f,
     -1.04929f,
     0.08482f,
     1.46433f},
};
static_assert(std::size(holds) == std::size(fits));
inline V unit(V v) { return v * (1.f / std::sqrt(dot(v, v))); }
inline V local(const float *h, V v) { return {dot(v, col(h)), dot(v, col(h + 4)), dot(v, col(h + 8))}; }
inline bool pour(float *row, const float *rest, const Arm &arm, const Hold &g, float t, float roll) {
    // Tilt around the top of the handle, then solve the two arm segments
    // back from the wrist to one common elbow on the two rigid segments.
    auto upper = row + 14 * 16, lower = upper + 16, hand = lower + 16, fingers = hand + 16, h = row + 33 * 16;
    V s = point(upper, arm.shoulder), e = point(upper, arm.elbow), f = point(lower, arm.elbow);
    V a = e - s, b = point(lower, arm.wrist) - f;
    const V pivot{0, .233f, -.016f};
    float frame[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1};
    twist(frame, pivot, {1, 0, 0}, -g.pitch * t);
    twist(frame, pivot, {0, 1, 0}, g.yaw * t);
    if (roll != 0.f)
        twist(frame, pivot, {0, 0, 1}, -roll * t);
    V w = point(h, point(frame, g.wrist));
    // The imported elbow estimates can differ by 42 mm. Keep the two
    // segment lengths and discard that offset when closing the chain.
    V delta = w - s;
    float length = std::sqrt(dot(delta, delta));
    if (!(length > .01f))
        return false;
    V n = delta * (1 / length);
    float along = (dot(a, a) - dot(b, b) + dot(delta, delta)) / (2 * length);
    float radius = dot(a, a) - along * along;
    if (!(radius >= -.0008f))
        return false;
    V radial = g.pole - n * dot(n, g.pole);
    if (!(dot(radial, radial) > 1.e-6f))
        return false;
    V u = n * along + unit(radial) * std::sqrt(std::max(0.f, radius));
    V d = unit(g.direction), x = unit(cross({0, 1, 0}, d)), z = cross(d, x);
    const auto world = [&](V v) { return axis(h, axis(frame, v)); };
    std::memcpy(hand, rest + 16 * 16, 64);
    transform(hand, point(hand, arm.wrist), w, [&](V v) {
        V q = local(rest + 33 * 16, v);
        return world(x * q.x - d * q.y + z * q.z);
    });
    twist(hand, w, world(d), g.roll);
    // Water originally applies the palm transform to both joints.
    // Reuse the terminal joint to flex around the knuckle line.
    std::memcpy(fingers, hand, 64);
    auto relative = [&](V v) { return axis(hand, local(rest + 16 * 16, axis(rest + 33 * 16, v))); };
    const V knuckle = relative({0, 0, 1});
    if (!(dot(knuckle, knuckle) > .95f))
        return false;
    twist(fingers, w + relative({0, -g.hinge, 0}), knuckle, g.curl);
    std::memcpy(lower, hand, 64);
    if (!swing(lower, w, w, axis(hand, arm.wrist - arm.elbow), delta - u))
        return false;
    std::memcpy(upper, lower, 64);
    return swing(upper, point(lower, arm.shoulder), s, axis(lower, arm.elbow - arm.shoulder), u);
}
// A few cuff vertices acquired thigh weights where the resting arms touch
// the skirt. The shared body needs the same correction in every clip.
// Work in the bind pose and keep the skirt side of the seam on the hip.
inline void sleeveWeights(uint8_t *p, const ActorMesh &mesh, const Fit &fit) noexcept {
    uint16_t ids[4];
    std::memcpy(ids, p + 32, 8);
    int fore = -1, leg = -1;
    for (int k = 0; k < 4; k++) {
        if (ids[k] == 10 || ids[k] == 15)
            fore = k;
        if (ids[k] == 18 || ids[k] == 23)
            leg = k;
    }
    if (fore < 0 || leg < 0 || ids[leg] != ids[fore] + 8)
        return;
    float w[4];
    std::memcpy(w, p + 40, 16);
    if (!(w[leg] > 0 && w[fore] > 0))
        return;
    V pos;
    std::memcpy(&pos, p, sizeof pos);
    const auto &arm = ids[fore] == 10 ? fit.left : fit.right;
    V d = arm.wrist - arm.elbow;
    V r = point(mesh.bind.data(), pos) - arm.elbow;
    r = r - d * std::clamp(dot(r, d) / dot(d, d), 0.f, 1.35f);
    float radius2 = dot(r, r);
    if (radius2 >= .116f * .116f)
        return;
    const auto ramp = [](float x) {
        x = std::clamp(x, 0.f, 1.f);
        return x * x * (3.f - 2.f * x);
    };
    float limit = ramp((std::sqrt(radius2) - .056f) / .060f);

    float move = std::max(0.f, w[leg] - limit);
    w[leg] -= move;
    w[fore] += move;
    std::memcpy(p + 40, w, 16);
}
// The flared cuffs extend past the forearm capsule. These boundaries were
// fitted in bind space to the connected sleeve below each underarm. Fade
// the correction near the shoulder where sleeve and bodice meet.
struct Cuff {
    float y, z, zz, yy, yz, offset, top, fade, bias, width;
};
inline constexpr Cuff cuffs[] = {
    {45.8f,-10.5f,-12.6f,-5.3f,-1.1f, 25.4f,.79f,.14f, 6,92},
    {48.5f, -6.9f, -7.4f,-19.f,4.5f, 23.4f,.85f,.11f,12,80},
    {40.0f,-17.1f,  -.6f,-5.1f,-8.f,-25.7f,.82f,.11f,36,80},
    {40.7f,-18.7f,-16.1f,-5.6f,-4.5f,-27.1f,.83f,.11f,36,80},
    {48.7f,-30.f,-27.9f,-9.1f,-5.3f,-10.f,.836f,.098f,28,66},
    {46.f,-26.f,-14.2f,-1.7f,-27.7f,-12.4f,.836f,.098f,28,66}
};
inline const Cuff *flared(const ActorMesh &mesh, const Fit &fit) noexcept {
    if (fit.model == "youngFemale" && mesh.name == "Mesh0_1" && mesh.vertices == 14689)
        return cuffs;
    if (fit.model == "olderFemale" && mesh.name == "Mesh0001" && mesh.vertices == 20833)
        return cuffs + 2;
    if (fit.model == "olderMale" && mesh.name == "Mesh0001" && mesh.vertices == 16169)
        return cuffs + 4;
    return nullptr;
}
inline void freeCuff(uint8_t *p, const ActorMesh &mesh, const Fit &fit, const Cuff *cut, const uint16_t *ids) {
    unsigned arms = 0, legs = 0;
    for (int k = 0; k < 4; ++k) {
        if (ids[k] == 11 || ids[k] == 12 || ids[k] == 16 || ids[k] == 17)
            return;
        arms += ids[k] == 9 || ids[k] == 10 || ids[k] == 14 || ids[k] == 15;
        legs += ids[k] == 18 || ids[k] == 23;
    }
    if (!arms || !legs)
        return;
    V pos;
    std::memcpy(&pos, p, sizeof pos);
    pos = point(mesh.bind.data(), pos);
    bool right = pos.x < 0;
    const auto &c = cut[right];
    const bool leftFold = cut == cuffs && !right;
    if (std::abs(pos.x) <= .05f || pos.y <= .60f || pos.y >= (leftFold ? .90f : c.top + .085f))
        return;
    float w[4];
    std::memcpy(w, p + 40, sizeof w);
    int upper = -1, fore = -1;
    unsigned arm = right ? 14 : 9;
    for (int k = 0; k < 4; ++k) {
        if (w[k] > 0 && ids[k] == arm) upper = k;
        if (w[k] > 0 && ids[k] == arm + 1) fore = k;
    }
    if (upper < 0 && fore < 0)
        return;
    auto ramp = [](float t) {
        t = std::clamp(t, 0.f, 1.f);
        return t * t * (3 - 2 * t);
    };
    float y = (pos.y - .74f) * 10, z = (pos.z - .04f) * 10;
    float edge = (std::abs(pos.x) - .16f) * 1000 + c.offset +
                 y * (c.y + c.yy * y + c.yz * z) + z * (c.z + c.zz * z);
    float proximity = (upper >= 0 ? w[upper] : 0) + (fore >= 0 ? w[fore] : 0);
    float fade = ramp((pos.y - c.top + .09f) / c.fade);
    // Soften the transition from the sash to the left sleeve at the shared fold.
    // Keep the sharp boundary at the open cuff, where the fabrics are separate.
    float band = 4.f;
    if (leftFold && upper >= 0)
        band += 19.f * ramp((pos.y - .765f) / .025f) * ramp((.855f - pos.y) / .04f);
    float amount = ((1 - fade) * ramp(.5f + edge / band) +
                    fade * ramp((edge + c.bias) / c.width) * ramp(proximity / .18f)) *
                   ramp((c.top + .085f - pos.y) / .085f);
    if (cut == cuffs + 4)
        amount *= ramp((std::abs(pos.x) - .158f) / .037f);
    // The upper edge of the young farmer's left sleeve meets her sash.
    // Transfer only the outer fold. Keep the shared underarm seam soft.
    float shoulder = 0;
    if (leftFold && upper >= 0) {
        const float fold = ramp((pos.x - .10f) / .08f) * ramp((pos.y - .70f) / .13f) *
                           ramp((.875f - pos.y) / .05f) * ramp(proximity / .26f);
        amount += (1 - amount) * fold;
        // The diagonal seam above the elbow follows the upper arm only.
        // Taper before the sash and leave the back panel on the torso.
        float front = ramp((pos.z - .035f) / .046f) * ramp((.139f - pos.z) / .019f);
        float seam = ramp((pos.x - .099f + .18f * (pos.y - .82f)) / .061f);
        float span = ramp((pos.y - .757f) / .045f) * ramp((.90f - pos.y) / .056f);
        shoulder = .975f * front * seam * span * ramp(proximity / .19f);
    }
    if (!amount && !shoulder)
        return;
    float move = 0;
    for (int k = 0; k < 4; ++k) {
        if (ids[k] != 18 && ids[k] != 23) continue;
        float delta = w[k] * amount;
        w[k] -= delta;
        move += delta;
        if (shoulder) {
            float lift = w[k] * shoulder;
            w[k] -= lift;
            w[upper] += lift;
        }
    }
    const auto &a = right ? fit.right : fit.left;
    float share = fore < 0 ? 0 : upper < 0 ? 1 : ramp((a.elbow.y + .045f - pos.y) / .102f);
    if (fore >= 0) w[fore] += move * share;
    if (upper >= 0) w[upper] += move * (1 - share);
    std::memcpy(p + 40, w, sizeof w);
}
// The centre of the vest folds flat when the thighs pull the front
// backwards and the swinging shoulders pull the back forwards.
// Reuse a torso lane. Leave hands, face and the outer sleeves alone.
inline void vest(uint8_t *p, const ActorMesh &mesh, uint16_t *ids) noexcept {
    V pos;
    std::memcpy(&pos, p, sizeof pos);
    pos = point(mesh.bind.data(), pos);
    const float x = std::abs(pos.x);
    if (x >= .169f || pos.y <= .696f || pos.y >= 1.015f)
        return;
    const auto ramp = [](float t) {
        t = std::clamp(t, 0.f, 1.f);
        return t * t * (3 - 2 * t);
    };
    float w[4];
    std::memcpy(w, p + 40, sizeof w);
    const auto core = [](int j) { return j == 0 || j == 18 || j == 23; };
    const auto arm = [](int j) { return j == 8 || j == 9 || j == 13 || j == 14; };
    int lane = -1, light = -1, count = 0;
    for (int k = 0; k < 4; ++k) {
        const int j = ids[k];
        if (core(j)) {
            ++count;
            if (light < 0 || w[k] < w[light])
                light = k;
        } else if (j == 1)
            lane = k;
        else if (!arm(j) && j != 2 && j != 3 && j != 10 && j != 15)
            return;
    }
    const float blend = .76f * ramp((pos.y - .696f) / .224f) * ramp((1.015f - pos.y) / .067f) *
                        ramp((.169f - x) / .12f);
    if (lane < 0 && blend > .11f && count >= 2)
        lane = light;
    if (lane >= 0) {
        const float back = .47f * ramp((pos.y - .79f) / .13f) * ramp((.14f - x) / .06f) *
                           ramp((.045f - pos.z) / .068f);
        for (int k = 0; k < 4; ++k) {
            if (k == lane)
                continue;
            const float delta = w[k] * blend * (core(ids[k]) ? 1.f : arm(ids[k]) ? back : 0.f);
            w[k] -= delta;
            w[lane] += delta;
        }
        ids[lane] = 1;
    }
    // The short diagonal fold below her left sleeve joins the sash.
    // Fade the remaining thigh pull on its inside edge.
    if (pos.x > .084f && pos.x < .125f && pos.y > .73f && pos.y < .82f &&
        pos.z > -.025f && pos.z < .06f) {
        int upper = -1, leg = -1;
        for (int k = 0; k < 4; ++k) {
            if (ids[k] == 9) upper = k;
            if (ids[k] == 18) leg = k;
        }
        if (upper >= 0 && leg >= 0) {
            const float edge = .17f * ramp((pos.y - .73f) / .05f) * ramp((.82f - pos.y) / .03f) *
                               ramp((x - .084f) / .024f) * ramp((.125f - x) / .015f) *
                               ramp((.06f - pos.z) / .027f) * ramp((pos.z + .025f) / .03f);
            const float move = std::min(w[leg], edge * ramp((.37f - w[upper]) / .2f));
            w[leg] -= move;
            w[upper] += move;
        }
    }
    std::memcpy(p + 40, w, sizeof w);
}
// Keep the rolled trouser legs independent below the shared inseam.
// Work on the same transient vertex copy as the hand and sleeve adjustments.
inline void trouserWeights(uint8_t *p, const ActorMesh &mesh, const uint16_t *ids) noexcept {
    V pos;
    std::memcpy(&pos, p, 12);
    pos = point(mesh.bind.data(), pos);
    if (pos.y < .20f || pos.y >= .39f)
        return;
    float weights[4], side[2]{};
    std::memcpy(weights, p + 40, 16);
    for (int k = 0; k < 4; ++k) {
        if (!weights[k])
            continue;
        if (ids[k] < 18 || ids[k] >= 28)
            return;
        side[ids[k] >= 23] += weights[k];
    }
    const bool own = pos.x < 0;
    const float limit = 3.2f * std::max(0.f, pos.y - .255f) +
                        4.5f * std::max(0.f, .05f - std::abs(pos.x));
    if (side[own] <= .5f || side[!own] <= limit)
        return;
    const float gain = (side[own] + side[!own] - limit) / side[own];
    const float fade = limit / side[!own];
    for (int k = 0; k < 4; ++k)
        weights[k] *= (ids[k] >= 23) == own ? gain : fade;
    std::memcpy(p + 40, weights, 16);
}
// Keep the shirt with the chest on deep bends. Fall off toward the
// knotted sash and underarms without moving the fingers or outer cuffs.
inline void waistcoat(uint8_t *p, const ActorMesh &mesh, uint16_t *ids) noexcept {
    V a;
    std::memcpy(&a, p, sizeof a);
    a = point(mesh.bind.data(), a);
    if (a.y <= .64f || a.y >= .91f || std::abs(a.x) >= .158f)
        return;
    auto smooth = [](float t) {
        t = std::clamp(t, 0.f, 1.f);
        return t * t * (3 - 2 * t);
    };
    float w[4];
    std::memcpy(w, p + 40, sizeof w);
    int hip = -1, spine = -1;
    for (int k = 0; k < 4; ++k) {
        if (w[k] && (ids[k] == 11 || ids[k] == 12 || ids[k] == 16 || ids[k] == 17))
            return;
        if (ids[k] == 0) hip = k;
        if (ids[k] == 1) spine = k;
    }
    const float lift = smooth((a.y - .64f) / .153f);
    const float t = lift * smooth((.158f - std::abs(a.x)) / .124f);
    for (int k = 0; k < 4; ++k) {
        if ((ids[k] != 18 && ids[k] != 23) || !w[k])
            continue;
        if (hip < 0 && spine < 0) {
            // The shirt collar has no free lane. Reuse its thigh slot.
            if (a.y > .78f && std::abs(a.x) < .11f) ids[k] = 1;
            continue;
        }
        const float delta = w[k] * t;
        const float upper = hip < 0 ? delta : spine < 0 ? 0.f : delta * lift;
        w[k] -= delta;
        if (spine >= 0) w[spine] += upper;
        if (hip >= 0) w[hip] += delta - upper;
    }
    std::memcpy(p + 40, w, sizeof w);
}
// The young man's placket is pulled by alternating thighs and clavicles.
// Anchor its centre to the spine and taper into the original shoulder rows.
inline bool shirtFront(uint8_t *p, const ActorMesh &mesh, uint16_t *ids) noexcept {
    V a;
    std::memcpy(&a, p, sizeof a);
    a = point(mesh.bind.data(), a);
    if (!(a.y > .85f && a.y < 1.086f && a.z > .018f && std::abs(a.x) < .14f)) return false;
    const auto unit = [](float x){ return std::clamp(x, 0.f, 1.f); };
    const float fade = unit((.14f-std::abs(a.x))/.09f)*unit((a.y-.85f)/.08f)*
                       unit((a.z-.018f)/.042f)*unit((1.086f-a.y)/.024f);
    // Keep the entire lower button on one bone. Only the upper panel bends.
    const float upper = unit((a.y-1.024f)/.065f);
    const float mid = .25f*unit((a.y-.965f)/.06f);
    float w[4], mix[28]{};
    std::memcpy(w,p+40,sizeof w);
    for (unsigned j=0;j<4;++j) {
        const auto id=ids[j];
        if (id>=28 || (id>=10 && id<=12) || (id>=15 && id<=17)) return false;
        const float kept=(1-fade)*w[j];
        const float shift=(id==9 || id==14 || id==18 || id==23) ? kept*.2f*unit(fade*4) : 0.f;
        mix[id]+=kept-shift;
        mix[1]+=shift;
    }
    mix[1]+=fade*(1-upper)*(1-mid);
    mix[2]+=fade*(1-upper)*mid;
    mix[5]+=fade*upper;
    float sum=0;
    for (unsigned j=0;j<4;++j) {
        auto *best=std::max_element(mix,mix+28);
        ids[j]=uint16_t(best-mix);
        w[j]=*best;
        sum+=w[j];
        *best=0;
    }
    for (auto &value:w) value/=sum;
    std::memcpy(p+40,w,sizeof w);
    return true;
}
struct Binding {
    std::vector<uint8_t> bytes;
    size_t index = SIZE_MAX;
    std::array<float, 32> restBasis{};
    bool bothHands = false;
    bool prepare(const ActorPackage &asset, ActorUpload &source, const float *rest, const Fit &fit,
                 const Hold &g) {
        for (size_t i = 0; i < asset.meshes.size() && i < source.vertices.slices.size(); ++i) {
            const auto &mesh = asset.meshes[i];
            if (!mesh.rigged || mesh.vertices < 10000)
                continue;
            auto &slice = source.vertices.slices[i];
            if (!slice.data || slice.length != 60ull * mesh.vertices)
                return false;
            bytes.assign(slice.data, slice.data + slice.length);
            const bool shirt = fit.model == "youngMale" && mesh.name == "Mesh0001_1" &&
                               mesh.vertices == 12502 && !asset.clips.empty() &&
                               asset.clips.front().bones.size() == 28 &&
                               asset.clips.front().bones[1] == "mixamorigSpine" &&
                               asset.clips.front().bones[2] == "mixamorigSpine1" &&
                               asset.clips.front().bones[3] == "mixamorigSpine2" &&
                               asset.clips.front().bones[4] == "mixamorigNeck" &&
                               asset.clips.front().bones[5] == "mixamorigHead" &&
                               asset.clips.front().bones[9] == "mixamorigLeftArm" &&
                               asset.clips.front().bones[14] == "mixamorigRightArm" &&
                               asset.clips.front().bones[18] == "mixamorigLeftUpLeg" &&
                               asset.clips.front().bones[23] == "mixamorigRightUpLeg";
            const bool trousers = fit.model == "olderMale" && mesh.name == "Mesh0001" &&
                                  mesh.vertices == 16169;
            const bool coat = trousers && !asset.clips.empty() && asset.clips.front().bones.size() == 28 &&
                              asset.clips.front().bones[0] == "mixamorigHips" &&
                              asset.clips.front().bones[1] == "mixamorigSpine" &&
                              asset.clips.front().bones[18] == "mixamorigLeftUpLeg" &&
                              asset.clips.front().bones[23] == "mixamorigRightUpLeg";
            const auto *cut = flared(mesh, fit);
            const bool panel = cut == cuffs && !asset.clips.empty() && asset.clips.front().bones.size() == 28 &&
                               asset.clips.front().bones[1] == "mixamorigSpine";
            size_t closed = 0, leftClosed = 0;
            for (size_t k = 0; k < bytes.size(); k += 60) {
                auto p = bytes.data() + k;
                uint16_t ids[4];
                std::memcpy(ids, p + 32, 8);
                sleeveWeights(p, mesh, fit);
                if (cut)
                    freeCuff(p, mesh, fit, cut, ids);
                if (panel)
                    vest(p, mesh, ids);
                if (shirt)
                    shirtFront(p, mesh, ids);
                if (trousers)
                    trouserWeights(p, mesh, ids);
                if (coat)
                    waistcoat(p, mesh, ids);
                unsigned first = 0;
                for (auto &id : ids) {
                    if (id >= 28)
                        return false;
                    if (id == 16 || id == 17)
                        first = 16;
                    if (id == 11 || id == 12)
                        first = 11;
                    id |= uint16_t(id << 10);
                }
                if (first) {
                    V v;
                    std::memcpy(&v, p, 12);
                    const bool left = first == 11;
                    const auto &arm = left ? fit.left : fit.right;
                    V delta = point(mesh.bind.data(), v) - arm.wrist;
                    if (left)
                        delta.x = -delta.x;
                    V q = local(rest + 33 * 16, axis(rest + 16 * 16, delta));
                    const float hinge = left ? (fit.model == "youngMale" ? .083f : .091f) : g.hinge;
                    float mix = std::clamp((-hinge - q.y + .026f) / .052f, 0.f, 1.f);
                    mix = mix * mix * (3 - 2 * mix);
                    // Taper into the thumb web, leaving the opposing thumb on the palm.
                    float web = std::clamp((q.z + .65f * q.y + .047f) / .041f, 0.f, 1.f);
                    mix *= 1 - web * web * (3 - 2 * web);
                    float weights[4];
                    std::memcpy(weights, p + 40, 16);
                    // Split only into an unused lane. Both halves keep the
                    // same ordinary joint, so other clips keep their weights.
                    bool split[4]{};
                    for (int lane = 0; lane < 4; lane++) {
                        if (split[lane])
                            continue;
                        unsigned bone = ids[lane] & 1023;
                        if ((bone != first && bone != first + 1) || !weights[lane])
                            continue;
                        ids[lane] = uint16_t(bone | ((mix > .5f ? first + 1 : first) << 10));
                        if (mix > .95f)
                            ++(left ? leftClosed : closed);
                        if (mix <= 0 || mix >= 1)
                            continue;
                        for (int free = 0; free < 4; free++)
                            if (weights[free] == 0) {
                                ids[lane] = uint16_t(bone | (first << 10));
                                ids[free] = uint16_t(bone | ((first + 1) << 10));
                                split[free] = true;
                                weights[free] = weights[lane] * mix;
                                weights[lane] -= weights[free];
                                break;
                            }
                    }
                    std::memcpy(p + 40, weights, 16);
                }
                std::memcpy(p + 32, ids, 8);
            }
            if (closed < 20)
                continue;
            bothHands = leftClosed >= 20;
            std::memcpy(restBasis.data(), rest + 16 * 16, 64);
            std::memcpy(restBasis.data() + 16, rest + 33 * 16, 64);
            index = i;
            slice.data = bytes.data();
            return true;
        }
        return false;
    }
};
} // namespace watering
inline bool waterElbow(std::string_view model, const ActorPackage &asset, ActorUpload &source,
                       std::vector<float> &storage, watering::Binding &binding) {
    using namespace grip;
    const auto fit =
        std::find_if(std::begin(fits), std::end(fits), [&](const auto &f) { return f.model == model; });
    if (fit == std::end(fits))
        return false;
    const auto &arm = fit->right;
    for (size_t i = 0; i < asset.clips.size() && i < source.matrices.slices.size(); i++) {
        const auto &clip = asset.clips[i];
        if (clip.name != "Water")
            continue;
        auto &slice = source.matrices.slices[i];
        constexpr unsigned stride = 34 * 16;
        if (clip.frames != 104 || clip.layers != 1 || clip.bones.size() != 28 ||
            clip.attachments.size() != 6 || clip.bones[14] != "mixamorigRightArm" ||
            clip.bones[15] != "mixamorigRightForeArm" || clip.bones[16] != "mixamorigRightHand" ||
            clip.bones[17] != "mixamorigRightHandMiddle4" || clip.attachments[2] != "Can_Nozzle_geometry_3" ||
            !slice.data || slice.length != 104 * stride * 4 || !storage.empty())
            return false;
        storage.resize(104 * stride);
        std::memcpy(storage.data(), slice.data, slice.length);
        const auto &hold = watering::holds[fit - std::begin(fits)];
        std::array<float, stride> rest;
        std::memcpy(rest.data(), slice.data, sizeof rest);
        // Clearance, pickup depth and angle around the spout in grip::fits order.
        struct Carry { float side, drop, yaw; };
        static constexpr Carry carry[] = {{.068f, .150f, .410f}, {.124f, .128f, .408f},
                                          {.096f, .150f, .246f}, {.039f, .150f, .114f}};
        static_assert(std::size(carry) == std::size(fits));
        const auto &path = carry[fit - std::begin(fits)];
        const bool older = model == "olderMale" || model == "olderFemale";
        auto high = hold;
        if (older) {
            high.pitch -= .30f;
            high.yaw -= model == "olderMale" ? .62f : .35f;
            high.pole = {-.70f, model == "olderMale" ? -1.f : -.44f, -1.80f};
        } else {
            high.yaw += model == "youngMale" ? .25f : -.35f;
        }
        for (unsigned k = 0; k < 104; ++k) {
            float *row = storage.data() + k * stride;
            const float tilt = row[33 * 16 + 6] / .647f;
            const float step = std::min(float(k), std::max(0.f, 102.f - k) * (16.f / 12.f));
            const float v = std::min(step / 16.f, 1.f);
            const float arc = path.yaw * v * v * (3.f - 2.f * v);
            // Turn all six parts together around the nozzle. Pickup and return
            // bracket the calibrated pour. Keys 16 through 90 preserve the outlet path.
            const V nozzle = col(row + 30 * 16 + 12);
            const float u = std::clamp((16.f - step) / 13.f, 0.f, 1.f);
            const float weight = u * u * (3.f - 2.f * u);
            const V offset = V{.34f * std::sin(arc) - path.side, -path.drop, .025f} * weight;
            for (unsigned j = 28; j < 34; ++j) {
                float *part = row + 16 * j;
                twist(part, nozzle, {0, 1, 0}, arc);
                part[12] += offset.x;
                part[13] += offset.y;
                part[14] += offset.z;
            }
            auto reach = high;
            const V low{-.20f, -1.f, -1.65f};
            reach.pole = high.pole + (low - high.pole) * weight;
            // The shorter reach keeps a fixed grasp as the forearm pours.
            const float gripPhase = older ? 1.f : tilt;
            if (!watering::pour(row, rest.data(), arm, reach, gripPhase, older ? -.48f : 0.f))
                return false;
        }
        if (!binding.prepare(asset, source, rest.data(), *fit, hold))
            return false;
        slice.data = reinterpret_cast<const uint8_t *>(storage.data());
        return true;
    }
    return false;
}
} // namespace wild::acting
