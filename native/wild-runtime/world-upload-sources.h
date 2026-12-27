#pragma once
#include "block-texture.h"
#include "world-upload-draft.h"
#include <limits>
#include <vector>

// Move source arrays into owners without copying their backing storage.
template <class T>
void addWorldBuffer(std::vector<WorldUploadPayload> &out, std::vector<T> &&data, void *target) {
    if (data.empty())
        return;
    const uint64_t bytes = uint64_t(data.size()) * sizeof(T);
    if (bytes > UINT32_MAX || !target)
        throw std::invalid_argument("invalid world buffer");
    auto owner = std::make_shared<std::vector<T>>(std::move(data));
    out.push_back(
        {UploadItem::buffer(bytes), reinterpret_cast<const uint8_t *>(owner->data()), bytes, target, owner});
}
inline void addWorldTexture(std::vector<WorldUploadPayload> &out, std::vector<uint8_t> &&pixels,
                            uint32_t width, uint32_t height, void *target, bool bc7 = false) {
    if (bc7) {
        wild::texture::Level surface{width, height};
        if (!width || !height || width > 4096 || height > 4096 || !target || pixels.size() != surface.chain())
            throw std::invalid_argument("invalid world BC7 texture");
        auto owner = std::make_shared<std::vector<uint8_t>>(std::move(pixels));
        auto *data = owner->data();
        for (uint32_t mip = 0;; ++mip, surface = surface.next()) {
            auto item = UploadItem::blocks(surface.width, surface.height, mip);
            out.push_back({item, data, item.bytes, target, owner});
            if (surface.last()) break;
            data += item.bytes;
        }
        return;
    }
    auto item = UploadItem::rgba(width, height);
    if (!target || pixels.size() != item.bytes)
        throw std::invalid_argument("invalid world texture");
    auto owner = std::make_shared<std::vector<uint8_t>>(std::move(pixels));
    out.push_back({item, owner->data(), owner->size(), target, owner});
}
