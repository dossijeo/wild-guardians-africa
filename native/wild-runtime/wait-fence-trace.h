#pragma once
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <filesystem>
#include <memory>
// CPU observations around wait; results are not GPU timestamps.
class WaitFenceTrace {
    struct Row {
        uint64_t end, waitBegin, waitEnd;
        size_t before, after;
    };
    static constexpr size_t capacity = 16384;
    std::unique_ptr<Row[]> rows = std::make_unique<Row[]>(capacity);
    size_t next = 0, count = 0, overwritten = 0;

  public:
    void push(uint64_t end, uint64_t begin, uint64_t finish, size_t before, size_t after) noexcept {
        if (end < finish || finish < begin || after > before)
            return;
        rows[next] = {end, begin, finish, before, after};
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
        auto f = _wfopen(std::filesystem::u8path(path).c_str(), L"wbx");
#else
        auto f = std::fopen(path, "wbx");
#endif
        if (!f)
            return false;
        bool ok = std::fputs("end_ns,wait_begin_ns,wait_end_ns,pending_before,pending_after,completed_"
                             "observed,overwritten\n",
                             f) >= 0;
        for (size_t i = 0; ok && i < count; ++i) {
            const auto &r = rows[(next + capacity - count + i) % capacity];
            ok = std::fprintf(f, "%llu,%llu,%llu,%zu,%zu,%zu,%zu\n", static_cast<unsigned long long>(r.end),
                              static_cast<unsigned long long>(r.waitBegin),
                              static_cast<unsigned long long>(r.waitEnd), r.before, r.after,
                              r.before - r.after, overwritten) >= 0;
        }
        if (std::fclose(f) != 0)
            ok = false;
        return ok;
    }
};
