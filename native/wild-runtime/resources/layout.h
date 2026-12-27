#pragma once
#include "archive.h"

namespace wild::resource {
// Map a logical asset to its companion package in an installed tree.
// Loose development assets keep their original names.
struct Location {
    std::filesystem::path path;
    std::string key;

    Input stream(bool atEnd = false) const { return Input(path, key, atEnd); }
};

inline Location locate(const std::filesystem::path &asset) {
    namespace fs = std::filesystem;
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
            id < "01" || id > "50") return {asset, {}};
        // The ten cinematics span scene IDs 01-05, 06-10, ... 46-50.
        const int scene = (id[0] - '0') * 10 + (id[1] - '0');
        const int act = (scene - 1) / 5 + 1;
        stem = std::string(act < 10 ? "act0" : "act") + std::to_string(act);
    } else return {asset, {}};
    std::error_code ec;
    auto pack = parent / fs::u8path(stem + ".wrs");
    if (fs::exists(pack, ec) || ec) return {pack, name};
    return {asset, {}};
}

inline bool available(const std::filesystem::path &asset) {
    auto in = locate(asset).stream(true);
    return in && in.tellg() > 0;
}
} // namespace wild::resource
