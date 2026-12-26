#pragma once
#include <iterator>
#include <string>
namespace wild::webgpu {
inline constexpr const char *actorNames[] = {"youngMale", "youngFemale", "olderMale", "olderFemale",
                                             "buffalo",   "hyena",       "lion",      "rhino",
                                             "warthog",   "guardian"};
inline int actorIndex(const std::string &model) {
    for (int i = 0; i < int(std::size(actorNames)); i++)
        if (model == actorNames[i])
            return i;
    return -1;
}
inline constexpr int guardianId = 9;
inline bool isAnimal(int id) { return id >= 4 && id < guardianId; }
} // namespace wild::webgpu
