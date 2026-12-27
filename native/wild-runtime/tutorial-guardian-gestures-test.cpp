#include "tutorial-guardian-gestures.h"
#include <iostream>
#include <stdexcept>
void check(bool value, const char *why) {
    if (!value)
        throw std::runtime_error(why);
}
int main(int argc, char **argv) {
    try {
        if (argc != 2)
            throw std::runtime_error("Expected gesture index");
        auto bank = GuardianGestureBank::load(argv[1]);
        check(bank.voices() == 62, "voice count");
        auto es = bank.sample("ES_01", "es", 1, .175, true, false);
        check(es && es->clip == "Explain" && std::abs(es->gestureWeight - .5f) < .00001f &&
                  std::abs(es->idleWeight - .5f) < .00001f && es->requiresUnbakedGesture,
              "ES onset");
        check(es->floatWeight == 1 && es->mantleWeight == 1 && es->mantle == "Mantle_Breeze", "base layers");
        auto gap = bank.sample("ES_01", "es", 1, 2.2, true, false),
             english = bank.sample("EN_01", "en", 1, 2.2, true, false);
        check(gap && gap->clip == "Idle" && !gap->requiresUnbakedGesture, "Spanish gap");
        check(english && english->clip == "Explain" && english->requiresUnbakedGesture, "English timing");
        auto join = bank.sample("ES_03", "es", 1.5, 1.5, true, false);
        auto next = bank.sample("ES_03", "es", 1.675, 1.675, true, false);
        check(join && join->clip=="Enthusiasm" && join->gestureWeight==0 && join->gestureTime>0 &&
              next && std::abs(next->gestureWeight-.5f)<.00001f, "overlap onset or phase");
        auto tail = bank.sample("EN_11", "en", 3.761, 3.761, true, false);
        check(tail && tail->gestureWeight<.004f, "short duplicate cue snapped in");
        auto second = bank.sample("ES_01", "es", 3, 3, true, false);
        auto third = bank.sample("ES_01", "es", 13.5, 13.5, true, false);
        check(!es->explanation && second && second->explanation==1 && third && third->explanation==2,
              "explanation order changed after seeking");
        using wild::acting::Phrase;
        auto role = [&](double t) {
            return bank.sample("ES_02","es",t,t,true,false).value().phrase;
        };
        check(role(.7)==Phrase::Present && role(3.56)==Phrase::Detail && role(6.42)==Phrase::Main &&
              role(12.54)==Phrase::Listen && role(15.16)==Phrase::Detail, "phrase hierarchy");
        check(next->phrase==Phrase::Celebrate && tail->phrase!=Phrase::Main &&
              gap->phrase==Phrase::Original, "overlap or silent phrase");
        check(bank.sample("ES_20","es",5.,5.,true,false).value().phrase == Phrase::Warn &&
              bank.sample("ES_20","es",7.,7.,true,false).value().phrase == Phrase::Caution &&
              bank.sample("EN_03","en",2.5,2.5,true,false).value().phrase == Phrase::Encourage &&
              bank.sample("EN_03","en",12.,12.,true,false).value().phrase == Phrase::Celebrate &&
              bank.sample("EN_03","en",18.,18.,true,false).value().phrase == Phrase::Encourage &&
              bank.sample("EN_03","en",18.,18.,true,true).value().phrase == Phrase::Original,
              "repeated gesture phrasing or reduced motion");
        // A clipped phrase can turn around before reaching full strength.
        for (bool spanish : {true, false}) {
            const double start = spanish ? 5.99 : 3.76, end = spanish ? 6.57 : 3.86;
            const double turn = start + (end - start) * .35 / .80;
            auto at = [&](double t) {
                auto cue = bank.sample(spanish ? "ES_17" : "EN_11", spanish ? "es" : "en", t, t, true, false);
                check(cue && cue->clip == "Explain" && cue->gestureTime > 0 &&
                      std::abs(cue->idleWeight + cue->gestureWeight - 1) < 1e-6, "short phrase timing");
                return cue->gestureWeight;
            };
            check(at(turn) > .7 * (end-start) / .80 &&
                  std::abs(at(turn-.001) + at(turn+.001) - 2*at(turn)) < .00025,
                  "Short phrase reversed abruptly");
        }
        auto silent = bank.sample("ES_01", "es", 1, .175, false, false);
        check(silent && silent->clip == "Idle" && silent->idleWeight == 1, "silent idle");
        auto reduced = bank.sample("ES_01", "es", 1, .175, true, true);
        check(reduced && reduced->idleWeight == 0 && reduced->floatWeight == 0 && reduced->mantleWeight == 0,
              "reduced motion");
        check(!bank.sample("ES_01", "en", 1, .175, true, false), "wrong language");
        check(!bank.sample("unknown", "es", 1, .175, true, false), "unknown voice");
        std::cout << "guardian gestures Spanish/English checks passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
