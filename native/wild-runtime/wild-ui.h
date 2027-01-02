#pragma once
#include "slot-preview.h"

#include "ui-vertex.h"
#include "atlas-decode.h"
#include <cstring>
#include <cstdint>
#ifndef __EMSCRIPTEN__
#include "ui-renderer.h"
#ifdef WILD_ASTC_TEXTURES
#include "block-texture-sdl.h"
#endif
#include "resources/sdl-root.h"
#endif
#include <algorithm>
#include <array>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <string>
#include <unordered_map>
#include <vector>

// Atlas and draw list for one frame. All public coordinates are physical pixels.
struct WildUI {
    struct Entry {
        uint32_t x, y, w, h;
        float advance, bearingX, bearingY;
    };
    uint32_t width = 0, height = 0;
    std::vector<uint8_t> pixels;
    std::vector<UiVertex> vertices;
    std::unordered_map<std::string, Entry> entries;

    // One row of four images is reused as the user pages through Continue.
    static constexpr uint32_t photoWidth = wild::preview::width, photoHeight = wild::preview::height,
                              photoCount = wild::preview::count;
    uint32_t photoY = 0;
    // A PNG writer may finish after Continue first requested the row.
    void refreshMissingPhotos() {
        for (auto &id : photoIds)
            if (!id.empty() && !entries.count("save-" + id)) id.clear();
    }
    bool astc = false;
    uint32_t photoScale() const { return astc ? 4 : 1; }
    std::array<std::string, photoCount> photoIds{};
    const uint8_t *reservePhotos(const uint8_t *rgba) {
        if (!rgba || width < photoCount * photoWidth * photoScale() || photoY) return rgba;
        if (!astc && rgba != pixels.data()) pixels.assign(rgba, rgba + size_t(width) * height * 4);
        photoY = height;
        height += photoHeight * photoScale();
        pixels.resize(size_t(width) * height * (astc ? 1 : 4));
        return pixels.data();
    }
    void bindPhoto(unsigned index, const std::string &id, bool ready) {
        if (!photoY || index >= photoCount) return;
        const auto old = entries.find("save-" + photoIds[index]);
        if (old != entries.end() && old->second.x == index * photoWidth * photoScale()) entries.erase(old);
        photoIds[index] = id;
        if (ready && !id.empty())
            entries["save-" + id] = {index * photoWidth * photoScale(), photoY, photoWidth * photoScale(), photoHeight * photoScale(), 0, 0, 0};
    }

#ifndef __EMSCRIPTEN__
    bool load(bool photos = false, SDL_GPUDevice *device = nullptr) {
        const char* base = wild::resource::basePath();
        if (!base) return false;
        auto file = wild::resource::locate(std::filesystem::u8path(base) / "wild-ui.wgu").stream(true);
        if (!file) return SDL_SetError("No se pudo abrir wild-ui.wgu junto al ejecutable");
        const auto size = file.tellg();
        if (size < 20 || size > 100 * 1024 * 1024) return SDL_SetError("Tamaño de atlas inválido");
        file.seekg(0);
        std::vector<uint8_t> data(static_cast<size_t>(size));
        if (!file.read(reinterpret_cast<char*>(data.data()), static_cast<std::streamsize>(data.size())))
            return SDL_SetError("Atlas truncado");
        const char* required[] = {"white",        "logo",      "door-continue", "door-new", "door-options",
                                  "door-library", "door-exit", "button",        "primary",  "panel",
                                  "help",         "focus",     "biome0",        "biome1",   "biome2",
                                  "biome3",       "biome4",    "biome5",        "culture0", "culture1",
                                  "culture2",     "culture3",  "culture4"};
        const auto* rgba = parseAtlas(data.data(), data.size(), required, SDL_SetError);
        if (!rgba) return false;
#ifdef WILD_ASTC_TEXTURES
        if (astc && (!device || !wild::texture::canSampleAstc(device, 4, false) ||
                     (photos && (width < photoCount * photoWidth * 4 || height + photoHeight * 4 > 4096)))) {
            pixels = wild::texture::expandAstc(pixels.data(), {width, height});
            astc = false;
            rgba = pixels.data();
        }
#else
        (void)device;
#endif
        if (photos) reservePhotos(rgba);
        else if (rgba != pixels.data()) pixels.assign(rgba, rgba + size_t(width) * height * 4);
        return true;
    }
#endif
    // Raw texels borrow the file. Packed texels decode into pixels until upload.
    template <size_t N, class Report>
    const uint8_t* parseAtlas(const uint8_t* data, size_t size, const char* const (&required)[N], Report report) {
        auto fail = [&](const char* format, auto... args) -> const uint8_t* {
            report(format, args...);
            return nullptr;
        };
        if (!data || size < 20 || size > 100 * 1024 * 1024) return fail("Tamaño de atlas inválido");
        auto u32 = [&](size_t p) {
            return uint32_t(data[p]) | (uint32_t(data[p + 1]) << 8) | (uint32_t(data[p + 2]) << 16) |
                   (uint32_t(data[p + 3]) << 24);
        };
        auto f32 = [&](size_t p) {
            uint32_t bits = u32(p);
            float value;
            std::memcpy(&value, &bits, 4);
            return value;
        };
        const bool packed = u32(4) == 2;
#ifdef WILD_ASTC_TEXTURES
        astc = u32(4) == 3;
#endif
        if (std::memcmp(data, "WGUI", 4) || (!packed && !astc && u32(4) != 1))
            return fail("Versión de atlas incompatible");
        width = u32(8);
        height = u32(12);
        const uint32_t count = u32(16);
        const uint64_t pixelBytes = uint64_t(width) * height * 4, offset = 20ull + uint64_t(count) * 64;
        if (!width || !height || width > 4096 || height > 4096 || count > 10000 ||
            (astc && (width % 4 || height % 4)) || offset >= size || (!packed && offset + (astc ? pixelBytes / 4 : pixelBytes) != size))
            return fail("Cabecera de atlas inválida");
        entries.clear();
        for (uint32_t i = 0; i < count; ++i) {
            size_t p = 20 + size_t(i) * 64, len = 0;
            while (len < 36 && data[p + len])
                ++len;
            if (!len || len == 36) return fail("Nombre de sprite inválido");
            std::string name(reinterpret_cast<const char*>(data + p), len);
            Entry e{u32(p + 36), u32(p + 40), u32(p + 44), u32(p + 48),
                    f32(p + 52), f32(p + 56), f32(p + 60)};
            if (!e.w || !e.h || uint64_t(e.x) + e.w > width || uint64_t(e.y) + e.h > height ||
                !std::isfinite(e.advance) || !std::isfinite(e.bearingX) || !std::isfinite(e.bearingY) ||
                !entries.emplace(name, e).second)
                return fail("Entrada de atlas inválida");
        }
        for (const char* name : required)
            if (entries.find(name) == entries.end())
                return fail("Atlas sin sprite requerido: %s", name);
        const uint32_t extra[] = {225, 233, 237, 243, 250, 193, 201, 205, 211,
                                  218, 252, 220, 241, 209, 191, 161, 183};
        for (char prefix : {'b', 'g'}) {
            auto validGlyph = [&](uint32_t cp) {
                auto it = entries.find(std::string(1, prefix) + std::to_string(cp));
                if (it == entries.end()) return false;
                const Entry& g = it->second;
                return g.advance > 0 && g.advance <= 256 && std::abs(g.bearingX) <= 256 &&
                       std::abs(g.bearingY) <= 256 && g.w <= 512 && g.h <= 512;
            };
            for (uint32_t cp = 33; cp <= 126; ++cp)
                if (!validGlyph(cp)) return fail("Atlas sin glifo válido %c%u", prefix, cp);
            for (uint32_t cp : extra)
                if (!validGlyph(cp)) return fail("Atlas sin glifo válido %c%u", prefix, cp);
        }
        if (astc) {
            if (width % 4 || height % 4) return fail("Invalid ASTC atlas dimensions");
            pixels.assign(data + offset, data + size);
            return pixels.data();
        }
        if (packed) {
            if (!decodeAtlas(pixels, size_t(width) * height, data + offset, size - size_t(offset)))
                return fail("Datos de atlas inválidos");
            return pixels.data();
        }
        return data + static_cast<size_t>(offset);
    }
    UiVertex whiteVertex() const {
        const auto &e=entries.at("white");
        const float u=(e.x+e.w*.5f)/width,v=(e.y+e.h*.5f)/height;
        return {0,0,u,v,1,1,1,1,float(e.x)/width,float(e.y)/height,float(e.x+e.w)/width,float(e.y+e.h)/height};
    }
    void begin() { vertices.clear(); }
    // Fade the complete composed UI, including panels, text and the veil.
    void fade(float opacity) {
        opacity = std::clamp(opacity, 0.f, 1.f);
        for (auto& vertex : vertices)
            vertex.a *= opacity;
    }
    void sprite(const std::string& id, float x, float y, float w, float h, uint32_t rgba = 0xffffffff) {
        auto found = entries.find(id);
        if (found == entries.end() || w <= 0 || h <= 0) return;
        if (id == "button" || id == "primary" || id == "focus")
            nineSlice(found->second, x, y, w, h, rgba, id == "focus");
        else if (id == "hud-home-landscape" || id == "hud-build-landscape" ||
                 id == "hud-grow-landscape" || id == "hud-magic-landscape") {
            // The illustration and the carved end stay proportional. Widen only the wooden label.
            const auto &e = found->second;
            quadRegion(e, x, y, .38f*w, h, 0, 0, .48f*e.w, e.h, rgba);
            quadRegion(e, x+.38f*w, y, .42f*w, h, .48f*e.w, 0, .75f*e.w, e.h, rgba);
            quadRegion(e, x+.80f*w, y, .20f*w, h, .75f*e.w, 0, e.w, e.h, rgba);
        } else if (id == "hud-rail" || id == "notice" || id == "energy-base" ||
                 id == "energy-ready" || id == "energy-fill") {
            // Fixed end caps keep the carved scrolls and rounded corners intact.
            const auto &e = found->second;
            const float edge = id == "hud-rail" ? 320.f : float(e.h) * .55f;
            const float cap = std::min(w * .5f, h * edge / e.h);
            quadRegion(e, x, y, cap, h, 0, 0, edge, e.h, rgba);
            if (w > 2*cap)
                quadRegion(e, x+cap, y, w-2*cap, h, edge, 0, e.w-edge, e.h, rgba);
            quadRegion(e, x+w-cap, y, cap, h, e.w-edge, 0, e.w, e.h, rgba);
        } else
            quad(found->second, x, y, w, h, rgba);
    }
    // Preserve the artist's aspect ratio when the shelf changes shape.
    void cover(const std::string& id,float x,float y,float w,float h,uint32_t tint=0xffffffff) {
        auto it=entries.find(id);
        if(it==entries.end() || w<=0 || h<=0)return;
        const auto& e=it->second;
        const float k=std::min(e.w/w,e.h/h);
        float dx=(e.w-w*k)*.5f,dy=(e.h-h*k)*.5f;
        quadRegion(e,x,y,w,h,dx,dy,e.w-dx,e.h-dy,tint);
    }
  private:
    struct TextBounds {
        float minX, maxX, minY, maxY;
    };
    TextBounds measure(const std::vector<uint32_t>& chars, char prefix) const {
        float advance = 0, minX = 0, maxX = 0, minY = 1e9f, maxY = -1e9f;
        for (uint32_t cp : chars) {
            if (cp == 32) {
                advance += 64 * .27f;
                continue;
            }
            auto it = glyph(prefix, cp);
            if (it == entries.end()) continue;
            minX = std::min(minX, advance + it->second.bearingX);
            maxX = std::max(maxX, advance + it->second.bearingX + float(it->second.w));
            advance += it->second.advance;
            maxX = std::max(maxX, advance);
            minY = std::min(minY, it->second.bearingY);
            maxY = std::max(maxY, it->second.bearingY + float(it->second.h));
        }
        if (advance <= 0 || maxX <= minX || maxY < minY) return {};
        return {minX, maxX, minY, maxY};
    }

