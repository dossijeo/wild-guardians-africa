#pragma once
#include "profile.h"
#include "wild-menu.h"
#include "slot-photo.h"
#include <fstream>

namespace wild::ui {
inline bool uploadSlot(SDL_GPUCommandBuffer *cmd, UiRenderer &overlay, const WildUI &ui,
                       const std::filesystem::path &file, unsigned row) {
    constexpr auto w = SlotPhoto::width, h = SlotPhoto::height;
    static_assert(w == WildUI::photoWidth && h == WildUI::photoHeight);
    // Check IHDR before letting an image decoder allocate from external data.
    std::ifstream input(file, std::ios::binary | std::ios::ate);
    if (!input || input.tellg() < 33 || input.tellg() > w * h * 5) return false;
    std::vector<uint8_t> png(static_cast<size_t>(input.tellg()));
    input.seekg(0);
    if (!input.read(reinterpret_cast<char *>(png.data()), png.size())) return false;
    auto big = [&](size_t offset) {
        Uint32 value;
        std::memcpy(&value, png.data() + offset, sizeof(value));
        return SDL_Swap32BE(value);
    };
    if (std::memcmp(png.data(), "\x89PNG\r\n\x1a\n\0\0\0\rIHDR", 16) ||
        big(16) != w || big(20) != h) return false;
    using Surface = std::unique_ptr<SDL_Surface, decltype(&SDL_DestroySurface)>;
    Surface image(SDL_LoadPNG_IO(SDL_IOFromConstMem(png.data(), png.size()), true), SDL_DestroySurface);
    if (!image || image->w != int(w) || image->h != int(h)) return false;
    if (image->format != SDL_PIXELFORMAT_RGBA32)
        image.reset(SDL_ConvertSurface(image.get(), SDL_PIXELFORMAT_RGBA32));
    return image && image->pitch == int(w * 4) &&
           overlay.uploadPhoto(cmd, static_cast<const uint8_t *>(image->pixels), row * w, ui.photoY, w, h);
}

inline void prepareSlots(SDL_GPUCommandBuffer *cmd, UiRenderer &overlay, WildUI &ui,
                         const WildMenu &menu, const Profile &profile) {
    if (!ui.photoY || profile.root.empty()) return;
    for (unsigned i = 0; i < WildUI::photoCount; ++i) {
        const auto &id = menu.visibleSlot(i);
        if (id == ui.photoIds[i]) continue;
        bool ready = false;
        if (!id.empty()) {
            try {
                ready = uploadSlot(cmd, overlay, ui, profile.previewPath(id), i);
            } catch (const std::exception &) {
                // An unavailable preview must not prevent opening the save.
            }
        }
        ui.bindPhoto(i, id, ready);
    }
}
} // namespace wild::ui
