#pragma once
#include <SDL3/SDL.h>
#include <json.hpp>
#include "guardian-rig.h"
#include "block-texture.h"
#include "actor-detail.h"
#include "resources/layout.h"
#ifdef WILD_GUARDIAN_FACE_BANK
#include "guardian-face-bank.h"
#endif
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <limits>
#include <memory>
#include <stdexcept>
#include <string>
#include <unordered_set>
#include <vector>

// CPU decoder for Terra 2's WGA1. Offsets in the manifest are relative to the
// 16-byte aligned payload. GPU ownership is separate and stays in the scene.
struct ActorMaterial {
    std::array<float, 4> color{1, 1, 1, 1};
    float metallic = 0, roughness = 1, cutoff = .5f, normalScale = 1;
    int albedo = -1, normal = -1, metallicRoughness = -1, alpha = 0;
    bool doubleSided = false;
};
struct ActorImage {
    Uint32 width = 0, height = 0;
    const uint8_t *pixels = nullptr;
    bool bc7 = false;
    Uint32 astc = 0;
    bool compressed() const { return bc7 || astc; }
    wild::texture::Level surface() const { return {width, height, astc ? astc : 4}; }
    Uint32 mipLevels() const {
        return wild::texture::Level{width, height}.levels();
    }
    bool needsExpansion(bool supported) const {
        return astc ? !supported : bc7 && !wild::texture::Level{width, height}.supportsBlocks(supported);
    }
    // The returned view borrows either the package or the caller's scratch.
    // SDL stages a batch. WebGPU can discard scratch after each queue write.
    ActorImage expanded(std::vector<uint8_t> &scratch) const {
#ifdef WILD_ASTC_TEXTURES
        if (astc) scratch = wild::texture::expandAstc(pixels, surface());
        else
#endif
            scratch = wild::texture::expand(pixels, {width, height});
        return {width, height, scratch.data()};
    }
    std::array<uint8_t, 3> rgb(Uint32 x, Uint32 y) const {
        std::array<uint8_t, 3> value{};
        if (!pixels || x >= width || y >= height) throw std::out_of_range("Actor texel");
#ifdef WILD_ASTC_TEXTURES
        if (astc) wild::texture::sampleAstc(pixels, surface(), x, y, value.data());
        else
#endif
        if (bc7)
            wild::texture::sample(pixels, {width, height}, x, y, value.data());
        else
            std::memcpy(value.data(), pixels + (size_t(y) * width + x) * 4, 3);
        return value;
    }
    size_t size() const {
        return compressed() ? surface().chain() : size_t(width) * height * 4;
    }
};
struct ActorMesh {
    std::string name, channel, attachment;
    Uint32 vertices = 0, indices = 0, vertexOffset = 0, indexOffset = 0, material = 0;
    bool rigged = true;
    Uint32 blinkOffset = 0; // byte offset after the animation palettes, zero for ordinary meshes
    Uint32 mouthOffset = 0;
    std::array<float, 16> bind{}, inverse{};
    wild::render::ActorDetail detail;
};
struct ActorClip {
    std::string name;
    double duration = 0, rate = 0;
    Uint32 frames = 0, layers = 0, baseFloat4 = 0;
    bool loop = true;
    std::vector<double> times;
    std::vector<std::string> bones, attachments;
    std::vector<std::array<float, 6>> emit;
};
// Bulk data lives only until the upload is staged. All slices refer to the
// validated file allocation (or to constant default texels). No decoded copy.
struct ActorStream {
    struct Slice {
        const uint8_t *data;
        size_t length;
    };
    std::vector<Slice> slices;
    size_t bytes = 0;
    void append(const uint8_t *source, size_t length) {
        if (length > 512ull * 1024 * 1024 - bytes)
            throw std::runtime_error("Flujo WGA excesivo");
        slices.push_back({source, length});
        bytes += length;
    }
};
struct ActorUpload {
    std::unique_ptr<uint8_t[]> file;
    size_t fileLength = 0;
    ActorStream vertices, indices, matrices;
    std::vector<ActorImage> images;
};
namespace wild::render {
enum class MaterialPass : uint8_t { opaque = 1, blended = 2, all = 3 };
inline constexpr MaterialPass materialOrder[]{MaterialPass::opaque, MaterialPass::blended};
inline MaterialPass materialPass(const ActorMaterial &m) {
    return m.alpha == 2 ? MaterialPass::blended : MaterialPass::opaque;
}

// Built during WGA validation. Live palettes and skeleton-only poses cannot
// draw rigid attachments, even if an ordinary clip would show them.
struct MaterialLayers {
    uint8_t mask = 0;
    void add(MaterialPass pass) { mask |= static_cast<uint8_t>(pass); }
    void add(MaterialLayers layers) { mask |= layers.mask; }
    bool includes(MaterialPass pass) const { return (mask & static_cast<uint8_t>(pass)) != 0; }
};
struct ActorPasses {
    MaterialLayers all, rigged;
    void include(const ActorMaterial &material, bool skinned) {
        const auto pass = materialPass(material);
        all.add(pass);
        if (skinned) rigged.add(pass);
    }
};
} // namespace wild::render

