#pragma once
#include "slot-files.h"
#include <cerrno>
#include <fcntl.h>
#include <unistd.h>

namespace wild::platform {
inline void replacePrivateFile(const std::filesystem::path &dest, const std::string &data) {
    const auto temp = dest.parent_path() / ("wild-" + wild::platform::slotId() + ".tmp");
    const int fd = ::open(temp.c_str(), O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC, 0600);
    if (fd < 0) throw std::runtime_error("Cannot stage private file");
    size_t used = 0;
    while (used < data.size()) {
        auto n = ::write(fd, data.data() + used, data.size() - used);
        if (n < 0 && errno == EINTR) continue;
        if (n <= 0) break;
        used += size_t(n);
    }
#ifdef __ANDROID__
    // publishSlot syncs the completed file before installing its name.
    const bool flushed = used == data.size();
#else
    const bool flushed = used == data.size() && ::fsync(fd) == 0;
#endif
    try {
        if (::close(fd) != 0 || !flushed) throw std::runtime_error("Cannot commit private file");
        wild::platform::publishSlot(temp, dest, true);
    } catch (...) {
        ::unlink(temp.c_str());
        throw;
    }
}
} // namespace wild::platform