  public:
    float textWidth(const std::string& utf8, float size, bool heading = false) const {
        auto bounds = measure(decode(utf8), heading ? 'g' : 'b');
        return (bounds.maxX - bounds.minX) * size / 64.f;
    }
    void text(const std::string& utf8, float cx, float cy, float size, float maxWidth,
              uint32_t rgba = 0xfff4d2ff, bool heading = false, bool left = false) {
        if (size <= 0 || maxWidth <= 0) return;
        const auto chars = decode(utf8);
        const char prefix = heading ? 'g' : 'b';
        const auto [minX, maxX, minY, maxY] = measure(chars, prefix);
        if (maxX <= minX) return;
        float scale = std::min(size / 64.f, maxWidth / (maxX - minX));
        float cursor = left ? cx - minX*scale : cx - (minX + maxX) * scale * .5f;
        const float baseline = cy - (minY + maxY) * scale * .5f;
        for (uint32_t cp : chars) {
            if (cp == 32) {
                cursor += 64 * .27f * scale;
                continue;
            }
            auto it = glyph(prefix, cp);
            if (it == entries.end()) continue;
            const auto& g = it->second;
            quad(g, cursor + g.bearingX * scale, baseline + g.bearingY * scale, g.w * scale, g.h * scale,
                 rgba);
            cursor += g.advance * scale;
        }
    }

