#pragma once
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <filesystem>
#include <memory>

// Optional CPU observations, keyed by FrameTrace end_ns; no GPU timing implied.
class AcquireTrace {
    struct Row {
        uint64_t end, command, swapchain;
        unsigned scene, moving, departing;
    };
    static constexpr std::size_t capacity = 16384;
    std::unique_ptr<Row[]> rows = std::make_unique<Row[]>(capacity);
    std::size_t next = 0, count = 0, overwritten = 0;

  public:
    void push(uint64_t end, uint64_t start, uint64_t commandEnd, uint64_t waitEnd, unsigned scene,
              bool moving, bool departing) noexcept {
        if (commandEnd < start || waitEnd < commandEnd || end < waitEnd)
            return;
        rows[next] = {end,   commandEnd - start, waitEnd - commandEnd,
                      scene, unsigned(moving),   unsigned(departing)};
        next = (next + 1) % capacity;
        if (count < capacity)
            ++count;
        else
            ++overwritten;
    }
    bool write(const char *path) const {
        if (!path || !*path)
            return false;
#ifdef _WIN32
        std::FILE *f = _wfopen(std::filesystem::u8path(path).c_str(), L"wbx");
#else
        std::FILE *f = std::fopen(path, "wbx");
#endif
        if (!f)
            return false;
        bool ok =
            std::fputs(
                "end_ns,command_ns,swapchain_wait_ns,scene,journey_moving,journey_departing,overwritten\n",
                f) >= 0;
        for (std::size_t i = 0; ok && i < count; ++i) {
            const auto &r = rows[(next + capacity - count + i) % capacity];
            ok = std::fprintf(f, "%llu,%llu,%llu,%u,%u,%u,%zu\n", static_cast<unsigned long long>(r.end),
                              static_cast<unsigned long long>(r.command),
                              static_cast<unsigned long long>(r.swapchain), r.scene, r.moving, r.departing,
                              overwritten) >= 0;
        }
        if (std::fclose(f) != 0)
            ok = false;
        return ok;
    }
};
