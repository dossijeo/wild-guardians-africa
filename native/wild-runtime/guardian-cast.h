#pragma once
#include "acting-beat.h"
#include "actor-assets.h"
namespace wild::acting {
namespace casting {
using V = GuardianRig::Vec;
using R = GuardianRig;
struct Shift {
    float lean, pitch, palm;
};
inline Shift timing(std::string_view clip, float t) noexcept {
    // Soften and retime the single existing bow. Palm roll follows the
    // effect rather than changing the reach of either hand.
    if (clip == "Spell_Grow") {
        float rise = beat(t, .28f, .86f, .91f, 1.52f);
        return {-.043f * rise, .054f * beat(t, .14f, .37f, .45f, .76f) - .185f * rise,
                .085f * beat(t, .35f, .86f, .99f, 1.44f)};
    }
    if (clip == "Spell_Multiply") {
        float open = beat(t, .17f, .68f, .71f, 1.19f);
        return {-.029f * open, .068f * beat(t, .84f, 1.04f, 1.08f, 1.40f) - .117f * open,
                .092f * beat(t, .28f, .64f, .78f, 1.34f)};
    }
    if (clip == "Spell_Shield") {
        float brace = beat(t, .24f, .72f, .81f, 1.17f);
        return {-.016f * brace, -.065f * brace - .046f * beat(t, .78f, 1.02f, 1.08f, 1.46f),
                .073f * beat(t, .27f, .58f, .91f, 1.36f)};
    }
    if (clip == "Spell_Attack") {
        float release = beat(t, .05f, .52f, .61f, 1.42f);
        return {-.026f * release, -.102f * release + .041f * beat(t, .06f, .19f, .24f, .41f),
                .19f * beat(t, 0, .063f, .068f, .145f) + .048f * beat(t, .02f, .14f, .38f, 1.08f)};
    }
    return {};
}
struct Rotation {
    V at, axis;
    float s, c;
    Rotation(V pivot, V direction, float angle)
        : at(pivot), axis(R::unit(direction)), s(std::sin(angle)), c(std::cos(angle)) {}
    void apply(float *matrix) const noexcept {
        if (R::dot(axis, axis) < .5f || s == 0)
            return;
        for (int i = 0; i < 4; i++) {
            auto p = matrix + 4 * i;
            V v{p[0], p[1], p[2]};
            if (i == 3)
                v = R::sub(v, at);
            auto cross = R::cross(axis, v);
            float along = R::dot(axis, v) * (1 - c);
            for (int j = 0; j < 3; j++)
                p[j] = v[j] * c + cross[j] * s + axis[j] * along + (i == 3 ? at[j] : 0.f);
        }
    }
};
inline void shape(float *frame, const std::array<float, 6> &emit, Shift shift) noexcept {
    auto joint = [&](int i) { return frame + i * 16; };
    auto at = [&](int i, V p) { return R::transform(joint(i), p, 1); };
    if (shift.pitch || shift.lean) {
        // The shoulder line stays fixed. The mantle follows the torso
        // and the eyes and feathers follow the neck as rigid subtrees.
        V axis = R::transform(joint(1), {1, 0, 0}, 0);
        Rotation lean(at(1, {0, .1f, 0}), axis, shift.lean);
        lean.apply(joint(1));
        for (int i = 21; i < 37; i++)
            lean.apply(joint(i));
        V neck = at(2, {0, .13f, 0});
        Rotation nod(neck, axis, shift.pitch - shift.lean);
        for (int i = 2; i <= 12; i++) {
            nod.apply(joint(i));
            lean.apply(joint(i));
        }
    }
    if (shift.palm)
        for (int side = 0; side < 2; side++) {
            int i = side ? 20 : 16;
            V wrist = at(i, {side ? .215f : -.215f, -.075f, .040f});
            V source{emit[3 * side], emit[3 * side + 1], emit[3 * side + 2]};
            Rotation roll(wrist, R::sub(source, wrist), side ? -shift.palm : shift.palm);
            roll.apply(joint(i));
        }
}
// Lead the bow with a short downward glance. As the spell rises,
// release the eyes before the head. Angles are local to the posed skull.
inline float eyePitch(std::string_view clip, float t) noexcept {
    if (clip == "Spell_Grow")
        return .073f * beat(t, .05f, .22f, .42f, .70f) - .042f * beat(t, .57f, .80f, .89f, 1.18f);
    if (clip == "Spell_Multiply")
        return .067f * beat(t, .09f, .28f, .40f, .63f) + .043f * beat(t, .78f, .99f, 1.11f, 1.42f);
    if (clip == "Spell_Shield")
        return .070f * beat(t, .08f, .28f, .40f, .65f) - .035f * beat(t, .65f, .81f, .91f, 1.15f);
    if (clip == "Spell_Attack")
        return .069f * beat(t, 0, .085f, .23f, .45f);
    return 0;
}
inline void look(float *frame, float pitch) noexcept {
    if (!pitch) return;
    const auto axis = R::transform(frame + 32, {1, 0, 0}, 0);
    for (int j : {3, 4}) {
        auto *eye = frame + j * 16;
        const V pivot = j == 3 ? V{-.067f, .27f, .055f} : V{.052f, .286f, .055f};
        Rotation(R::transform(eye, pivot, 1), axis, pitch).apply(eye);
    }
}
// Bind origins from guardian-tracks.json. Only delay the added pitch,
// keeping each tip attached to its already animated feather.
inline bool featherChain(const ActorClip &clip) noexcept {
    if (clip.bones.size() != 37) return false;
    constexpr const char *names[]{"Feather00", "Feather00Tip", "Feather01", "Feather01Tip",
                                  "Feather02", "Feather02Tip", "Feather03", "Feather03Tip"};
    for (size_t j = 0; j < 8; ++j)
        if (clip.bones[5+j] != names[j]) return false;
    return true;
}
inline void followPitch(float *frame, float inner, float outer) noexcept {
    constexpr V bind[]{{-.20117150f, .24792451f, -.03418000f}, {-.16064450f, .13317874f, .00952150f},
                       {.16626000f, .17004424f, .00830100f}, {.17871100f, .29260248f, -.01879850f}};
    const V axis = R::transform(frame + 16, {1, 0, 0}, 0);
    for (int j = 0; j < 4; ++j) {
        const float delta = (j == 0 || j == 3) ? outer : inner;
        if (delta == 0) continue;
        auto *tip = frame + (6 + 2*j)*16;
        Rotation(R::transform(tip, bind[j], 1), axis, delta).apply(tip);
    }
}
inline size_t prepare(const ActorPackage &asset, ActorUpload &upload, std::vector<float> &scratch) {
    if ((asset.clips.size() != 5 &&
         (asset.clips.size() != 6 || asset.clips.back().name != "Spell_Awakening")) ||
        upload.matrices.slices.size() < asset.clips.size() || !asset.pointing)
        return 0;
    constexpr size_t stride = 37 * 16, size = 66 * stride;
    size_t slots[4]{}, count = 0;
    for (size_t i = 0; i < 5; i++) {
        const auto &c = asset.clips[i];
        if (c.name == "Tutorial_Idle")
            continue;
        if ((c.name != "Spell_Shield" && c.name != "Spell_Grow" && c.name != "Spell_Multiply" &&
             c.name != "Spell_Attack") ||
            count >= 4 || c.frames != 66 || c.layers != 1 || c.emit.size() != 66 || c.times.size() != 66 ||
            c.bones.size() != 37 || c.bones[1] != "Torso" || c.bones[2] != "Head" ||
            c.bones[13] != "ShoulderL" || c.bones[17] != "ShoulderR" || c.bones[16] != "HandL" ||
            c.bones[20] != "HandR" || upload.matrices.slices[i].length != size * sizeof(float) ||
            !upload.matrices.slices[i].data)
            return 0;
        for (size_t j = 0; j < count; ++j)
            if (asset.clips[slots[j]].name == c.name)
                return 0;
        slots[count++] = i;
    }
    if (count != 4)
        return 0;
    scratch.resize(4 * size);
    for (size_t i = 0; i < 4; i++) {
        auto &slice = upload.matrices.slices[slots[i]];
        const auto &c = asset.clips[slots[i]];
        float *dst = scratch.data() + i * size;
        std::memcpy(dst, slice.data, slice.length);
        const bool feathers = featherChain(c);
        float previous = 0, older = 0;
        const bool eyes = c.bones[3] == "EyeL" && c.bones[4] == "EyeR";
        for (size_t k = 0; k < c.frames; k++) {
            const float t = float(c.times[k]);
            const Shift shift = timing(c.name, t);
            shape(dst + k * stride, c.emit[k], shift);
            // One key of lag inside, two outside. Never touch the boundary poses.
            if (feathers && k && k + 1 < c.frames && (previous != shift.pitch || older != shift.pitch))
                followPitch(dst + k * stride, previous - shift.pitch, older - shift.pitch);
            older = previous;
            previous = shift.pitch;
            if (eyes) look(dst + k * stride, eyePitch(c.name, t));
        }
        slice.data = reinterpret_cast<const uint8_t *>(dst);
    }
    return count;
}
} // namespace casting
} // namespace wild::acting
