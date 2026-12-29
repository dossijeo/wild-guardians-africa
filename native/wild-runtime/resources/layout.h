#pragma once
#include "archive.h"
#include <map>
#include <memory>
#include <atomic>

namespace wild::resource {
// Map a logical asset to its companion package in an installed tree.
// Loose development assets keep their original names.
struct Location {
    std::filesystem::path path;
    std::string key;

    Region outer{};
    Input stream(bool atEnd = false) const {
        return Input(path, key, atEnd, outer.length ? &outer : nullptr);
    }
};

// A complete snapshot is published before starting the renderer. Jobs retain
// their physical path and absolute range, including deferred WVG reads.
class Mount {
    std::map<std::filesystem::path, Location> entries;
  public:
    static constexpr const char *root = "wild-mounted/";
    bool add(const std::filesystem::path &logical, const std::filesystem::path &file, Region span) {
        if (logical.empty() || logical.has_root_path() || !file.is_absolute() ||
            span.start < 0 || span.length <= 0) return false;
        for (const auto &part : logical)
            if (part.empty() || part == "." || part == "..") return false;
        std::error_code ec;
        const auto size = std::filesystem::file_size(file, ec);
        if (ec || uint64_t(span.start) > size || uint64_t(span.length) > size - uint64_t(span.start))
            return false;
        return entries.emplace(root / logical, Location{file, {}, span}).second;
    }
    Location find(const std::filesystem::path &asset) const {
        const auto it = entries.find(asset);
        return it == entries.end() ? Location{} : it->second;
    }
};
inline std::shared_ptr<const Mount> mounted;
inline void publish(std::shared_ptr<const Mount> next) {
    std::atomic_store(&mounted, std::move(next));
}
inline std::shared_ptr<const Mount> snapshot() {
    return std::atomic_load(&mounted);
}

inline bool motionDirectory(const std::filesystem::path &dir) {
    return dir.is_absolute() || (snapshot() && dir == std::filesystem::path(Mount::root) / "motion-packs");
}

inline Location locate(const std::filesystem::path &asset, const std::shared_ptr<const Mount> &catalog) {
    namespace fs = std::filesystem;
    const bool virtualPath = !asset.empty() && *asset.begin() == "wild-mounted";
    if (virtualPath && !catalog) return {};
    auto direct = [&]() -> Location {
        return virtualPath ? catalog->find(asset) : Location{asset, {}};
    };
    const auto dir = asset.parent_path();
    const auto ext = asset.extension();
    const auto name = asset.filename().u8string();
    auto stem = asset.stem().u8string();
    fs::path parent;
    if ((ext == ".wga" || ext == ".wgf") && dir.filename() == "actors") {
        parent = dir;
    } else if (dir.filename() == "motion-packs" && (ext == ".wgm2" || ext == ".wgs1" || ext == ".wgc1")) {
        parent = dir.parent_path() / "world" / "actors";
        stem = stem.substr(0, stem.find('.'));
    } else if ((ext == ".wgl" && dir.filename() == "world") ||
               (ext == ".wvg" && dir.filename() == "geometry" && stem != "wild-labs")) {
        parent = ext == ".wgl" ? dir : dir.parent_path();
    } else if (ext == ".opus" && (dir.filename() == "tutorial" || dir.filename() == "defense" ||
               dir.filename() == "ambient" || dir.filename() == "loading" || dir.filename() == "media")) {
        parent = dir;
        stem = "audio";
    } else if (ext == ".opus" && (dir.filename() == "A" || dir.filename() == "B") &&
               dir.parent_path().filename() == "audio" &&
               dir.parent_path().parent_path().filename() == "gameplay-music") {
        parent = dir.parent_path();
        stem = dir.filename().u8string();
    } else if (dir.parent_path().filename() == "media" &&
               (dir.filename() == "guides" || dir.filename() == "images" || dir.filename() == "audio")) {
        parent = dir.parent_path();
        const auto id = stem.substr(0, stem.find('-'));
        if (id.size() != 2 || id.find_first_not_of("0123456789") != std::string::npos ||
            id < "01" || id > "50") return direct();
        // The ten cinematics span scene IDs 01-05, 06-10, ... 46-50.
        const int scene = (id[0] - '0') * 10 + (id[1] - '0');
        const int act = (scene - 1) / 5 + 1;
        stem = std::string(act < 10 ? "act0" : "act") + std::to_string(act);
    } else return direct();
    std::error_code ec;
    auto pack = parent / fs::u8path(stem + ".wrs");
    if (virtualPath) {
        auto result = catalog->find(pack);
        if (result.path.empty()) return direct();
        result.key = name;
        return result;
    }
    if (fs::exists(pack, ec) || ec) return {pack, name};
    return direct();
}

inline Location locate(const std::filesystem::path &asset) {
    return locate(asset, snapshot());
}

inline bool available(const std::filesystem::path &asset) {
    auto in = locate(asset).stream(true);
    return in && in.tellg() > 0;
}
} // namespace wild::resource
