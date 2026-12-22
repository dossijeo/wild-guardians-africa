#include "session-clock-selection.h"

#include <initializer_list>
int main() {
    const char *values[] = {nullptr, "", "0", "1", "true"};
    for (bool profile : {false, true})
        for (bool diagnostic : {false, true})
            for (bool production : {false, true})
                for (auto paused : values)
                    for (auto clock : values)
                        for (auto request : values) {
                            const auto one = [](const char *v) { return v && std::string_view(v) == "1"; };
                            const auto s = selectValidationClock(profile, diagnostic, paused, clock,
                                                                 production, request);
                            if (!(s.threaded == (profile || (production && one(request)) || one(paused))))
                                return 1;
                            if (!(s.timed == (profile || (production && one(request)) ||
                                              (one(paused) && diagnostic && one(clock)))))
                                return 1;
                        }
}
