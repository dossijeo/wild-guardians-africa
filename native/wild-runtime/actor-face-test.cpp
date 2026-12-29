#include "actor-assets.h"
#include "actor-composition.h"
#include "guardian-emit.h"
#include "guardian-summon.h"
#include <iostream>
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
namespace {
using Point = std::array<float, 3>;
using namespace wild::render;
enum Spell { attack, shield, growth, multiply };

// Independent of castExpression. Sample either side of every open interval.
int channels(Spell spell, int ms) {
    auto active = [ms](int a, int b) { return a < ms && ms < b; };
    switch (spell) {
    case attack:   return active(40,1180);
    case shield:   return active(160,1370) + 2*active(990,1710);
    case growth:   return active(150,810) + 2*active(520,1770);
    case multiply: return 4*active(320,960) + 2*active(720,1820);
    }
    return 0;
}

void checkFace(const PreparedActor &prepared, const GuardianFaceBank &bank, int expected, bool guide) {
    check(bool(prepared.surface.speech)==guide, "speech ownership");
    int mask = 0, visemes = 0, draws = 0;
    actorMeshes(prepared, MaterialPass::all, [&](const ActorDraw &draw) {
        // The pose is borrowed only for this callback.
        ++draws;
        if (!guide && !expected) check(!draw.face, "inactive cast still using facial path");
        if (!draw.face) return;
        const auto &name = prepared.sample.asset->meshes.at(draw.mesh).name;
        for (unsigned i=0; i<draw.face->count; ++i) {
            const auto &t = draw.face->targets[i];
            const std::string *key = nullptr;
            for (const auto &mesh : bank.meshes) if (mesh.name==name)
                for (const auto &option : mesh.targets) if (option.offset==t.offset) key=&option.name;
            check(key && t.weight>0 && t.weight<=1, "invalid expression target");
            if (guide) {
                if (key->find("viseme_")==0) ++visemes;
                continue;
            }
            const int bit = *key=="focus" ? 1 : *key=="joy" ? 2 : *key=="surprise" ? 4 : 0;
            check(name=="Guardian" && bit && !(mask&bit), "spell borrowed a blink or viseme");
            mask |= bit;
        }
    });
    check(draws==4, "missing guardian mesh");
    check(mask==expected && visemes==(guide ? 18 : 0), "wrong spell window or lost guide mouth");
}

void checkRays(const std::vector<DefenseVertex> &v, Spell spell, int ms, const ActorClip &clip, int side) {
    const bool active = ms < (spell==attack ? 520 : 1250);
    const size_t rays = !active ? 0 : spell==attack ? 1 : spell==shield ? 2 :
                        spell==multiply ? 8 : ms<520 ? 36 : 41;
    check(v.size()==24*rays, "beam window or topology");
    if (!active) return;
    auto end = [&](size_t ray, bool start=false) {
        const auto &a=v[24*ray+(start ? 0 : 2)], &b=v[24*ray+(start ? 1 : 5)];
        return Point{(a.x+b.x)*.5f,(a.y+b.y)*.5f,(a.z+b.z)*.5f};
    };
    auto nearPoint = [](Point a, Point b, const char *why) {
        for (int j=0;j<3;++j) check(std::abs(a[j]-b[j])<.00002f,why);
    };
    const Point target{1.f+3.f*side, 2.f, 2.f};
    // At 175 ms the right-hand attack has started but its tail has not moved.
    if (ms==175) for (int hand=spell==attack ? 1 : 0;hand<2;++hand) {
        auto local = [&](int j) {
            const int k=3*hand+j;
            return 2.4f*(.75f*clip.emit[5][k]+.25f*clip.emit[6][k]);
        };
        Point socket{1.f+.8f*local(0)+side*.6f*local(2), 5.f+local(1),
                     -2.f-side*.6f*local(0)+.8f*local(2)};
        const size_t first=hand*(spell==growth ? 18 : spell==multiply ? 4 : spell==attack ? 0 : 1);
        nearPoint(end(first,true),socket,"wrong hand or fractional emit key");
        if (spell==attack) {
            for (int j=0;j<3;++j) socket[j]+=.35f*(target[j]-socket[j]);
            nearPoint(end(0),socket,"attack front before hit");
        }
    }
    if (spell==attack && ms>=240) nearPoint(end(0),target,"attack missed contact");
    if (spell==shield) for (int i : {0,1}) nearPoint(end(i),target,"shield missed contact");
    if (spell==growth && ms>=520)
        for (int i : {17,35}) nearPoint(end(i),target,"growth missed contact");
    if (spell==multiply) {
        Point centre{};
        for (int i : {1,2,3,5,6,7}) {
            auto p=end(i);
            if (ms>=350) check(std::abs(std::hypot(p[0]-target[0],p[2]-target[2])-.65f)<.00002f,
                               "multiply ring radius");
            for (int j=0;j<3;++j) centre[j]+=p[j]/6;
        }
        nearPoint(centre,target,"multiply missed contact");
    }
}

void castHandoff(const ActorPackage &asset, const GuardianFaceBank &bank) {
    GuardianFaceFrame speech{};
    speech.visemes.fill(.1);
    speech.blink=.5;
    speech.expression="joy";
    speech.expressionWeight=.7;
    const ActorSurface surface{-1,-1,true,false,0,&bank,&speech};
    PreparedActor prepared;
    WorldActor guide;
    guide.model="guardian";
    guide.id="tutorial-guide";
    guide.clip="Tutorial_Idle";
    std::vector<WorldEffect> effects(1);
    std::vector<DefenseVertex> vertices;
    auto speak = [&] {
        check(prepared.prepare(wild::actors::guardianId,asset,guide,nullptr,surface),"guide preparation");
        checkFace(prepared,bank,0,true);
    };
    const char *kinds[]{"attack","shield","growth","multiply"};
    const char *clips[]{"Spell_Attack","Spell_Shield","Spell_Grow","Spell_Multiply"};
    for (Spell spell : {attack,shield,growth,multiply}) for (int side : {-1,1}) {
        const nlohmann::json gesture{{"at",7.5},{"kind",kinds[spell]},
            {"origin",{{"x",1},{"y",5},{"z",-2}}},{"contact",{{"x",1+3*side},{"y",2},{"z",2}}}};
        WorldActor actor;
        speak();
        for (int ms : {0,40,41,150,151,160,161,175,210,239,240,320,321,350,519,520,521,720,721,
                       809,810,959,960,990,991,1179,1180,1249,1250,1369,1370,1709,1710,1769,1770,
                       1819,1820,2000,2199,2200}) {
            for (bool acting : {true,false}) {
                auto &e=effects[0];
                check(readGuardianSummon(gesture,7.5+ms*.001,[](float,float){return 0.f;},acting,actor,e),
                      "spell publication");
                if (ms==2200) {
                    check(actor.id.empty() && e.kind.empty(),"expired spell");
                    continue;
                }
                check(actor.clip==clips[spell] && actor.id=="summoned-guardian" && actor.time==e.age &&
                      std::abs(e.age-ms*.001)<1e-6,"spell identity or clock");
                check(prepared.prepare(wild::actors::guardianId,asset,actor,nullptr,surface),"cast preparation");
                checkFace(prepared,bank,acting ? channels(spell,ms) : 0,false);
                const auto &sample=prepared.sample;
                const auto &clip=*sample.clip;
                if (ms==175) {
                    const auto stride=4*(clip.bones.size()+clip.attachments.size());
                    check(clip.emit.size()==66 && sample.lowerA==clip.baseFloat4+5*stride &&
                          sample.lowerB==clip.baseFloat4+6*stride && std::abs(sample.fraction-.25f)<.00001f,
                          "spell body and socket clocks disagree");
                }
                for (float distance : {8.f,34.f}) {
                    vertices.clear();
                    appendGuardianBeams(vertices,actor,asset,effects,distance);
                    checkRays(vertices,spell,ms,clip,side);
                }
                if (ms==175) {
                    // Keep the spell clip and effect to isolate the ID guard.
                    actor.id=guide.id;
                    vertices.clear();
                    appendGuardianBeams(vertices,actor,asset,effects,8.f);
                    check(vertices.empty(),"tutorial guide emitted spell rays");
                }
            }
        }
        speak();
    }
}
} // namespace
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
        castHandoff(p, bank);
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
