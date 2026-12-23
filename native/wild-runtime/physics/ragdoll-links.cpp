#include "ragdoll.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <vector>

namespace wild::physics {
namespace {
motion::Matrix mul(const motion::Matrix &a, const motion::Matrix &b) {
    motion::Matrix o{};
    o.v.fill(0);
    for (int c = 0; c < 4; c++)
        for (int r = 0; r < 4; r++)
            for (int k = 0; k < 4; k++)
                o.v[c * 4 + r] += a.v[k * 4 + r] * b.v[c * 4 + k];
    return o;
}
std::string normalized(std::string name) {
    if (name.compare(0, 9, "mixamorig") == 0) {
        name.erase(0, 9);
        if (!name.empty() && (name[0] == ':' || name[0] == '_'))
            name.erase(0, 1);
    }
    return name;
}
} // namespace
Links bindLinks(const animation::MotionAsset &asset, const LinkSpecs &specs) {
    const auto &nodes = asset.rig.nodes();
    std::vector<motion::Matrix> world;
    world.reserve(nodes.size());
    std::unordered_map<std::string, std::size_t> names;
    std::size_t b = 0;
    for (std::size_t i = 0; i < nodes.size(); i++) {
        const auto &node = nodes[i];
        if (node.parent < -1 || (node.parent >= 0 && std::size_t(node.parent) >= i))
            throw std::runtime_error("Invalid ragdoll hierarchy");
        world.push_back(node.parent < 0 ? node.local : mul(world[node.parent], node.local));
        if (node.bone) {
            if (b >= asset.boneNames.size() || !names.emplace(normalized(asset.boneNames[b++]), i).second)
                throw std::runtime_error("Duplicate ragdoll bone");
        }
    }
    if (b != asset.boneNames.size())
        throw std::runtime_error("Bone count mismatch");
    if (!names.count("HeadTop_End") && names.count("Head_top"))
        names.emplace("HeadTop_End", names.at("Head_top"));
    Links result{};
    std::unordered_map<std::size_t, int> owners;
    for (std::size_t i = 0; i < specs.size(); i++) {
        auto a = names.find(std::string(specs[i].bone));
        if (a == names.end() || !owners.emplace(a->second, int(i)).second)
            throw std::runtime_error("Missing or duplicate ragdoll bone");
        result[i].bone = a->second;
        auto t = names.find(std::string(specs[i].tip));
        if (t != names.end()) {
            result[i].tip = t->second;
            result[i].virtualTip = false;
            continue;
        }
        const auto tip = std::string(specs[i].tip);
        std::string side;
        if (tip == "LeftToeBase")
            side = "Left";
        else if (tip == "RightToeBase")
            side = "Right";
        else
            throw std::runtime_error("Missing ragdoll tip");
        const auto f = names.find(side + "Foot"), sh = names.find(side + "Leg");
        if (f == names.end() || sh == names.end())
            throw std::runtime_error("Missing foot or shin");
        result[i].tip = f->second;
        result[i].virtualTip = true;
        const auto &loc = nodes[f->second].local.v;
        const auto &m = world[f->second].v;
        const double d = std::max(.08, std::hypot(loc[12], loc[13], loc[14]) * .45), a0 = m[0], b0 = m[4],
                     c = m[8], e = m[1], f0 = m[5], g = m[9], h = m[2], i0 = m[6], j = m[10],
                     det = a0 * (f0 * j - g * i0) - b0 * (e * j - g * h) + c * (e * i0 - f0 * h);
        if (!std::isfinite(det) || std::abs(det) < 1e-12 || !std::isfinite(d))
            throw std::runtime_error("Invalid foot matrix");
        result[i].localTip = {(b0 * g - c * f0) * d / det, (c * e - a0 * g) * d / det,
                              (a0 * f0 - b0 * e) * d / det};
    }
    for (auto &link : result) {
        int p = nodes[link.bone].parent;
        while (p >= 0 && !owners.count(std::size_t(p)))
            p = nodes[p].parent;
        link.parent = p < 0 ? -1 : owners.at(std::size_t(p));
    }
    return result;
}
} // namespace wild::physics
