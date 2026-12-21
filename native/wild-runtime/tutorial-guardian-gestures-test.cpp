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
