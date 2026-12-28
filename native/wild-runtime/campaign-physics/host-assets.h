#pragma once
#include "../resources/layout.h"
#include <filesystem>
#include <fstream>
#include <cstdint>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::campaign {
class HostAssets {
    std::filesystem::path root_, motion_;
    static bool allowed(const std::string &name) {
        if (name == "spatial-simd.wasm") return true;
        if (name == "wild-rules.js" || name == "wild-embedded.js" || name == "wild-campaign-physics.js")
            return true;
        for (const auto &path : dataPaths())
            if (name == path)
                return true;
        return false;
    }

  public:
    static const std::vector<std::string> &dataPaths() {
        static const auto list = [] {
            std::vector<std::string> paths{
                "wild-campaign-physics.wasm", "spatial-savanna.wasm",
                "content/destruction.json",   "content/worker-center-templates.json",
                "motion-packs/recovery.bin",  "motion-packs/recovery.json"};
            for (const char *animal : {"warthog", "hyena", "lion", "rhino", "buffalo"})
                for (const char *suffix : {"wgm2", "wgs1", "wgc1", "recovery.wgs1"})
                    paths.push_back(std::string("motion-packs/") + animal + "." + suffix);
            return paths;
        }();
        return list;
    }
    HostAssets(std::filesystem::path root, std::filesystem::path motion) : HostAssets(root) {
        motion_ = std::filesystem::canonical(motion);
        if (!std::filesystem::is_directory(motion_))
            throw std::runtime_error("Invalid motion root");
    }
    explicit HostAssets(std::filesystem::path root) : root_(std::filesystem::canonical(root)) {
        if (!std::filesystem::is_directory(root_))
            throw std::runtime_error("Invalid asset root");
    }
    std::vector<std::uint8_t> read(const std::string &relative) const {
        if (!allowed(relative))
            throw std::invalid_argument("Asset path is not permitted");
        const auto &root = (!motion_.empty() && relative.rfind("motion-packs/", 0) == 0) ? motion_ : root_;
        const auto asset = root / std::filesystem::u8path(relative);
        const auto location = wild::resource::locate(asset);
        const auto target = std::filesystem::canonical(location.path);
        auto base = root.begin(), node = target.begin();
        for (; base != root.end(); ++base, ++node)
            if (node == target.end() || *base != *node)
                throw std::runtime_error("Asset escapes root");
        if (node == target.end() || !std::filesystem::is_regular_file(target))
            throw std::runtime_error("Asset is not a regular file");
        constexpr std::uintmax_t limit = 128u * 1024u * 1024u;
        wild::resource::Input input(target, location.key, true);
        if (!input || input.tellg() < 0)
            throw std::runtime_error("Cannot open asset");
        const auto size = static_cast<std::uintmax_t>(input.tellg());
        if (size > limit || size > static_cast<std::uintmax_t>(std::numeric_limits<std::streamsize>::max()))
            throw std::runtime_error("Asset exceeds size limit");
        input.seekg(0);
        if (!input)
            throw std::runtime_error("Cannot open asset");
        std::vector<std::uint8_t> data(static_cast<std::size_t>(size));
        if (size && !input.read(reinterpret_cast<char *>(data.data()), static_cast<std::streamsize>(size)))
            throw std::runtime_error("Cannot read complete asset");
        if (input.peek() != std::char_traits<char>::eof() || input.bad() ||
            (location.key.empty() && std::filesystem::file_size(target) != size))
            throw std::runtime_error("Asset changed during read");
        return data;
    }
};
} // namespace wild::campaign
