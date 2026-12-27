#pragma once
#include "worker-grip.h"

namespace wild::acting::field {
// The task bearing is already in actor-local +Z. Split the sightline between
// the authored head pose and the live eye cue. Never retarget a nearby plant.
enum class Task { sow, pour, gather, hoe };
inline void aim(float *row, const ActorPackage &asset, Task task, float weight, bool vest,
                grip::V target) {
    using namespace grip;
    if (weight <= 0)
        return;
    auto head = row + 5 * 16;
    const auto eye = point(head, {0, asset.eyeCentre[1], asset.eyeCentre[2]});
    const auto ray = target - eye;
    if (!(ray.z > .05f && ray.y < 0))
        return;
    const auto front = col(head + 8);
    const float yaw = std::atan2(front.x, front.z);
    const float pitch = std::asin(std::clamp(-front.y, -1.f, 1.f));
    const float down = std::atan2(-ray.y, std::hypot(ray.x, ray.z));
    // Preserve some of the authored nod on each hoe stroke.
    const float desired = task == Task::hoe ? .64f + .38f * (pitch - .48f) :
                          std::clamp(down - .28f, task == Task::gather ? .425f : .34f,
                                     task == Task::pour ? .59f : .65f);
    const float turn = weight * std::clamp(std::atan2(ray.x, ray.z) - yaw, -.19f, .19f);
    const float tilt = weight * std::clamp(desired - pitch, -.10f, .50f);
    const auto pivot = point(row + (vest ? 3 : 4) * 16, col(asset.neckPivot.data()));
    const V lateral{std::cos(yaw), 0, -std::sin(yaw)};
    // The older man's hoe palette remaps the neck lane to his vest.
    for (int j = vest ? 5 : 4; j <= 7; ++j) {
        const float share = j == 4 ? .45f : 1.f;
        twist(row + j * 16, pivot, lateral, share * tilt);
        twist(row + j * 16, pivot, {0, 1, 0}, share * turn);
    }
}
inline void prepare(const ActorPackage &asset, ActorUpload &upload, std::string_view model,
                    std::vector<float> &water, std::vector<float> &hoe, std::vector<float> &free,
                    std::vector<float> &harvest) {
    if (!asset.neckPivot[3] || asset.eyeCentre[1] < .8f || !harvest.empty() ||
        asset.clips.size() > upload.matrices.slices.size() || free.empty())
        return;
    for (size_t i = 0; i < asset.clips.size(); ++i) {
        const auto &c = asset.clips[i];
        auto &s = upload.matrices.slices[i];
        if (!s.data || c.layers != 1 || c.bones.size() != 28 || c.bones[4] != "mixamorigNeck" ||
            c.bones[5] != "mixamorigHead" || c.bones[6] != "mixamorigHeadTop_End" || c.bones[7] != "headfront")
            continue;
        Task task;
        unsigned frames, stride;
        if (c.name == "Water") { task = Task::pour; frames = 104; stride = 34; }
        else if (c.name == "Plant") { task = Task::sow; frames = 115; stride = 28; }
        else if (c.name == "Harvest") { task = Task::gather; frames = 109; stride = 28; }
        else if (c.name == "Dig") { task = Task::hoe; frames = 70; stride = 32; }
        else continue;
        if (c.frames != frames || 28 + c.attachments.size() != stride || s.length != frames * stride * 64)
            continue;
        float *data = nullptr;
        if (task == Task::gather && harvest.empty()) {
            harvest.resize(s.length / 4);
            std::memcpy(harvest.data(), s.data, s.length);
            data = harvest.data();
            s.data = reinterpret_cast<const uint8_t *>(data);
        } else {
            auto &buffer = task == Task::pour ? water : task == Task::hoe ? hoe : free;
            for (size_t n = 0; n + s.length / 4 <= buffer.size(); n += 28 * 16)
                if (reinterpret_cast<const uint8_t *>(buffer.data() + n) == s.data) {
                    data = buffer.data() + n;
                    break;
                }
        }
        if (!data) continue;
        grip::V target{0, task == Task::gather ? .36f : .22f, .9f};
        if (task == Task::hoe)
            target = grip::point(data + (6 * stride + 30) * 16, {0, -.55975f, .15555f});
        for (unsigned k = 0; k < frames; ++k) {
            auto ease = [](float t) {
                t = std::clamp(t, 0.f, 1.f);
                return t * t * (3 - 2 * t);
            };
            // Plant ends with the can already in hand. Match Water frame zero.
            const float entry = task == Task::pour ? .72f + .28f * ease(float(k) / 16.f) : ease(float(k) / 19.f);
            const float tail = ease(float(frames - 1 - k) / 16.f);
            const float exit = task == Task::sow ? .72f + .28f * tail : tail;
            aim(data + k * stride * 16, asset, task, task == Task::hoe ? 1.f : entry * exit,
                task == Task::hoe && model == "olderMale", target);
        }
    }
}
} // namespace wild::acting::field
