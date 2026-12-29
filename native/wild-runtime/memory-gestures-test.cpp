#include "guardian-voice-pose.h"
#include "tutorial-guardian-gestures.h"
#include "guide-palette.h"
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <vector>
static void check(bool b, const char *m) {
    if (!b)
        throw std::runtime_error(m);
}
static std::vector<uint8_t> read(const std::filesystem::path &p) {
    std::ifstream f(p, std::ios::binary | std::ios::ate);
    if (!f)
        throw std::runtime_error("file missing");
    auto n = f.tellg();
    std::vector<uint8_t> b(static_cast<size_t>(n));
    f.seekg(0);
    if (!f.read(reinterpret_cast<char *>(b.data()), n))
        throw std::runtime_error("read failed");
    return b;
}
template <class F> static void reject(F f, const char *m) {
    bool failed = false;
    try {
        f();
    } catch (...) {
        failed = true;
    }
    check(failed, m);
}
int main(int argc, char **argv) {
    try {
        check(argc == 4, "paths");
        auto tracks = read(argv[1]), gesture = read(argv[2]);
        ActorPackage p;
        ActorUpload u;
        std::string err;
        if (!readActorPackage(std::filesystem::path(argv[3]), p, u, err) || p.clips.empty())
            throw std::runtime_error("guardian model: " + err);
        const auto &bones = p.clips.front().bones;
        auto file = GuardianVoicePose::load(argv[1], &bones),
             memory = GuardianVoicePose::loadMemory(tracks.data(), tracks.size(), &bones);
        for (float t : {0.f, .2f, 2.f, 20.f})
            for (const char *name : {"Explain", "Warning", "Enthusiasm"})
                for (float weight : {0.f, .4f, 1.f}) {
                    std::vector<float> a, b;
                    file.sample(a, t, name, .3, weight, false, true, 1);
                    memory.sample(b, t, name, .3, weight, false, true, 1);
                    check(a == b, "voice pose mismatch");
                }
        auto f = GuardianGestureBank::load(argv[2]),
             m = GuardianGestureBank::loadMemory(gesture.data(), gesture.size());
        check(f.voices() == m.voices() && f.voices() > 0, "voices mismatch");
        const auto idle = std::find_if(p.clips.begin(), p.clips.end(),
                                       [](const auto &clip) { return clip.name == "Tutorial_Idle"; });
        check(idle != p.clips.end() && p.pointing, "missing pointer");
        const auto cue = m.sample("ES_02", "es", 6.42, 6.42, true, false);
        check(cue && cue->gestureWeight > 0, "missing spoken gesture");
        std::vector<float> composed, expected, pointing;
        // ES_03 starts celebrating behind Explain. The authored gesture is
        // already settling by the time the portrait reaches full weight.
        {
            auto visible = m.sample("ES_03","es",1.9,1.9,true,false).value();
            auto disk = f.sample("ES_03","es",1.9,1.9,true,false).value();
            check(visible.accentDelay == disk.accentDelay && std::abs(visible.accentDelay-.2052f)<1e-5f &&
                  std::abs(visible.gestureTime-4.*.913/1.5)<1e-5 && visible.gestureWeight==1.f,
                  "hidden celebration changed track time or lost lift");
            const auto u = float(visible.gestureTime/4.)-visible.accentDelay;
            const auto a = wild::acting::accent(visible.clip,u,1.f,0,visible.phrase);
            check(a.pitch<-.095f && a.innerTips>.13f && a.tips<.14f,"celebration accents out of order");
            auto original = visible;
            original.accentDelay = 0;
            auto compare = [&](const wild::GuideFlight *flight) {
                check(wild::guidePalette(composed,*idle,p.pointing.get(),&memory,&visible,1.9f,flight) &&
                      wild::guidePalette(expected,*idle,p.pointing.get(),&file,&original,1.9f,flight),
                      "missing celebration");
            };
            compare(nullptr);
            check(composed.size()==37*16 && expected.size()==composed.size(),"celebration rig");
            auto same = [&](int joint) {
                return std::equal(composed.begin()+16*joint,composed.begin()+16*(joint+1),
                                  expected.begin()+16*joint);
            };
            check(same(0) && same(1) && same(15) && same(19) && !same(2) && !same(6) &&
                  !same(16) && !same(20),"unexpected celebration pose");
            wild::GuideFlight aim{0,1,0,0,2.4f,1.9f,1,2,0,3};
            compare(&aim);
            check(composed==expected,"celebration moved full aim");
            check(!m.sample("ES_03","es",14,14,true,false)->accentDelay &&
                  !m.sample("ES_03","es",1.9,1.9,true,true)->accentDelay &&
                  !m.sample("ES_03","es",1.9,1.9,false,false)->accentDelay &&
                  !m.sample("ES_20","es",7,7,true,false)->accentDelay,
                  "accent delay leaked outside a clipped celebration");
        }
        wild::GuideFlight launch{0, 1, 0, 0, 2.4f, 6.42f, 0, 2, 0, 3};
        check(wild::guidePalette(expected, *idle, p.pointing.get(), &file, &*cue, launch.time, nullptr) &&
                  wild::guidePalette(composed, *idle, p.pointing.get(), &memory, &*cue, 0, &launch) &&
                  composed == expected, "speech popped on takeoff");
        launch.tilt = .72f;
        check(wild::guidePalette(composed, *idle, p.pointing.get(), &memory, &*cue, 0, &launch),
              "tilted takeoff rejected");
        for (size_t i=0; i<composed.size(); i+=4) {
            check(composed[i] == expected[i] && composed[i+3] == expected[i+3] &&
                  std::abs(std::hypot(composed[i+1],composed[i+2]) -
                           std::hypot(expected[i+1],expected[i+2])) < .00001f, "takeoff stretched the rig");
        }
        launch.tilt = 0;
        launch.weight = .5f;
        file.sample(expected, launch.time, cue->clip, cue->gestureTime, cue->gestureWeight, false, true,
                    cue->explanation, cue->phrase, .5f);
        p.pointing->point(expected.data(), wild::guideAim<GuardianRig::Vec>(launch), .5f, true);
        check(wild::guidePalette(composed, *idle, p.pointing.get(), &memory, &*cue, 0, &launch) &&
                  composed.size() == expected.size(), "partial aim lost speech");
        for (size_t j = 0; j < composed.size(); ++j)
            if (j / 16 < 2 || j / 16 > 12)
                check(composed[j] == expected[j], "glance changed pointing or body");
        using Rig = GuardianRig;
        auto at = [](const std::vector<float> &pose, int j, Rig::Vec origin) {
            return Rig::transform(pose.data() + 16 * j, origin, 1);
        };
        auto neck = Rig::Vec{0, .13f, 0};
        auto drift = Rig::sub(at(composed, 2, neck), at(expected, 2, neck));
        check(Rig::dot(drift,drift) < 1e-12f, "glance displaced the neck");
        for (int j : {2,3,4}) {
            auto forward = [](const std::vector<float> &pose, int joint) {
                return Rig::transform(pose.data() + 16 * joint, {0,0,1}, 0);
            };
            auto look = forward(composed,j), prior = forward(expected,j);
            check(look[0] > prior[0] && look[1] < prior[1], "guide ignored the indicated crop");
        }
        // High orbit over a new village roof. Keep the actual planting
        // point, both arm chains and blink ownership unchanged.
        {
            struct Rect {float x,y,w,h;};
            struct Camera {float x,y,z,yaw,pitch,distance;};
            auto atPitch = [](float pitch, float age, bool reduced=false) {
                const Camera cam{82.5f,.18f,7.5f,3.08f,pitch,25};
                return wild::guideFlight(cam.x,.025f,cam.z,cam,1920,1080,Rect{12,810,200,200},
                                         age,1.9f,reduced,[](float,float){return 0.f;});
            };
            auto steep=atPitch(1.2138f,1.f);
            check(!atPitch(.72f,1.f).viewerLift && !atPitch(1.2138f,.48f).viewerLift &&
                  !atPitch(1.2138f,1.f,true).viewerLift && steep.viewerLift>.28f &&
                  steep.viewerLift<=.32f,"guide missed viewer elevation");
            auto baseline=steep;
            baseline.viewerLift=0;
            const auto body=m.sample("ES_03","es",1.9,1.9,true,false).value();
            for (bool talking : {false,true}) {
                std::vector<float> up,flat;
                float glance=1;
                check(wild::guidePalette(up,*idle,p.pointing.get(),&memory,talking?&body:nullptr,0,&steep,&glance)
                      && wild::guidePalette(flat,*idle,p.pointing.get(),&memory,talking?&body:nullptr,0,&baseline)
                      && up.size()==37*16 && up.size()==flat.size() && !glance,"guide held downward gaze");
                for (int j=0;j<37;++j) {
                    if (j<2 || j>12)
                        check(std::equal(up.begin()+16*j,up.begin()+16*(j+1),flat.begin()+16*j),
                              "return glance altered pointing");
                    if (j>=2 && j<=4)
                        check(up[16*j+9]>flat[16*j+9]+.23f,"head or eyes missed the viewer");
                }
                const auto &hand=p.pointing->joints[5];
                const auto *matrix=up.data()+16*hand.index;
                const auto axis=Rig::unit(Rig::transform(matrix,hand.axis,0));
                const auto target=Rig::unit(Rig::sub(wild::guideAim<Rig::Vec>(steep),
                                                    Rig::transform(matrix,hand.origin,1)));
                check(Rig::dot(axis,target)>.99999f,"finger missed the planting marker");
            }
        }
        auto mirror = launch;
        mirror.targetX = -launch.targetX;
        check(wild::guidePalette(pointing, *idle, p.pointing.get(), &memory, &*cue, 0, &mirror) &&
              pointing[2*16+8] < expected[2*16+8], "guide looked away on the left");
        auto wrongRig = *idle;
        wrongRig.bones[4] = "unknown";
        pointing = expected;
        wild::guideLook(pointing.data(), wrongRig, wild::guideAim<Rig::Vec>(launch), .5f);
        check(pointing == expected, "glance accepted an unknown eye chain");
        wild::guideLook(expected.data(), *idle, wild::guideAim<Rig::Vec>(launch), .5f);
        check(composed == expected, "partial aim lost speech or gaze");
        for (float x : {-2.f, -.01f, 0.f, .01f, 2.f}) {
            wild::GuideFlight flight{0, 1, 0, 0, 2.4f, 6.42f, 1, x, 0, 3};
            check(wild::guidePalette(composed, *idle, p.pointing.get(), &memory, &*cue, 0, &flight),
                  "missing speech while pointing");
            file.sample(expected, flight.time, cue->clip, cue->gestureTime, cue->gestureWeight,
                        false, true, cue->explanation, cue->phrase, true);
            p.pointing->point(expected.data(), wild::guideAim<GuardianRig::Vec>(flight), 1, true);
            check(composed == expected, "different flight composition from memory");
            check(wild::guidePalette(pointing, *idle, p.pointing.get(), nullptr, nullptr, 0, &flight) &&
                      pointing.size() == composed.size() && pointing != composed, "flight lost speech");
        }
        check(wild::guidePalette(composed, *idle, p.pointing.get(), nullptr, nullptr, 0, nullptr) &&
                  composed.empty(), "idle retained previous pose");
        auto json = nlohmann::json::parse(gesture.begin(), gesture.end());
        size_t cases = 0;
        for (const auto &r : json.at("records")) {
            std::string id = r.at("id"), lang = r.at("language");
            double duration = r.at("duration");
            for (double fraction : {0., .25, .5, .75, 1.})
                for (bool playing : {false, true})
                    for (bool reduced : {false, true}) {
                        auto a = f.sample(id, lang, 2, duration * fraction, playing, reduced),
                             b = m.sample(id, lang, 2, duration * fraction, playing, reduced);
                        check(bool(a) == bool(b), "presence mismatch");
                        if (a) {
                            check(a->clip == b->clip && a->gestureTime == b->gestureTime &&
                                      a->accentDelay == b->accentDelay &&
                                      a->gestureWeight == b->gestureWeight && a->idleTime == b->idleTime &&
                                      a->floatTime == b->floatTime && a->mantleTime == b->mantleTime &&
                                      a->idleWeight == b->idleWeight && a->floatWeight == b->floatWeight &&
                                      a->mantleWeight == b->mantleWeight &&
                                      a->requiresUnbakedGesture == b->requiresUnbakedGesture &&
                                      a->explanation == b->explanation && a->phrase == b->phrase,
                                  "gesture mismatch");
                        }
                        ++cases;
                    }
        }
        {
            auto t = tracks, g = gesture;
            auto ownedPose = GuardianVoicePose::loadMemory(t.data(), t.size(), &bones);
            auto ownedBank = GuardianGestureBank::loadMemory(g.data(), g.size());
            std::fill(t.begin(), t.end(), 0);
            std::fill(g.begin(), g.end(), 0);
            std::vector<float> a, b;
            file.sample(a, .4, "Explain", .3, .5, false, true, 0);
            ownedPose.sample(b, .4, "Explain", .3, .5, false, true, 0);
            check(a == b && ownedBank.voices() == f.voices(), "source buffer lifetime");
        }
        uint8_t bad = 0;
        reject([&] { GuardianVoicePose::loadMemory(nullptr, 10); }, "null tracks");
        reject([&] { GuardianVoicePose::loadMemory(&bad, 0); }, "empty tracks");
        reject([&] { GuardianVoicePose::loadMemory(&bad, 4u * 1024u * 1024u + 1); }, "large tracks");
        reject([&] { GuardianVoicePose::loadMemory(&bad, 1); }, "bad tracks");
        auto wrong = bones;
        wrong[0] += "x";
        reject([&] { GuardianVoicePose::loadMemory(tracks.data(), tracks.size(), &wrong); }, "bone mismatch");
        reject([&] { GuardianGestureBank::loadMemory(nullptr, 1); }, "null gestures");
        reject([&] { GuardianGestureBank::loadMemory(&bad, 1024u * 1024u + 1); }, "large gestures");
        reject([&] { GuardianGestureBank::loadMemory(&bad, 1); }, "bad gestures");
        std::cout << "voice poses and " << cases << " gesture cases OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << "\n";
        return 1;
    }
}
