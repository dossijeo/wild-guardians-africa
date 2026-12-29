#pragma once
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <set>
#include <string>
#include <vector>

namespace wild::resource {
struct Region {
    std::streamoff start, length;
};

// One stream per reader. The library's filebuf handles read-ahead. Offsets
// visible to consumers are relative to the member, even for end-relative seeks.
class Slice final : public std::streambuf {
    std::ifstream file;
    std::streamoff start = 0, length = 0, cursor = 0;
    using Offset = std::streamoff;

    int_type underflow() override {
        return cursor < length ? file.rdbuf()->sgetc() : traits_type::eof();
    }
    int_type uflow() override {
        if (cursor >= length) return traits_type::eof();
        auto ch = file.rdbuf()->sbumpc();
        if (!traits_type::eq_int_type(ch, traits_type::eof())) ++cursor;
        return ch;
    }
    std::streamsize xsgetn(char *dst, std::streamsize n) override {
        if (n <= 0) return 0;
        if (n > length - cursor) n = std::streamsize(length - cursor);
        const auto count = file.rdbuf()->sgetn(dst, n);
        cursor += count;
        return count;
    }
    pos_type seekoff(off_type delta, std::ios::seekdir dir, std::ios::openmode mode) override {
        if (!(mode & std::ios::in)) return pos_type(-1);
        const Offset base = dir == std::ios::beg ? 0 : dir == std::ios::cur ? cursor : length;
        if (delta < -base || delta > length - base) return pos_type(-1);
        const auto next = base + delta;
        if (cursor != next && !file.seekg(start + next)) return pos_type(-1);
        return cursor = next;
    }
    pos_type seekpos(pos_type pos, std::ios::openmode mode) override {
        return seekoff(off_type(pos), std::ios::beg, mode);
    }

    static uint64_t le(const unsigned char *b, int n = 8) {
        uint64_t result = 0;
        while (n) result = (result << 8) | b[--n];
        return result;
    }
    bool locate(uint64_t size, const std::string &key, Offset origin) {
        length = 0; // A valid directory need not contain the requested member.
        unsigned char h[24];
        if (size < sizeof h || !file.read(reinterpret_cast<char *>(h), sizeof h) || le(h,4) != 0x31535257 ||
            le(h+12,4) != 0 || le(h+16) != size || size > 9007199254740991ull) return false;
        const auto count = le(h+4,4), end = le(h+8,4);
        if (!count || count > 65535 || end < 24 + count*18 || end > 24 + count*144 || end > size)
            return false;
        std::vector<unsigned char> bytes(size_t(end - 24));
        if (!file.read(reinterpret_cast<char *>(bytes.data()), std::streamsize(bytes.size()))) return false;
        size_t pos = 0;
        uint64_t last = end;
        std::string previous;
        std::set<std::string> seen;
        for (uint64_t i = 0; i < count; ++i) {
            if (bytes.size() - pos < 17) return false;
            auto p = bytes.data() + pos;
            const auto offset = le(p), span = le(p+8);
            const size_t n = p[16];
            if (!n || n > 127 || n > bytes.size() - pos - 17 || offset != ((last+63) & ~uint64_t(63)) ||
                offset > size || !span || span > size - offset) return false;
            last = offset + span;
            std::string name(reinterpret_cast<char *>(p+17), n);
            if (name <= previous || name[0] == '.' || name[0] == '-') return false;
            previous = name;
            if (name == key) {
                start = origin + Offset(offset);
                length = Offset(span);
            }
            for (char &c : name) {
                if (c >= 'A' && c <= 'Z') c += 'a' - 'A';
                if (!(c >= 'a' && c <= 'z') && !(c >= '0' && c <= '9') &&
                    c != '-' && c != '_' && c != '.') return false;
            }
            if (!seen.insert(name).second) return false;
            pos += 17 + n;
        }
        return length && last == size && pos == bytes.size();
    }

  public:
    Region region() const { return {start, length}; }
    bool open(const std::filesystem::path &path, const std::string &key, bool atEnd,
              const Region *cached = nullptr) {
        file.open(path, std::ios::binary | std::ios::ate);
        const Offset size = file.tellg();
        if (size < 0) return false;
        if (cached) {
            if (cached->start < 0 || cached->start > size || cached->length <= 0 ||
                cached->length > size - cached->start) return false;
            start = cached->start;
            length = cached->length;
        } else length = size;
        if (!key.empty() && (!file.seekg(start) || !locate(uint64_t(length), key, start))) {
            length = 0;
            return false;
        }
        cursor = atEnd ? length : 0;
        return bool(file.seekg(start + cursor));
    }
};

class Input final : public std::istream {
    Slice slice;
  public:
    Region region() const { return slice.region(); }
    Input(const std::filesystem::path &path, const Region &cached) : std::istream(nullptr) {
        if (slice.open(path, {}, false, &cached)) rdbuf(&slice);
    }
    Input(const std::filesystem::path &path, const std::string &key, bool atEnd = false,
          const Region *outer = nullptr)
        : std::istream(nullptr) {
        if (slice.open(path, key, atEnd, outer)) rdbuf(&slice);
    }
};
} // namespace wild::resource
