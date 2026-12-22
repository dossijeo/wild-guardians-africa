#pragma once
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <filesystem>
#include <memory>
#include <string>

// Called only under ResponseEffects' existing mutex. No I/O in the hot path.
class EffectsTrace {
    struct Row {
        uint64_t ns, sequence;
        size_t pending, bytes, batchLimit, byteLimit;
        const char *event;
    };
    static constexpr size_t capacity = 16384;
    std::unique_ptr<Row[]> rows_ = std::make_unique<Row[]>(capacity);
    size_t next_ = 0, count_ = 0, overwritten_ = 0;
    uint64_t (*clock_)();
    std::string path_;

  public:
    EffectsTrace(std::string path, uint64_t (*clock)()) : clock_(clock), path_(std::move(path)) {}
    void note(const char *event, uint64_t sequence, size_t pending, size_t bytes, size_t batchLimit,
              size_t byteLimit) noexcept {
        rows_[next_] = {clock_(), sequence, pending, bytes, batchLimit, byteLimit, event};
        next_ = (next_ + 1) % capacity;
        if (count_ < capacity)
            ++count_;
        else
            ++overwritten_;
    }
    bool write() const {
#ifdef _WIN32
        auto f = _wfopen(std::filesystem::u8path(path_).c_str(), L"wbx");
#else
        auto f = std::fopen(path_.c_str(), "wbx");
#endif
        if (!f)
            return false;
        bool ok =
            std::fputs("end_ns,event,sequence,pending,bytes,batch_limit,byte_limit,overwritten\n", f) >= 0;
        for (size_t i = 0; ok && i < count_; ++i) {
            const auto &r = rows_[(next_ + capacity - count_ + i) % capacity];
            ok = std::fprintf(f, "%llu,%s,%llu,%zu,%zu,%zu,%zu,%zu\n", static_cast<unsigned long long>(r.ns),
                              r.event, static_cast<unsigned long long>(r.sequence), r.pending, r.bytes,
                              r.batchLimit, r.byteLimit, overwritten_) >= 0;
        }
        if (std::fclose(f) != 0)
            ok = false;
        return ok;
    }
};
