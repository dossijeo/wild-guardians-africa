#pragma once
#include "actor-assets.h"
#include <cmath>
#include <cstring>

namespace wild::acting {
// The atlas has overlapping projections for the helix and the hair
// immediately behind it. Separate the rim from the scalp during upload.
// Preserve all positions, normals, joints, indices, deltas and materials.
inline bool separateEarUV(const ActorPackage &asset, ActorUpload &upload, std::vector<uint8_t> &scratch) {
    constexpr size_t stride = 60, head = 17;
    if (asset.meshes.size() <= head || upload.vertices.slices.size() <= head)
        return false;
    const auto &m = asset.meshes[head];
    auto &slice = upload.vertices.slices[head];
    if (m.channel != "Mesh0001_2" || m.vertices != 2734 || m.indices != 11265 ||
        m.material >= asset.materials.size() || !slice.data || slice.length != m.vertices * stride)
        return false;
    auto a = asset.materials[m.material].albedo;
    if (a < 0 || size_t(a) >= upload.images.size())
        return false;
    const auto &im = upload.images[a];
    if (!im.pixels || im.width != 2048 || im.height != 2048)
        return false;
    auto uv = [&](size_t i) {
        std::array<float, 2> v;
        std::memcpy(v.data(), slice.data + i * stride + 24, sizeof v);
        return std::array<float, 2>{v[0] * 2048, v[1] * 2048};
    };
    // Let a new head unwrap or a repainted atlas take precedence.
    auto spot = [&](size_t i, float x, float y) {
        auto t = uv(i);
        return std::abs(t[0] - x) < .1f && std::abs(t[1] - y) < .1f &&
               im.pixels[4 * (size_t(t[1]) * 2048 + size_t(t[0]))] < 40;
    };
    if (!spot(1645, 174.4f, 932.7f) || !spot(805, 760.3f, 999.f) || !spot(856, 786.3f, 1071.6f))
        return false;
    scratch.assign(slice.data, slice.data + slice.length);
    auto place = [&](size_t i, float u, float v) {
        float t[]{u / 2048, v / 2048};
        std::memcpy(scratch.data() + i * stride + 24, t, sizeof t);
    };
    // Per-corner atlas fit for the two outer rims. Keep the inner
    // concha and antihelix on the original UVs instead of scaling a
    // whole region down into a small uniform area of skin.
    struct Corner {
        uint16_t vertex;
        float u, v;
    };
    constexpr Corner rim[]{
        {550, 229.00000f, 959.00000f},   {563, 215.00000f, 957.00000f},   {572, 766.00000f, 1032.00000f},
        {574, 768.13257f, 1032.21802f},  {577, 768.00000f, 1036.00000f},  {579, 752.00000f, 1035.00000f},
        {581, 751.78894f, 1018.09998f},  {805, 763.00000f, 1007.00000f},  {807, 766.00000f, 1007.00000f},
        {810, 774.00000f, 1015.00000f},  {814, 779.00000f, 1046.00000f},  {815, 778.94775f, 1045.90869f},
        {816, 779.00000f, 1051.00000f},  {819, 769.00000f, 1036.00000f},  {820, 766.37036f, 1009.24097f},
        {821, 746.00000f, 1030.00000f},  {822, 762.92035f, 1005.82458f},  {828, 749.00000f, 1017.00000f},
        {829, 747.97113f, 1014.44019f},  {831, 747.00000f, 1017.00000f},  {840, 752.51392f, 1033.99951f},
        {856, 778.00000f, 1068.00000f},  {860, 779.00000f, 1103.00000f},  {863, 778.00000f, 1069.00000f},
        {1206, 726.00000f, 1016.00000f}, {1208, 727.00000f, 1016.00000f}, {1645, 182.42201f, 941.74316f},
        {2492, 181.00000f, 939.00000f},  {2494, 182.00000f, 939.00000f},  {2497, 179.03360f, 945.43176f},
        {2499, 182.00000f, 938.00000f},
    };
    for (auto c : rim)
        place(c.vertex, c.u, c.v);
    // A soft recess under the left fold, using the existing linear
    // vertex colour. Match both sides of split seams. Preserve alpha.
    struct Fold {
        uint16_t vertex;
        uint8_t shade;
    };
    constexpr Fold fold[]{
        {90, 210},   {487, 224},  {488, 228},  {489, 228},  {572, 172},  {573, 172},  {581, 194},
        {582, 194},  {583, 208},  {835, 184},  {836, 186},  {837, 186},  {845, 194},  {846, 194},
        {850, 209},  {1200, 204}, {1201, 204}, {1202, 204}, {1204, 222}, {1215, 226}, {1216, 226},
        {1217, 228}, {1219, 232}, {1226, 225}, {1227, 225}, {1239, 212}, {1240, 212}, {1242, 212},
    };
    for (auto f : fold) {
        auto *rgb = scratch.data() + f.vertex * stride + 56;
        if (rgb[0] != 255 || rgb[1] != 255 || rgb[2] != 255)
            return false;
        rgb[0] = rgb[1] = rgb[2] = f.shade;
    }
    // The scalp side of each seam must stay on the dark side of the atlas.
    for (int i : {52, 59, 403, 404, 419, 420, 1607, 1608, 2203, 2204, 2205, 2206, 2207, 2209, 2467}) {
        auto t = uv(i);
        place(i, t[0], 920 + .15f * (t[1] - 940));
    }
    for (int i : {471, 473, 754, 760, 765, 768, 776, 777, 1171, 1172, 1173, 1175, 1176, 1178, 1730, 1732}) {
        auto t = uv(i);
        if (t[1] > 1020)
            place(i, 801 + .2f * (t[0] - 770), t[1]);
        else
            place(i, t[0], 992);
    }
    slice.data = scratch.data();
    return true;
}
} // namespace wild::acting