struct ActorPackage {
    std::vector<ActorMesh> meshes;
    std::vector<ActorMaterial> materials;
    std::vector<ActorClip> clips;
    std::unique_ptr<GuardianRig> pointing;
    std::array<float, 3> crateFoot{};
    // Only the ordinary locomotion layer is needed for the bank-to-water blend.
    std::vector<std::vector<float>> waterRows;
    std::array<Uint32, 4> lookJoints{};
    Uint32 upperBody = 0, lowerSpine = 0;
    float eyeY = 0, mouthY = 0;
    std::array<float, 3> eyeCentre{};
    wild::render::ActorPasses passes;
    std::array<float, 4> neckPivot{}; // bind space, w=0 when unavailable
};

// Ground the same rigid attachment that the hands release. Cache only the
// bottom center of the first frame while the validated streams are resident.
inline void measureCrate(ActorPackage &p, const ActorUpload &upload, const ActorClip &clip, const uint8_t *rows) {
    std::array<float, 3> lo{}, hi{};
    bool first = true;
    for (size_t i = 0; i < p.meshes.size(); ++i) {
        const auto &mesh = p.meshes[i];
        if (mesh.rigged || mesh.attachment.rfind("Prop_FruitCrate", 0) != 0) continue;
        const auto it = std::find(clip.attachments.begin(), clip.attachments.end(), mesh.attachment);
        if (it == clip.attachments.end()) continue;
        float m[16];
        std::memcpy(m, rows + (clip.bones.size() + size_t(it - clip.attachments.begin())) * 64, sizeof m);
        const auto &vertices = upload.vertices.slices.at(i);
        for (size_t j = 0; j < mesh.vertices; ++j) {
            float v[3];
            std::memcpy(v, vertices.data + j * 60, sizeof v);
            for (unsigned k = 0; k < 3; ++k) {
                const float f = m[k]*v[0] + m[k+4]*v[1] + m[k+8]*v[2] + m[k+12];
                if (!std::isfinite(f)) throw std::runtime_error("Invalid crate bounds");
                if (first || f < lo[k]) lo[k] = f;
                if (first || f > hi[k]) hi[k] = f;
            }
            first = false;
        }
    }
    p.crateFoot = {.5f*lo[0] + .5f*hi[0], lo[1], .5f*lo[2] + .5f*hi[2]};
}

