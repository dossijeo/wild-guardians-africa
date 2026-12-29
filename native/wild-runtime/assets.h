#pragma once
#include "atlas-decode.h"
#ifdef WILD_ASTC_TEXTURES
#include "block-texture-sdl.h"
#endif
#include "resources/sdl-root.h"

#include <SDL3/SDL.h>
#include <array>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <limits>
#include <string>
#include <vector>

struct WildTextureData {
    uint32_t width = 0, height = 0;
    std::vector<uint8_t> pixels;
};

struct WildAssets {
    uint32_t vertexCount = 0, indexCount = 0;
    std::vector<uint8_t> vertices, indices;
    std::array<WildTextureData, 6> textures;

    bool astc = false;
    bool load(SDL_GPUDevice *device = nullptr) {
        const char* base = wild::resource::basePath();
        if (!base) return error("SDL_GetBasePath");
        auto file = wild::resource::locate(std::filesystem::u8path(base) / "wild-menu.wgn").stream(true);
        if (!file) return error("no se pudo abrir wild-menu.wgn junto al ejecutable");
        const auto size = file.tellg();
        // Avoid allocating on the basis of an untrusted or corrupt header.
        if (size < 96 || size > 512 * 1024 * 1024) return error("tamaño de paquete inválido");
        file.seekg(0);
        std::array<uint8_t, 96> header{};
        if (!file.read(reinterpret_cast<char*>(header.data()), header.size()))
            return error("cabecera truncada");
        auto u32 = [&](size_t p) -> uint32_t {
            return uint32_t(header[p]) | (uint32_t(header[p + 1]) << 8) | (uint32_t(header[p + 2]) << 16) |
                   (uint32_t(header[p + 3]) << 24);
        };
        const bool packed = u32(4) == 2;
        bool mobile = false;
#ifdef WILD_ASTC_TEXTURES
        mobile = u32(4) == 3;
        astc = mobile && device && wild::texture::canSampleAstc(device, 4, false);
#else
        (void)device;
#endif
        if (std::memcmp(header.data(), "WGN2", 4) || (!packed && !mobile && u32(4) != 1) || u32(16) != 32 || u32(20) != 6)
            return error("formato de paquete incompatible");
        vertexCount = u32(8);
        indexCount = u32(12);
        if (!vertexCount || vertexCount > 2000000 || !indexCount || indexCount > 6000000 || indexCount % 3)
            return error("cantidades de geometría inválidas");
        uint64_t expected = 96ull + uint64_t(vertexCount) * 32 + uint64_t(indexCount) * 4;
        uint64_t expanded = expected;
        for (size_t i = 0; i < textures.size(); ++i) {
            auto& t = textures[i];
            t.width = u32(24 + i * 12);
            t.height = u32(28 + i * 12);
            uint64_t bytes = uint64_t(t.width) * t.height * 4;
            const auto stored = u32(32 + i * 12);
            if (!t.width || !t.height || t.width > 8192 || t.height > 8192 || !stored ||
                (!packed && !mobile && bytes != stored) || (expanded += bytes) > 512ull * 1024 * 1024)
                return error("dimensiones de textura inválidas");
#ifdef WILD_ASTC_TEXTURES
            if (mobile && stored != wild::texture::Level{t.width, t.height}.chain())
                return error("Invalid ASTC menu length");
#endif
            expected += stored;
        }
        if (expected != static_cast<uint64_t>(size)) return error("paquete truncado o con bytes sobrantes");
        auto read = [&](std::vector<uint8_t>& out, size_t count) {
            out.resize(count);
            return bool(file.read(reinterpret_cast<char*>(out.data()), static_cast<std::streamsize>(count)));
        };
        if (!read(vertices, size_t(vertexCount) * 32) || !read(indices, size_t(indexCount) * 4))
            return error("geometría truncada");
        std::vector<uint8_t> encoded;
        for (size_t i = 0; i < textures.size(); ++i) {
            auto& t = textures[i];
            if (!read(packed ? encoded : t.pixels, u32(32 + i * 12))) return error("textura truncada");
#ifdef WILD_ASTC_TEXTURES
            if (mobile && !astc)
                t.pixels = wild::texture::expandAstc(t.pixels.data(), {t.width, t.height});
#endif
            if (packed && !decodeAtlas(t.pixels, size_t(t.width) * t.height, encoded.data(), encoded.size()))
                return error("textura comprimida inválida");
        }
        // Reject corrupt indices before they reach the GPU.
        for (size_t i = 0; i < indices.size(); i += 4) {
            uint32_t index = uint32_t(indices[i]) | (uint32_t(indices[i + 1]) << 8) |
                             (uint32_t(indices[i + 2]) << 16) | (uint32_t(indices[i + 3]) << 24);
            if (index >= vertexCount) return error("índice fuera de la malla");
        }
        std::printf("mesh=%u vertices %u indices material=albedo+normal+ORM textures=6\n", vertexCount,
                    indexCount);
        return true;
    }

  private:
    static bool error(const char* message) {
        std::fprintf(stderr, "ERROR assets: %s\n", message);
        return false;
    }
};
