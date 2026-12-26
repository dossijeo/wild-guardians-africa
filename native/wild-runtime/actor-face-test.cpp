#include "actor-assets.h"
#include <iostream>
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
int main(int argc, char **argv) {
    try {
        if (argc != 3)
            throw std::runtime_error("args");
        ActorUpload u;
        ActorPackage p;
        std::string e;
        if (!readActorPackage(argv[1], p, u, e))
            throw std::runtime_error(e);
        auto ptr = u.file.get();
        auto len = u.fileLength;
        check(ptr && len > 16, "missing resident bytes");
        GuardianFaceBank bank;
        if (!readGuardianFace(argv[2], u, bank, e))
            throw std::runtime_error(e);
        check(u.file.get() == ptr && u.fileLength == len, "WGA changed");
        check(bank.meshes.size() == 4, "missing meshes");
        std::ifstream in(argv[2], std::ios::binary);
        std::vector<uint8_t> v{std::istreambuf_iterator<char>(in), {}};
        auto expected = GuardianFaceBank::read(v, GuardianBytes{ptr, len});
        check(expected.bytes == bank.bytes, "bank changed");
        const auto digest = guardianSha256({ptr, len});
        std::vector<uint8_t> face(32);
        for (size_t i = 0; i < 32; ++i)
            face[i] = uint8_t(std::stoul(digest.substr(i * 2, 2), nullptr, 16));
        face.insert(face.end(), v.begin(), v.end());
        auto web = GuardianFaceBank::readWeb(face, {ptr, len});
        check(web.payload == bank.payload + 32 && web.meshes.size() == 4 &&
                  std::equal(web.bytes.begin() + web.payload, web.bytes.end(),
                             bank.bytes.begin() + bank.payload, bank.bytes.end()),
              "Web upload payload differs");
        face[0] ^= 1;
        bool mismatch = false;
        try {
            GuardianFaceBank::readWeb(std::move(face), {ptr, len});
        } catch (const std::runtime_error &) {
            mismatch = true;
        }
        check(mismatch, "Mismatched guardian actor digest accepted");
        auto bad = v;
        auto at = bank.payload;
        bad[at] = 0;
        bad[at + 1] = 0;
        bad[at + 2] = 0xc0;
        bad[at + 3] = 0x7f;
        bool failed = false;
        try {
            GuardianFaceBank::read(std::move(bad), GuardianBytes{ptr, len});
        } catch (...) {
            failed = true;
        }
        check(failed, "NaN accepted");
        bad = v;
        bad[12] = 0xff;
        bad[13] = 0xff;
        bad[14] = 0xff;
        bad[15] = 0x7f;
        failed = false;
        try {
            GuardianFaceBank::read(std::move(bad), GuardianBytes{ptr, len});
        } catch (...) {
            failed = true;
        }
        check(failed, "invalid offset accepted");
        failed = false;
        try {
            GuardianFaceBank::read(v, GuardianBytes{ptr, len - 1});
        } catch (...) {
            failed = true;
        }
        check(failed, "truncated WGA accepted");
        failed = false;
        try {
            GuardianFaceBank::read(v, GuardianBytes{nullptr, len});
        } catch (...) {
            failed = true;
        }
        check(failed, "null WGA accepted");
        std::cout << "resident WGA bytes=" << len << " WGF bytes=" << bank.bytes.size()
                  << " unchanged allocation; NaN/truncation/null rejected\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
