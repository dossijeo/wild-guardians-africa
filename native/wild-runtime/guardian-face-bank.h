#pragma once
#include "guardian-face-sample.h"
#include <cstdint>
#include <cstring>
#include <iomanip>
#include <set>
#include <sstream>

// Non-owning byte view; caller keeps the WGA allocation alive for read().
struct GuardianBytes {
    const uint8_t *ptr;
    size_t len;
    const uint8_t *data() const { return ptr; }
    size_t size() const { return len; }
    uint8_t operator[](size_t i) const { return ptr[i]; }
    const uint8_t *begin() const { return ptr; }
};
#if defined(_WIN32)
// Hash input in place: no second WGA allocation. Windows CNG is supplied by the OS.
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
// BCrypt requires the Windows type declarations above.
#include <bcrypt.h>
inline std::string guardianSha256(GuardianBytes input) {
    std::vector<uint8_t> object;
    struct Handles {
        BCRYPT_ALG_HANDLE alg = nullptr;
        BCRYPT_HASH_HANDLE hash = nullptr;
        ~Handles() {
            if (hash)
                BCryptDestroyHash(hash);
            if (alg)
                BCryptCloseAlgorithmProvider(alg, 0);
        }
    } h;
    auto ok = [](NTSTATUS status) {
        if (status < 0)
            throw std::runtime_error("BCrypt SHA-256 failed");
    };
    ok(BCryptOpenAlgorithmProvider(&h.alg, BCRYPT_SHA256_ALGORITHM, nullptr, 0));
    DWORD size = 0, got = 0;
    ok(BCryptGetProperty(h.alg, BCRYPT_OBJECT_LENGTH, reinterpret_cast<PUCHAR>(&size), sizeof(size), &got,
                         0));
    object.resize(size);
    ok(BCryptCreateHash(h.alg, &h.hash, object.data(), size, nullptr, 0, 0));
    for (size_t p = 0; p < input.size();) {
        ULONG n = static_cast<ULONG>(std::min<size_t>(input.size() - p, 0x40000000u));
        ok(BCryptHashData(h.hash, const_cast<PUCHAR>(input.data() + p), n, 0));
        p += n;
    }
    uint8_t digest[32];
    ok(BCryptFinishHash(h.hash, digest, sizeof(digest), 0));
    std::ostringstream s;
    s << std::hex << std::setfill('0');
    for (auto x : digest)
        s << std::setw(2) << unsigned(x);
    return s.str();
}
#elif defined(__ANDROID__)
#include <SDL3/SDL_system.h>
#include <jni.h>
// The asset loader may run off the main thread. The VM reads the resident
// model through a direct buffer that is scoped to this synchronous call.
inline std::string guardianSha256(GuardianBytes input) {
    auto *env = static_cast<JNIEnv *>(SDL_GetAndroidJNIEnv());
    if (!env || env->ExceptionCheck()) throw std::runtime_error("Android JNI unavailable");
    auto check = [env](bool ok) {
        if (env->ExceptionCheck()) {
            env->ExceptionClear();
            throw std::runtime_error("Android SHA-256 failed");
        }
        if (!ok) throw std::runtime_error("Android SHA-256 unavailable");
    };
    check(env->PushLocalFrame(12) == JNI_OK);
    struct Frame {
        JNIEnv *env;
        ~Frame() { env->PopLocalFrame(nullptr); }
    } frame{env};
    auto type = env->FindClass("java/security/MessageDigest");
    check(type != nullptr);
    auto factory = env->GetStaticMethodID(type, "getInstance", "(Ljava/lang/String;)Ljava/security/MessageDigest;");
    check(factory != nullptr);
    auto update = env->GetMethodID(type, "update", "(Ljava/nio/ByteBuffer;)V");
    check(update != nullptr);
    auto finish = env->GetMethodID(type, "digest", "()[B");
    check(finish != nullptr);
    auto algorithm = env->NewStringUTF("SHA-256");
    check(algorithm != nullptr);
    auto digest = env->CallStaticObjectMethod(type, factory, algorithm);
    check(digest != nullptr);
    auto bytes = env->NewDirectByteBuffer(const_cast<uint8_t *>(input.data()), static_cast<jlong>(input.size()));
    check(bytes != nullptr);
    env->CallVoidMethod(digest, update, bytes);
    check(true);
    auto result = static_cast<jbyteArray>(env->CallObjectMethod(digest, finish));
    check(result != nullptr);
    check(env->GetArrayLength(result) == 32);
    jbyte value[32];
    env->GetByteArrayRegion(result, 0, 32, value);
    check(true);
    std::ostringstream s;
    s << std::hex << std::setfill('0');
    for (auto x : value) s << std::setw(2) << unsigned(static_cast<uint8_t>(x));
    return s.str();
}
#endif
struct GuardianMorphTarget {
    std::string name;
    size_t offset, length;
};
struct GuardianMorphMesh {
    std::string name;
    size_t vertexCount, indexCount;
    std::vector<GuardianMorphTarget> targets;
};
class GuardianFaceBank {
    static uint32_t u32(GuardianBytes b, size_t p) {
        if (p > b.size() || b.size() - p < 4)
            throw std::runtime_error("Truncated header");
        return uint32_t(b[p]) | (uint32_t(b[p + 1]) << 8) | (uint32_t(b[p + 2]) << 16) |
               (uint32_t(b[p + 3]) << 24);
    }
    static nlohmann::json header(GuardianBytes b, const char *magic, size_t &base) {
        if (b.size() < 16 || std::memcmp(b.data(), magic, 4) || u32(b, 4) != 1)
            throw std::runtime_error("Invalid asset header");
        size_t len = u32(b, 8);
        base = u32(b, 12);
        if (len > 16 * 1024 * 1024 || base < 16 || len > base - 16 || base > b.size())
            throw std::runtime_error("Invalid asset offsets");
        return nlohmann::json::parse(b.begin() + 16, b.begin() + 16 + len);
    }

