#include "rise-cloth.h"
#include <cmath>
#include <stdexcept>
#include <unordered_set>

namespace wild::motion {
namespace {
bool clothName(const std::string &name) {
    auto s = name;
    if (s.compare(0, 9, "mixamorig") == 0) {
        s.erase(0, 9);
        if (!s.empty() && (s[0] == ':' || s[0] == '_'))
            s.erase(0, 1);
    }
    return s.size() >= 13 && s.compare(0, 10, "ClothRear_") == 0 && s[s.size() - 3] == '_' &&
           s[s.size() - 2] == '0' && s.back() >= '1' && s.back() <= '3';
}
} // namespace
ClothBinding bindCloth(const animation::MotionAsset &asset, const animation::SupportAsset &support) {
    const auto &nodes = asset.rig.nodes();
    const auto &joints = asset.rig.joints();
    if (asset.species.empty() || support.species != asset.species || support.jointCount != joints.size() ||
        asset.boneNames.size() != asset.rig.boneCount())
        throw std::runtime_error("Invalid cloth asset");
    ClothBinding result;
    std::vector<int> groupsAt(nodes.size(), -1);
    std::size_t bone = 0;
    std::unordered_set<std::string> names;
    for (std::size_t i = 0; i < nodes.size(); ++i) {
        const auto &node = nodes[i];
        if (node.parent < -1 || (node.parent >= 0 && static_cast<std::size_t>(node.parent) >= i))
            throw std::runtime_error("Invalid cloth hierarchy");
        if (!node.bone)
            continue;
        if (bone >= asset.boneNames.size() || asset.boneNames[bone].empty() ||
            !names.insert(asset.boneNames[bone]).second)
            throw std::runtime_error("Invalid cloth bone names");
        if (clothName(asset.boneNames[bone])) {
            groupsAt[i] = static_cast<int>(result.groups.size());
            result.groups.push_back({i, bone, {}});
        }
        ++bone;
    }
    if (bone != asset.boneNames.size())
        throw std::runtime_error("Invalid cloth bone count");
    for (const auto &joint : joints)
        if (joint.node >= nodes.size() || !nodes[joint.node].bone)
            throw std::runtime_error("Invalid cloth joint");
    for (std::size_t i = 0; i < support.ground.size(); ++i) {
        const auto &sample = support.ground[i];
        for (auto v : sample.position)
            if (!std::isfinite(v))
                throw std::runtime_error("Invalid cloth position");
        std::size_t best = 0;
        for (std::size_t k = 0; k < 4; ++k) {
            if (!std::isfinite(sample.weights[k]) || sample.weights[k] < 0 ||
                sample.joints[k] >= joints.size())
                throw std::runtime_error("Invalid cloth skin");
            if (sample.weights[k] > sample.weights[best])
                best = k;
        }
        if (!(sample.weights[best] > 0))
            throw std::runtime_error("Empty cloth weights");
        int current = static_cast<int>(joints[sample.joints[best]].node);
        bool belongs = false;
        while (current >= 0 && nodes[static_cast<std::size_t>(current)].bone) {
            const int group = groupsAt[static_cast<std::size_t>(current)];
            if (group >= 0) {
                result.groups[static_cast<std::size_t>(group)].samples.push_back(i);
                belongs = true;
            }
            current = nodes[static_cast<std::size_t>(current)].parent;
        }
        if (!belongs)
            result.body.push_back(i);
    }
    return result;
}
} // namespace wild::motion
