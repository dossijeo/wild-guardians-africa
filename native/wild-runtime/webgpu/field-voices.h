#pragma once
#include "../field-audio-dispatch.h"
#include <cstring>
#include <vector>

namespace wild::webgpu {
// One compact batch per confirmed reply with field events. Strings and task
// identity stay in WASM. The browser only needs an opaque voice group, an
// asset index (negative to stop the group) and the attenuated gain.
class FieldVoices {
    wild::field::Tasks tasks;
    uint64_t generation = 0;
    bool paused = false;
    std::vector<uint32_t> words;

    void emit(uint64_t group, int index, float factor = 0) {
        const float gain = index < 0 ? 0 : wild::field::sounds[index].gain * factor;
        uint32_t bits;
        static_assert(sizeof(bits) == sizeof(gain));
        std::memcpy(&bits, &gain, sizeof(bits));
        words.push_back(uint32_t(group));
        words.push_back(uint32_t(index));
        words.push_back(bits);
    }

  public:
    const uint32_t *update(unsigned action, const uint8_t *input, size_t size, double x, double z) {
        words.clear();
        words.push_back(0);
        if (action == 3) {
            tasks.clear();
            paused = false;
        } else if (action == 1 || action == 2) {
            const bool next = action == 1;
            if (next != paused) {
                paused = next;
                if (paused)
                    wild::field::suspend(tasks, generation);
                else
                    for (const auto &item : tasks)
                        if (item.second.family == 'w')
                            emit(item.second.gen, 0, item.second.canAttenuation);
            }
        } else if (action == 0 && size && size <= 1024 * 1024) {
            const auto lists = nlohmann::json::parse(input, input + size, nullptr, false);
            if (!lists.is_array())
                return nullptr;
            for (const auto &list : lists) {
                dispatchFieldAudio(list, x, z, [&](const auto &kind, const auto &worker, const auto &task,
                                                  const auto &target, float factor) {
                    const auto change = wild::field::accept(tasks, generation, paused, kind, worker, task,
                                                            target, factor);
                    if (change.retired)
                        emit(change.retired, -1);
                    if (change.sound >= 0)
                        emit(change.entry->gen, change.sound, factor);
                });
            }
        } else
            return nullptr;
        words[0] = uint32_t((words.size() - 1) / 3);
        return words.data();
    }
};
} // namespace wild::webgpu
