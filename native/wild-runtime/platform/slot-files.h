#pragma once
#include <filesystem>
#include <stdexcept>
#include <string>
#if defined(_WIN32) && !defined(WILD_PORTABLE_FILES)
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <objbase.h>
#else
#include "../campaign/identity.h"
#if defined(__ANDROID__)
#include <cerrno>
#include <fcntl.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <unistd.h>
#endif
#endif

namespace wild::platform {
inline std::string slotId() {
#if defined(_WIN32) && !defined(WILD_PORTABLE_FILES)
    GUID g{};
    wchar_t text[40]{};
    if (FAILED(CoCreateGuid(&g)) || StringFromGUID2(g, text, 40) != 39)
        throw std::runtime_error("Cannot generate slot identifier");
    return std::string(text + 1, text + 37);
#else
    return campaign::newIdentity();
#endif
}

// Temporary and destination files are siblings. Never replace another
// campaign when a new slot is published concurrently.
inline void publishSlot(const std::filesystem::path &temp, const std::filesystem::path &dest, bool replace) {
#if defined(_WIN32) && !defined(WILD_PORTABLE_FILES)
    if (!MoveFileExW(temp.c_str(), dest.c_str(),
                     MOVEFILE_WRITE_THROUGH | (replace ? MOVEFILE_REPLACE_EXISTING : 0)))
        throw std::runtime_error("Cannot commit " + dest.filename().u8string());
#elif defined(__ANDROID__)
    // App-private directories reject hard links. Serialize all publishers
    // on the parent and rename a complete sibling. Also works on API 29,
    // where bionic does not yet expose renameat2.
    if (temp.parent_path() != dest.parent_path()) throw std::invalid_argument("Slot directory mismatch");
    const int dir = ::open(dest.parent_path().c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (dir < 0) throw std::runtime_error("Cannot open slot directory");
    struct Guard {
        int fd;
        ~Guard() { ::close(fd); }
    } guard{dir};
    // Closing a stream leaves dirty pages in the kernel. A cold restart can
    // otherwise expose a zero-length replacement through the committed name.
    const auto sync = [](int fd) {
        while (::fsync(fd) != 0) {
            if (errno != EINTR) throw std::runtime_error("Cannot sync private storage");
        }
    };
    Guard file{::openat(dir, temp.filename().c_str(), O_WRONLY | O_CLOEXEC | O_NOFOLLOW)};
    if (file.fd < 0) throw std::runtime_error("Cannot reopen staged file");
    sync(file.fd);
    while (::flock(dir, LOCK_EX) != 0) {
        if (errno != EINTR) throw std::runtime_error("Cannot lock slot directory");
    }
    const auto name = dest.filename();
    struct stat status{};
    if (!replace && (::fstatat(dir, name.c_str(), &status, AT_SYMLINK_NOFOLLOW) == 0 || errno != ENOENT))
        throw std::runtime_error("Slot exists or is inaccessible");
    if (::renameat(dir, temp.filename().c_str(), dir, name.c_str()) != 0)
        throw std::runtime_error("Cannot publish slot");
    sync(dir);
#else
    if (replace) {
        std::filesystem::rename(temp, dest);
    } else {
        std::filesystem::create_hard_link(temp, dest);
        std::error_code ignored;
        std::filesystem::remove(temp, ignored);
    }
#endif
}
} // namespace wild::platform