// Both hosts transfer ownership of the complete file here. The validated
// vertex, index, image and palette slices borrow it until GPU upload.
inline bool decodeActorPackage(const std::string &model, ActorUpload source, ActorPackage &out,
                               ActorUpload &upload, std::string &error) {
    try {
        const size_t length = source.fileLength;
        auto *bytes = source.file.get();
        if (!bytes || length < 16 || length > 512ull * 1024 * 1024)
            throw std::runtime_error("Tamaño WGA inválido");
        auto word = [&](size_t p) {
            return uint32_t(bytes[p]) | (uint32_t(bytes[p + 1]) << 8) | (uint32_t(bytes[p + 2]) << 16) |
                   (uint32_t(bytes[p + 3]) << 24);
        };
        if (std::memcmp(bytes, "WGA1", 4) || word(4) != 1)
            throw std::runtime_error("Cabecera WGA inválida");
        const uint32_t jsonSize = word(8), payload = word(12);
        if (jsonSize > 16 * 1024 * 1024 || uint64_t(16) + jsonSize > length ||
            payload != (uint64_t(16) + jsonSize + 15) / 16 * 16 || payload > length)
            throw std::runtime_error("Índice WGA inválido");
        auto json = nlohmann::json::parse(bytes + 16, bytes + 16 + jsonSize);
        if (json.at("id").get<std::string>() != model)
            throw std::runtime_error("Identidad WGA no coincide");
        const auto &meshes = json.at("meshes");
        const bool hasDetail = std::any_of(meshes.begin(), meshes.end(),
            [](const auto &m) { return m.contains("detail"); });
        struct Range { uint64_t begin, end; bool detail; };
        std::vector<Range> ranges;
        auto region = [&](uint64_t off, uint64_t len, bool detail = false) -> const uint8_t * {
            if (off > length - payload || len > length - payload - off)
                throw std::runtime_error("Rango WGA inválido");
            if (hasDetail) ranges.push_back({off, off + len, detail});
            return bytes + payload + size_t(off);
        };
        auto matrix = [](const nlohmann::json &v) {
            if (!v.is_array() || v.size() != 16)
                throw std::runtime_error("Matriz WGA inválida");
            std::array<float, 16> a{};
            for (size_t i = 0; i < 16; ++i) {
                a[i] = v.at(i).get<float>();
                if (!std::isfinite(a[i]))
                    throw std::runtime_error("Matriz no finita");
            }
            return a;
        };
        ActorPackage p;
        for (const auto &item : json.at("textures")) {
            ActorImage image;
            image.width = item.at("width").get<Uint32>();
            image.height = item.at("height").get<Uint32>();
            uint64_t len = item.at("length").get<uint64_t>();
            auto format = item.value("format", std::string("rgba8"));
            image.bc7 = format == "bc7";
#ifdef WILD_ASTC_TEXTURES
            if (format == "astc5") image.astc = 5;
#endif
            if ((!image.compressed() && format != "rgba8") || !image.width || !image.height ||
                image.width > 4096 || image.height > 4096 || len != image.size())
                throw std::runtime_error("Textura WGA inválida");
            const auto *data = region(item.at("offset").get<uint64_t>(), len);
            image.pixels = data;
            source.images.push_back(std::move(image));
        }
        if (source.images.size() > 512)
            throw std::runtime_error("Demasiadas texturas WGA");
        for (const auto &item : json.at("materials")) {
            ActorMaterial m;
            const auto &color = item.at("baseColorFactor");
            if (!color.is_array() || color.size() != 4)
                throw std::runtime_error("Factor de material inválido");
            for (size_t k = 0; k < 4; ++k) {
                m.color[k] = color[k].get<float>();
                if (!std::isfinite(m.color[k]) || m.color[k] < 0 || m.color[k] > 1)
                    throw std::runtime_error("Factor fuera de rango");
            }
            m.metallic = item.at("metallic").get<float>();
            m.roughness = item.at("roughness").get<float>();
            m.cutoff = item.at("alphaCutoff").get<float>();
            m.normalScale = item.value("normalScale", 1.f);
            m.doubleSided = item.at("doubleSided").get<bool>();
            m.albedo = item.at("albedo").get<int>();
            m.normal = item.at("normal").get<int>();
            m.metallicRoughness = item.value("metallicRoughness", -1);
            auto mode = item.at("alphaMode").get<std::string>();
            m.alpha = mode == "OPAQUE" ? 0 : mode == "MASK" ? 1 : mode == "BLEND" ? 2 : -1;
            if (m.alpha < 0 || m.albedo < -1 || m.normal < -1 || m.metallicRoughness < -1 ||
                m.albedo >= int(source.images.size()) || m.normal >= int(source.images.size()) ||
                m.metallicRoughness >= int(source.images.size()) || !std::isfinite(m.metallic) ||
                !std::isfinite(m.roughness) || !std::isfinite(m.cutoff) || !std::isfinite(m.normalScale))
                throw std::runtime_error("Material WGA inválido");
            p.materials.push_back(m);
        }
        if (p.materials.empty() || p.materials.size() > 1024)
            throw std::runtime_error("Materiales WGA ausentes");
        for (const auto &item : json.at("meshes")) {
            ActorMesh m;
            m.name = item.at("name").get<std::string>();
            if (!item.at("channel").is_null())
                m.channel = item.at("channel").get<std::string>();
            if (!item.at("attachment").is_null())
                m.attachment = item.at("attachment").get<std::string>();
            m.rigged = !m.channel.empty();
            m.vertices = item.at("vertexCount").get<Uint32>();
            m.indices = item.at("indexCount").get<Uint32>();
            m.material = item.at("material").get<Uint32>();
            if (!m.vertices || m.vertices > 2000000 || !m.indices || m.indices % 3 || m.indices > 6000000 ||
                m.material >= p.materials.size() || (m.rigged ? m.channel.empty() : m.attachment.empty()))
                throw std::runtime_error("Malla WGA inválida");
            if (m.rigged) {
                m.bind = matrix(item.at("bindMatrix"));
                m.inverse = matrix(item.at("bindMatrixInverse"));
            } else {
                for (int j = 0; j < 4; ++j)
                    m.bind[j * 5] = m.inverse[j * 5] = 1;
            }
            auto vertices = region(item.at("vertexOffset").get<uint64_t>(), uint64_t(m.vertices) * 60),
                 indices = region(item.at("indexOffset").get<uint64_t>(), uint64_t(m.indices) * 4);
            if (source.vertices.bytes + uint64_t(m.vertices) * 60 > UINT32_MAX ||
                source.indices.bytes + uint64_t(m.indices) * 4 > UINT32_MAX)
                throw std::runtime_error("Geometría WGA excesiva");
            for (Uint32 k = 0; k < m.indices; ++k) {
                uint32_t idx;
                std::memcpy(&idx, indices + 4 * k, 4);
                if (idx >= m.vertices)
                    throw std::runtime_error("Índice WGA fuera de rango");
            }
            for (Uint32 k = 0; k < m.vertices; ++k)
                for (int j = 0; j < 8; ++j) {
                    float v;
                    std::memcpy(&v, vertices + size_t(k) * 60 + j * 4, 4);
                    if (!std::isfinite(v))
                        throw std::runtime_error("Vértice WGA no finito");
                }
            m.vertexOffset = Uint32(source.vertices.bytes);
            m.indexOffset = Uint32(source.indices.bytes);
            source.vertices.append(vertices, size_t(m.vertices) * 60);
            source.indices.append(indices, size_t(m.indices) * 4);
            p.passes.include(p.materials[m.material], m.rigged);
            p.meshes.push_back(std::move(m));
        }
        if (p.meshes.empty() || p.meshes.size() > 1024)
            throw std::runtime_error("Mallas WGA ausentes");
        // LashChart and other readers index the first N slices by mesh number.
        // Keep those slices stable. Coarse ranges follow all base meshes.
        uint64_t previousEnd = 0;
        for (size_t i = 0; i < p.meshes.size(); ++i) {
            const auto &item = json.at("meshes").at(i);
            if (!item.contains("detail")) continue;
            auto &m = p.meshes[i];
            const auto &levels = item.at("detail");
            if (!levels.is_array() || levels.empty() || levels.size() > m.detail.cuts.size())
                throw std::runtime_error("Niveles WGA inválidos");
            uint64_t prior = m.indices;
            float cost = 0;
            for (const auto &level : levels) {
                if (!level.at("indexCount").is_number_unsigned() || !level.at("indexOffset").is_number_unsigned())
                    throw std::runtime_error("Formato de nivel WGA inválido");
                const auto n = level.at("indexCount").get<uint64_t>();
                const auto pos = level.at("indexOffset").get<uint64_t>();
                const auto errorMetric = level.at("error").get<float>();
                if (!n || n >= prior || n % 3 || pos % 16 || pos < previousEnd ||
                    !(errorMetric > cost && errorMetric <= 1))
                    throw std::runtime_error("Corte WGA inválido");
                const auto *data = region(pos, n * 4, true);
                for (uint64_t k = 0; k < n; ++k) {
                    uint32_t index;
                    std::memcpy(&index, data + k * 4, 4);
                    if (index >= m.vertices) throw std::runtime_error("Índice de nivel WGA inválido");
                }
                m.detail.cuts[m.detail.size++] = {{Uint32(source.indices.bytes), Uint32(n)}, errorMetric};
                source.indices.append(data, size_t(n * 4));
                prior = n;
                cost = errorMetric;
                previousEnd = pos + n * 4;
            }
        }
        for (const auto &item : json.at("clips")) {
            ActorClip c;
            c.name = item.at("name").get<std::string>();
            c.duration = item.at("duration").get<double>();
            c.rate = item.at("sampleRate").get<double>();
            c.frames = item.at("frames").get<Uint32>();
            c.layers = item.at("layers").get<Uint32>();
            c.loop = item.at("playback").get<std::string>() != "once";
            c.times = item.at("sampleTimes").get<std::vector<double>>();
            if (item.contains("emit")) {
                item.at("emit").get_to(c.emit);
                if (c.emit.size() != c.frames)
                    throw std::runtime_error("Muestras de invocación inválidas");
                for (const auto &pair : c.emit)
                    for (float v : pair)
                        if (!std::isfinite(v))
                            throw std::runtime_error("Emisor WGA inválido");
            }
            c.bones = item.at("bones").get<std::vector<std::string>>();
            for (const auto &a : item.at("attachments"))
                c.attachments.push_back(a.at("name").get<std::string>());
            if (c.name.empty() || !std::isfinite(c.duration) || c.duration <= 0 || !std::isfinite(c.rate) ||
                c.rate <= 0 || c.frames < 2 || c.frames > 10000 || !c.layers || c.layers > 5 ||
                c.times.size() != c.frames || c.bones.empty() || c.bones.size() + c.attachments.size() > 1024)
                throw std::runtime_error("Clip WGA inválido");
            for (size_t i = 0; i < c.times.size(); ++i)
                if (!std::isfinite(c.times[i]) || c.times[i] < 0 || c.times[i] >= c.duration ||
                    (i && c.times[i] <= c.times[i - 1]))
                    throw std::runtime_error("Tiempos WGA inválidos");
            const uint64_t floats =
                uint64_t(c.frames) * c.layers * (c.bones.size() + c.attachments.size()) * 16;
            if (item.at("matrixCount").get<uint64_t>() != floats / 16 ||
                (source.matrices.bytes / sizeof(float)) + floats > UINT32_MAX)
                throw std::runtime_error("Paleta WGA inválida");
            auto data = region(item.at("matricesOffset").get<uint64_t>(), floats * 4);
            c.baseFloat4 = Uint32((source.matrices.bytes / sizeof(float)) / 4);
            for (uint64_t j = 0; j < floats; ++j) {
                float f;
                std::memcpy(&f, data + j * 4, 4);
                if (!std::isfinite(f))
                    throw std::runtime_error("Paleta no finita");
            }
            if (c.name == "Tutorial_Idle" && item.contains("pointing")) {
                const auto &joints = item.at("pointing");
                if (!joints.is_array() || joints.size() != 6 || c.layers != 1 || !c.attachments.empty() ||
                    floats > 1024 * 1024 || std::abs(c.duration * c.rate - c.frames) > .001)
                    throw std::runtime_error("Datos de guía inválidos");
                auto rig = std::make_unique<GuardianRig>();
                for (size_t k = 0; k < 6; ++k) {
                    const auto &joint = joints.at(k);
                    auto &dst = rig->joints[k];
                    joint.at("index").get_to(dst.index);
                    joint.at("origin").get_to(dst.origin);
                    joint.at("axis").get_to(dst.axis);
                    const std::string part = k % 3 == 0 ? "Arm" : k % 3 == 1 ? "Forearm" : "Hand";
                    const std::string side = k < 3 ? "L" : "R";
                    if (dst.index >= c.bones.size() ||
                        (c.bones[dst.index] != part + side && c.bones[dst.index] != part + "." + side) ||
                        !std::isfinite(GuardianRig::dot(dst.origin, dst.origin)) ||
                        !(std::abs(GuardianRig::dot(dst.axis, dst.axis) - 1.f) < .01f))
                        throw std::runtime_error("Articulación de guía inválida");
                }
                rig->frames.resize(size_t(floats));
                std::memcpy(rig->frames.data(), data, size_t(floats) * 4);
                p.pointing = std::move(rig);
            }
            if (c.name == "Carry_Crate") measureCrate(p, source, c, data);
            source.matrices.append(data, size_t(floats * 4));
            p.clips.push_back(std::move(c));
        }
        if (p.clips.empty() || p.clips.size() > 128)
            throw std::runtime_error("Clips WGA ausentes");
        for (size_t i = 0; i < p.meshes.size(); ++i) {
            const auto &item = json.at("meshes").at(i);
            const bool eyelid = item.contains("blinkOffset");
            if (!eyelid && !item.contains("mouthOffset")) continue;
            auto &mesh = p.meshes[i];
            const size_t bytes = size_t(mesh.vertices)*(eyelid ? 4 : 1)*24;
            const auto *data = region(item.at(eyelid ? "blinkOffset" : "mouthOffset").get<uint64_t>(), bytes);
            for (size_t j = 0; j < bytes; j += sizeof(float)) {
                float delta;
                std::memcpy(&delta, data+j, sizeof(delta));
                if (!std::isfinite(delta)) throw std::runtime_error("Párpado WGA inválido");
            }
            if (eyelid) {
                mesh.blinkOffset = Uint32(source.matrices.bytes);
                // Closed shells span the sockets even when open lids fold into a point.
                for (int axis=0;axis<3;++axis) {
                    float lo=1e6f, hi=-1e6f;
                    for (size_t k=0;k<mesh.vertices;++k) {
                        float pos, delta;
                        std::memcpy(&pos,source.vertices.slices[i].data+k*60+axis*4,4);
                        std::memcpy(&delta,data+k*96+72+axis*4,4);
                        const float value=axis==0 ? std::abs(pos+delta) : pos+delta;
                        lo=std::min(lo,value); hi=std::max(hi,value);
                    }
                    p.eyeCentre[axis]=(lo+hi)*.5f;
                }
            } else mesh.mouthOffset = Uint32(source.matrices.bytes);
            source.matrices.append(data,bytes);
        }
        std::unordered_set<std::string> clipNames, meshNames;
        for (const auto &clip : p.clips) {
            if (!clipNames.insert(clip.name).second || clip.bones != p.clips[0].bones)
                throw std::runtime_error("Paletas incompatibles");
            std::unordered_set<std::string> names(clip.bones.begin(), clip.bones.end());
            if (names.size() != clip.bones.size() || names.count(""))
                throw std::runtime_error("Huesos WGA inválidos");
            for (const auto &name : clip.attachments)
                if (name.empty() || !names.insert(name).second)
                    throw std::runtime_error("Accesorio WGA inválido");
        }
        const auto &bones = p.clips.front().bones;
        size_t slot = 0;
        for (const char *name : {"mixamorigNeck", "mixamorigHead", "mixamorigHeadTop_End", "headfront"})
            p.lookJoints[slot++] = Uint32(std::find(bones.begin(), bones.end(), name) - bones.begin());
        const bool neck = p.lookJoints[0] < bones.size() && p.lookJoints[1] < bones.size();
        // All current worker palettes fit in one word. Leave unfamiliar rigs head-only.
        if (neck && bones.size() <= 32) {
            for (size_t i = 0; i < bones.size(); ++i) {
                const auto &name = bones[i];
                const auto bit = Uint32(1) << i;
                if (name == "mixamorigSpine" || name == "mixamorigSpine1") p.lowerSpine |= bit;
                else if (name == "mixamorigSpine2" || name == "headfront" || name == "mixamorigNeck" ||
                         name.rfind("mixamorigHead",0) == 0 || name.find("Shoulder") != std::string::npos ||
                         name.find("Arm") != std::string::npos || name.find("ForeArm") != std::string::npos ||
                         name.find("Hand") != std::string::npos) p.upperBody |= bit;
            }
        }
        // Estimate the neck centre once from strongly bound vertices during validation.
        std::array<double, 3> centre{};
        double mass = 0;
        for (size_t i = 0; i < p.meshes.size(); ++i) {
            const auto &mesh = p.meshes[i];
            if (mesh.name.empty() || !meshNames.insert(mesh.name).second)
                throw std::runtime_error("Nombre de malla WGA duplicado");
            if (!mesh.rigged)
                continue;
            const auto *v = source.vertices.slices[i].data;
            // Shared bind-space landmarks; a missing landmark disables the warp.
            if (mesh.name == "ActorFacialLids" || mesh.name == "WorkerOralAnatomy") {
                float low = 1e6f, high = -1e6f;
                for (Uint32 k = 0; k < mesh.vertices; ++k) {
                    float y;
                    std::memcpy(&y,v + size_t(k)*60 + 4,sizeof(y));
                    low = std::min(low,y);
                    high = std::max(high,y);
                }
                (mesh.name == "ActorFacialLids" ? p.eyeY : p.mouthY) = (low+high)*.5f;
            }
            for (Uint32 k = 0; k < mesh.vertices; ++k) {
                const auto *entry = v + size_t(k) * 60;
                float total = 0;
                for (int j = 0; j < 4; ++j) {
                    uint16_t bone;
                    float weight;
                    std::memcpy(&bone, entry + 32 + j * 2, 2);
                    std::memcpy(&weight, entry + 40 + j * 4, 4);
                    if (bone >= p.clips[0].bones.size() || !std::isfinite(weight) || weight < 0 || weight > 1)
                        throw std::runtime_error("Pesos WGA inválidos");
                    total += weight;
                    if (neck && bone == p.lookJoints[0] && weight > 0) {
                        // Some necks have no majority influence. Bias towards the strongest samples.
                        const double influence = double(weight) * weight * weight;
                        float pos[3];
                        std::memcpy(pos, entry, sizeof(pos));
                        const auto &m = mesh.bind;
                        for (int axis = 0; axis < 3; ++axis)
                            centre[axis] += influence * (m[axis]*pos[0] + m[axis+4]*pos[1] +
                                                         m[axis+8]*pos[2] + m[axis+12]);
                        mass += influence;
                    }
                }
                if (std::abs(total - 1) > 0.02f)
                    throw std::runtime_error("Pesos WGA no normalizados");
            }
        }
        if (mass > 0) {
            for (int axis = 0; axis < 3; ++axis) p.neckPivot[axis] = float(centre[axis] / mass);
            p.neckPivot[3] = 1;
        }
        // Old base ranges may share data. A detail cut must own its index bytes.
        if (hasDetail) {
            std::sort(ranges.begin(), ranges.end(),
                      [](const Range &a, const Range &b) { return a.begin < b.begin; });
            uint64_t end = 0, cutEnd = 0;
            for (const auto &r : ranges) {
                if (r.begin < (r.detail ? end : cutEnd))
                    throw std::runtime_error("Solapamiento de nivel WGA");
                end = std::max(end, r.end);
                if (r.detail) cutEnd = r.end;
            }
        }
        upload = std::move(source);
        out = std::move(p);
        return true;
    } catch (const std::exception &e) {
        error = e.what();
        return false;
    }
}