  public:
    std::vector<uint8_t> bytes;
    size_t payload = 0;
    std::vector<GuardianMorphMesh> meshes;
    GuardianFaceUnit voices;
#if defined(_WIN32) || defined(__ANDROID__)
    static GuardianFaceBank read(std::vector<uint8_t> face, const std::vector<uint8_t> &wga) {
        return read(std::move(face), GuardianBytes{wga.data(), wga.size()});
    }
    static GuardianFaceBank read(std::vector<uint8_t> face, GuardianBytes wga) {
        if (!wga.ptr || face.size() > 16u * 1024 * 1024)
            throw std::runtime_error("Invalid asset size");
        return decode(std::move(face), wga, guardianSha256(wga), 0);
    }
#endif
    // Browser Web Crypto computes the WGA digest asynchronously over the
    // pending upload. The prefix shares the WGF allocation, not its offsets.
    static GuardianFaceBank readWeb(std::vector<uint8_t> face, GuardianBytes wga) {
        if (!wga.ptr || face.size() < 48 || face.size() > 32 + 16u * 1024 * 1024)
            throw std::runtime_error("Invalid guardian web upload");
        std::string digest;
        digest.reserve(64);
        constexpr char hex[] = "0123456789abcdef";
        for (size_t i = 0; i < 32; ++i) {
            digest.push_back(hex[face[i] >> 4]);
            digest.push_back(hex[face[i] & 15]);
        }
        return decode(std::move(face), wga, digest, 32);
    }

  private:
    static GuardianFaceBank decode(std::vector<uint8_t> face, GuardianBytes wga, const std::string &digest,
                                   size_t prefix) {
        GuardianFaceBank result;
        size_t start = 0, wb = 0;
        GuardianBytes fv{face.data() + prefix, face.size() - prefix};
        auto j = header(fv, "WGF1", start), w = header(wga, "WGA1", wb);
        if (start % 16 || j.at("version") != 1 || w.at("id") != "guardian" || j.at("wgaSha256") != digest)
            throw std::runtime_error("WGA mismatch");
        start += prefix;
        std::set<std::string> names;
        std::vector<std::pair<size_t, size_t>> spans;
        for (const auto &m : j.at("meshes")) {
            GuardianMorphMesh out;
            out.name = m.at("name");
            out.vertexCount = m.at("vertexCount");
            out.indexCount = m.at("indexCount");
            if (!names.insert(out.name).second || !out.vertexCount)
                throw std::runtime_error("Invalid mesh");
            bool match = false;
            for (const auto &wm : w.at("meshes"))
                if (wm.at("name") == out.name && wm.at("vertexCount") == out.vertexCount &&
                    wm.at("indexCount") == out.indexCount) {
                    if (match)
                        throw std::runtime_error("Ambiguous WGA mesh");
                    match = true;
                }
            if (!match)
                throw std::runtime_error("Missing WGA mesh");
            std::set<std::string> targets;
            for (const auto &t : m.at("targets")) {
                GuardianMorphTarget q{t.at("name"), t.at("offset"), t.at("length")};
                if (!targets.insert(q.name).second || out.vertexCount > SIZE_MAX / 24 ||
                    q.length != out.vertexCount * 24 || q.offset % 4 || q.offset > face.size() - start ||
                    q.length > face.size() - start - q.offset)
                    throw std::runtime_error("Invalid target");
                spans.emplace_back(q.offset, q.offset + q.length);
                out.targets.push_back(q);
            }
            result.meshes.push_back(std::move(out));
        }
        std::sort(spans.begin(), spans.end());
        size_t end = 0;
        for (auto s : spans) {
            if (s.first != end)
                throw std::runtime_error("Overlapping or missing target data");
            end = s.second;
        }
        if (end != face.size() - start || result.meshes.size() != 4)
            throw std::runtime_error("Truncated morph bank");
        for (size_t i = start; i < face.size(); i += 4) {
            float value;
            std::memcpy(&value, face.data() + i, 4);
            if (!std::isfinite(value))
                throw std::runtime_error("Non-finite morph delta");
        }
        result.voices = GuardianFaceUnit::fromJson(j);
        result.payload = start;
        result.bytes = std::move(face);
        return result;
    }

  public:
    // Returns actual target weights; shells are triangular, not additive duplicates.
    static double weight(const GuardianFaceFrame &f, const GuardianMorphMesh &mesh, const std::string &n) {
        const std::string prefix = "viseme_";
        if (n.rfind(prefix, 0) == 0 && n.size() == prefix.size() + 1) {
            auto i = std::string("ABCDEFGHX").find(n.back());
            return i == std::string::npos ? 0 : f.visemes[i];
        }
        if (n == f.expression)
            return f.expressionWeight;
        for (auto side : {std::string("blink_L"), std::string("blink_R")}) {
            if (n == side) {
                bool shells = true;
                for (auto step : {"25", "50", "75"}) {
                    bool found = false;
                    for (const auto &t : mesh.targets)
                        if (t.name == side + "_" + step)
                            found = true;
                    shells = shells && found;
                }
                return shells ? std::max(0., 1. - std::abs(f.blink - 1.) * 4.) : f.blink;
            }
            if (n.rfind(side + "_", 0) == 0) {
                auto suffix = n.substr(side.size() + 1);
                if (suffix == "25" || suffix == "50" || suffix == "75")
                    return std::max(0., 1. - std::abs(f.blink - std::stoi(suffix) / 100.) * 4.);
            }
        }
        return 0.;
    }
};
