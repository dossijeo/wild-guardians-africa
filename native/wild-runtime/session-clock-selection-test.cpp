#include "session-clock-selection.h"
#include <iostream>
#include <initializer_list>
int main() {
    const char *values[] = {nullptr, "", "0", "1", "true"};
    for (bool privateProfile : {false, true})
        for (bool test : {false, true})
            for (auto paused : values)
                for (auto clock : values) {
                    const bool p = paused && std::string_view(paused) == "1";
                    const bool c = clock && std::string_view(clock) == "1";
                    const auto got = selectValidationClock(privateProfile, test, paused, clock);
                    if (!(got.threaded == (privateProfile || p))) {
                        std::cerr << "invalid clock selection\n";
                        return 1;
                    }
                    if (!(got.timed == (privateProfile || (p && test && c)))) {
                        std::cerr << "invalid clock selection\n";
                        return 1;
                    }
                }
}
