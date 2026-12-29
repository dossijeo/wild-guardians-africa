#include "guardian-face-bank.h"
#include <iostream>
std::vector<uint8_t> read(const char *p) {
    std::ifstream f(p, std::ios::binary);
    if (!f)
        throw std::runtime_error("file missing");
    return {std::istreambuf_iterator<char>(f), {}};
}
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
int main(int argc, char **argv) {
    try {
        if (argc != 4)
            throw std::runtime_error("arguments");
        auto w = read(argv[1]), b = read(argv[2]);
        auto bank = GuardianFaceBank::read(b, w);
        std::ifstream in(argv[3]);
        auto expected = nlohmann::json::parse(in);
        check(expected.at("rows").size() == 18 && bank.meshes.size() == 4, "missing reference samples");
        double delta = 0;
        for (auto &row : expected.at("rows")) {
            auto f = bank.voices.sample(row.at("id"), row.at("language"), row.at("time"), 0, true, false,
                                        false, false);
            check(bool(f), "voice");
            for (int i = 0; i < 9; i++)
                delta = std::max(delta, std::abs(f->visemes[i] - row.at("visemes")[i].get<double>()));
        }
        check(delta < 1e-12, "reference mismatch");
        auto p = bank.voices.sample("ES_01", "es", .4, 0, true, false, true, false);
        auto a = bank.voices.sample("ES_01", "es", .4, 0, true, false, false, false);
        check(p && a && p->visemes == a->visemes && a->expression == "surprise", "pause/expression");
        auto z = bank.voices.sample("EN_01", "en", 0, 0, false, false, false, false);
        check(z && z->visemes[8] == 1, "silence");
        // A short breath near an idle blink must still give one continuous
        // close and release. A paused voice must hold the same pose.
        const auto probe = GuardianFaceUnit::fromJson(nlohmann::json::parse(R"({
            "version":1,"records":[{"id":"probe","language":"es","duration":5,
            "mouthCues":[],"gestures":[],"pauses":[{"start":2.76,"end":2.84},
            {"start":3.35,"end":3.56}]}]})"));
        auto lid = [&](double t, double clock, bool freeze = false, bool reduced = false) {
            return probe.sample("probe","es",t,clock,true,false,freeze,reduced).value().blink;
        };
        check(lid(2.8,0)==1 && lid(2.8,7,true)==1 && !lid(2.8,0,false,true), "blink hold");
        check(lid(2.74,0)>0 && !lid(3.1,3.1) && !lid(3.455,0), "blink cluster");
        // ES_03 starts Enthusiasm at .987 behind Explain until 1.5.
        // The first visible frame must not jump to full joy.
        const auto overlap = GuardianFaceUnit::fromJson(nlohmann::json::parse(R"({
            "version":1,"records":[{"id":"line","language":"es","duration":3,
            "mouthCues":[],"pauses":[],"gestures":[
            {"start":0,"end":1.5,"expression":"surprise"},
            {"start":0.987,"end":2.487,"expression":"joy"}]}]})"));
        auto expression = [&](double t) {
            return overlap.sample("line","es",t,0,true,false,false,false).value();
        };
        check(expression(1.499).expression=="surprise" && expression(1.499).expressionWeight<.001,
              "expression priority");
        check(expression(1.5).expression=="joy" && expression(1.5).expressionWeight==0 &&
              std::abs(expression(1.6).expressionWeight-.1)<1e-10 &&
              expression(1.9).expressionWeight==.35 && expression(2.487).expression.empty(),
              "visible expression onset");
        GuardianFaceFrame f;
        f.blink = .5;
        bool eyelids = false;
        for (auto &m : bank.meshes)
            if (m.name == "GuardianEyelidsStudy") {
                eyelids = true;
                check(GuardianFaceBank::weight(f, m, "blink_L_50") == 1 &&
                          GuardianFaceBank::weight(f, m, "blink_L") == 0,
                      "shells");
            }
        check(eyelids, "missing eyelids");
        for (size_t n : {size_t(0), size_t(15), b.size() - 1}) {
            auto x = b;
            x.resize(n);
            bool failed = false;
            try {
                GuardianFaceBank::read(x, w);
            } catch (...) {
                failed = true;
            }
            check(failed, "truncation accepted");
        }
        w.back() ^= 1;
        bool fail = false;
        try {
            GuardianFaceBank::read(b, w);
        } catch (...) {
            fail = true;
        }
        check(fail, "wrong WGA accepted");
        std::cout << "ES/EN samples=" << expected.at("rows").size() << " maxDelta=" << delta
                  << " meshes=" << bank.meshes.size() << " truncated and modified WGA rejected\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
