#include "guardian-facial-pose.h"
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <vector>
static void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
static std::vector<uint8_t> load(const std::filesystem::path &p) {
    std::ifstream f(p, std::ios::binary);
    check(bool(f), "asset missing");
    return {std::istreambuf_iterator<char>(f), {}};
}
static GuardianFacialPose reference(const GuardianFaceBank &bank, const std::string &mesh,
                                    const wild::acting::CastExpression &cast,
                                    const GuardianFaceFrame *speech) {
    GuardianFacialPose face{};
    for (const auto &part : bank.meshes) {
        if (part.name != mesh)
            continue;
        for (const auto &target : part.targets) {
            float w = cast     ? cast.weight(target.name)
                      : speech ? float(GuardianFaceBank::weight(*speech, part, target.name))
                               : 0.f;
            if (w > 0 && face.count < 16)
                face.targets[face.count++] = {uint32_t(target.offset), w, {}};
        }
        break;
    }
    return face;
}
static void compare(const GuardianFaceBank &b, const std::string &mesh, const wild::acting::CastExpression &c,
                    const GuardianFaceFrame *f) {
    auto a = guardianFacialPose(b, mesh, c, f), r = reference(b, mesh, c, f);
    check(std::memcmp(&a, &r, sizeof a) == 0, "legacy mismatch");
}
int main(int argc, char **argv) {
    try {
        check(argc == 2, "expected actors directory");
        const std::filesystem::path dir = argv[1];
        auto bank = GuardianFaceBank::read(load(dir / "guardian.wgf"), load(dir / "guardian.wga"));
        check(bank.meshes.size() == 4, "real meshes");
        GuardianFaceFrame speech{};
        speech.visemes = {.2, .3, .4, .5, .6, .7, .8, .9, 1};
        speech.blink = .5;
        speech.expression = "joy";
        speech.expressionWeight = .75;
        bool foundSpeech = false, foundCast = false;
        for (const auto &m : bank.meshes) {
            auto pose = guardianFacialPose(bank, m.name, {}, &speech);
            const float scale = float(guideLidScale(.22f));
            auto aimed = guardianFacialPose(bank, m.name, {}, &speech, scale);
            auto expected = reference(bank, m.name, {}, &speech);
            for (unsigned j = 0; j < expected.count; ++j)
                for (const auto &t : m.targets)
                    if (expected.targets[j].offset == t.offset && t.name.compare(0,6,"blink_") == 0)
                        expected.targets[j].weight *= scale;
            check(!std::memcmp(&aimed, &expected, sizeof aimed), "guide lid targets");
            check(scale > .17f && scale < .19f && guideLidScale(0) == 1, "guide lids");
            foundSpeech |= pose.count > 0;
            compare(bank, m.name, {}, &speech);
            compare(bank, m.name, {}, nullptr);
            for (auto clip : {"Spell_Attack", "Spell_Shield", "Spell_Grow", "Spell_Multiply"})
                for (float t : {0.f, .3f, .6f, 1.f, 1.4f, 2.2f}) {
                    auto c = wild::acting::castExpression(clip, t);
                    compare(bank, m.name, c, &speech);
                    auto p = guardianFacialPose(bank, m.name, c, &speech);
                    if (c && p.count)
                        foundCast = true;
                }
        }
        check(foundSpeech && foundCast, "real samples empty");
        check(guardianFacialPose(bank, "missing", {}, &speech).count == 0, "missing mesh");
        GuardianFaceBank synthetic;
        GuardianMorphMesh mesh{};
        mesh.name = "limit";
        for (unsigned i = 0; i < 20; i++)
            mesh.targets.push_back({"focus", i * 16, 0});
        synthetic.meshes.push_back(mesh);
        wild::acting::CastExpression cast{.5f, 0, 0};
        auto p = guardianFacialPose(synthetic, "limit", cast, &speech);
        check(p.count == 16, "capacity");
        for (unsigned i = 0; i < 16; i++)
            check(p.targets[i].offset == i * 16 && p.targets[i].weight == .5f && p.targets[i].pad[0] == 0 &&
                      p.targets[i].pad[1] == 0,
                  "target");
        check(p.pad[0] == 0 && p.pad[1] == 0 && p.pad[2] == 0, "header padding");
        std::cout << "guardian facial pose release tests passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