  private:
    using Iterator = std::unordered_map<std::string, Entry>::const_iterator;
    Iterator glyph(char prefix, uint32_t cp) const {
        auto it = entries.find(std::string(1, prefix) + std::to_string(cp));
        // Keep authored text intact for voice matching. Older atlases only
        // include the straight apostrophe.
        if (it == entries.end() && (cp == 0x2018 || cp == 0x2019))
            it = entries.find(std::string(1, prefix) + "39");
        return it == entries.end() ? entries.find(std::string(1, prefix) + "63") : it;
    }
    static std::vector<uint32_t> decode(const std::string& s) {
        std::vector<uint32_t> out;
        for (size_t i = 0; i < s.size();) {
            uint8_t c = uint8_t(s[i++]);
            if (c < 128) {
                out.push_back(c);
                continue;
            }
            int n = (c >= 0xc2 && c <= 0xdf)   ? 1
                    : (c >= 0xe0 && c <= 0xef) ? 2
                    : (c >= 0xf0 && c <= 0xf4) ? 3
                                               : 0;
            uint32_t value = n == 1 ? c & 31 : n == 2 ? c & 15 : c & 7;
            if (!n || i + size_t(n) > s.size()) {
                out.push_back('?');
                continue;
            }
            size_t start = i;
            bool valid = true;
            for (int j = 0; j < n; ++j) {
                uint8_t next = uint8_t(s[i]);
                if ((next & 0xc0) != 0x80) {
                    valid = false;
                    break;
                }
                value = (value << 6) | (next & 63);
                ++i;
            }
            if (!valid || (n == 2 && value < 0x800) || (n == 3 && value < 0x10000) || value > 0x10ffff ||
                (value >= 0xd800 && value <= 0xdfff)) {
                i = start;
                out.push_back('?');
            } else
                out.push_back(value);
        }
        return out;
    }
    void nineSlice(const Entry& e, float x, float y, float w, float h, uint32_t rgba, bool focus) {
        // Corners use the sprite height as their scale reference. The middle
        // is stretched once, so decorative details are not repeated.
        const float sourceX = std::min(float(e.h) * .35f, float(e.w) * .5f);
        const float sourceY = float(e.h) * .35f;
        // Keep tall card focus corners close to the size used on a 42px row.
        const float corner = focus ? std::min(h, 42.f) * .25f : h * .35f;
        const float targetX = std::min(w * .5f, corner);
        const float targetY = std::min(h * .5f, corner);
        const float sx[] = {0, sourceX, float(e.w) - sourceX, float(e.w)};
        const float sy[] = {0, sourceY, float(e.h) - sourceY, float(e.h)};
        const float dx[] = {x, x + targetX, x + w - targetX, x + w};
        const float dy[] = {y, y + targetY, y + h - targetY, y + h};
        for (int row = 0; row < 3; ++row)
            for (int column = 0; column < 3; ++column) {
                if (dx[column + 1] <= dx[column] || dy[row + 1] <= dy[row]) continue;
                quadRegion(e, dx[column], dy[row], dx[column + 1] - dx[column], dy[row + 1] - dy[row],
                           sx[column], sy[row], sx[column + 1], sy[row + 1], rgba);
            }
    }
    void quad(const Entry& e, float x, float y, float w, float h, uint32_t rgba) {
        quadRegion(e, x, y, w, h, 0, 0, float(e.w), float(e.h), rgba);
    }
    void quadRegion(const Entry& e, float x, float y, float w, float h, float sx0, float sy0, float sx1,
                    float sy1, uint32_t rgba) {
        const float u0 = (e.x + sx0) / width, v0 = (e.y + sy0) / height, u1 = (e.x + sx1) / width,
                    v1 = (e.y + sy1) / height;
        // Filtering clamps at the full sprite boundary, never at slice cuts.
        const float boundU0 = float(e.x) / width, boundV0 = float(e.y) / height;
        const float boundU1 = float(e.x + e.w) / width, boundV1 = float(e.y + e.h) / height;
        const float r = float((rgba >> 24) & 255) / 255.f, g = float((rgba >> 16) & 255) / 255.f;
        const float b = float((rgba >> 8) & 255) / 255.f, a = float(rgba & 255) / 255.f;
        const UiVertex v[] = {{x, y, u0, v0, r, g, b, a, boundU0, boundV0, boundU1, boundV1},
                              {x + w, y, u1, v0, r, g, b, a, boundU0, boundV0, boundU1, boundV1},
                              {x + w, y + h, u1, v1, r, g, b, a, boundU0, boundV0, boundU1, boundV1},
                              {x, y, u0, v0, r, g, b, a, boundU0, boundV0, boundU1, boundV1},
                              {x + w, y + h, u1, v1, r, g, b, a, boundU0, boundV0, boundU1, boundV1},
                              {x, y + h, u0, v1, r, g, b, a, boundU0, boundV0, boundU1, boundV1}};
        vertices.insert(vertices.end(), std::begin(v), std::end(v));
    }
};