inline bool readActorPackage(const std::filesystem::path &path, ActorPackage &out,
                             ActorUpload &upload, std::string &error) {
    try {
        auto input = wild::resource::locate(path).stream(true);
        if (!input)
            throw std::runtime_error("No se pudo abrir " + path.u8string());
        auto size = input.tellg();
        if (size < 16 || uint64_t(size) > 512ull * 1024 * 1024)
            throw std::runtime_error("Tamaño WGA inválido");
        ActorUpload source;
        const size_t length = size_t(size);
        source.file.reset(new uint8_t[length]);
        source.fileLength = length;
        auto *bytes = source.file.get();
        input.seekg(0);
        if (!input.read(reinterpret_cast<char *>(bytes), std::streamsize(length)))
            throw std::runtime_error("WGA truncado");
        return decodeActorPackage(path.stem().u8string(), std::move(source), out, upload, error);
    } catch (const std::exception &e) {
        error = e.what();
        return false;
    }
}

#ifdef WILD_GUARDIAN_FACE_BANK
// Call while ActorUpload still owns the guardian WGA allocation. The bank owns only WGF bytes.
inline bool readGuardianFace(const std::filesystem::path &path, const ActorUpload &upload,
                             GuardianFaceBank &out, std::string &error) {
    try {
        if (!upload.file || upload.fileLength < 16 || upload.fileLength > 512ull * 1024 * 1024)
            throw std::runtime_error("WGA residente inválido");
        auto input = wild::resource::locate(path).stream(true);
        if (!input)
            throw std::runtime_error("WGF no disponible");
        auto n = input.tellg();
        if (n < 16 || uint64_t(n) > 16ull * 1024 * 1024)
            throw std::runtime_error("Tamaño WGF inválido");
        std::vector<uint8_t> bytes(size_t(n), 0);
        input.seekg(0);
        if (!input.read(reinterpret_cast<char *>(bytes.data()), std::streamsize(n)))
            throw std::runtime_error("WGF truncado");
        out = GuardianFaceBank::read(std::move(bytes), GuardianBytes{upload.file.get(), upload.fileLength});
        return true;
    } catch (const std::exception &e) {
        error = e.what();
        return false;
    }
}
#endif
