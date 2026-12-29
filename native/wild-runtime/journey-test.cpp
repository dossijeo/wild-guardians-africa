// CPU contract test for journey.h. Time is in seconds.
// This file intentionally uses explicit checks, including in Release builds.
#include "journey.h"

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <iostream>
#include <string>

namespace {
constexpr double pi = 3.14159265358979323846;

void require(bool condition, const char* message) {
    if (!condition) {
        std::cerr << "journey-test: " << message << '\n';
        std::exit(1);
    }
}
void near(float actual, double expected, const char* message) {
    require(std::isfinite(actual) && std::abs(actual - expected) < 0.00002, message);
}
double smooth(double value) {
    const double t = std::clamp(value, 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}
void checkPose(const WildTrip& pose, double t, bool towardDoor, const std::string& door, const char* label) {
    const double progress = smooth((t - 0.075) / 0.85);
    const double arc = std::sin(progress * pi);
    const double sign = door == "options" || door == "exit" ? -1.0 : 1.0;
    const double opacity = t < 0.5 ? 1.0 - smooth(t / 0.12) : smooth((t - 0.78) / 0.22);
    near(pose.progress, progress, label);
    near(pose.arc, arc, label);
    near(pose.sway, sign * arc * (1.0 - 2.0 * progress) * 2.1, label);
    near(pose.opacity, opacity, label);
    require(pose.moving == (towardDoor ? t < 1.0 : t > 0.0), label);
    require(pose.departing == ((t < 0.5) == towardDoor), label);
    require(pose.door == door, label);
}
void unchanged(const WildTrip& a, const WildTrip& b, const char* label) {
    near(b.progress, a.progress, label);
    near(b.arc, a.arc, label);
    near(b.sway, a.sway, label);
    near(b.opacity, a.opacity, label);
    require(a.door == b.door, label);
}
} // namespace

int main() {
    for (const char* page : {"biome", "culture", "preview"})
        require(journeyDoor(page) == "new", "New game journey");
    for (const char* page : {"library", "library-biome", "library-culture", "cinema", "credits"})
        require(journeyDoor(page) == "library", "Library journey");
    require(journeyDoor("delete") == "continue" && journeyDoor("light") == "options", "Nested journey");
    for (const char* page : {"continue", "options", "exit"})
        require(journeyDoor(page) == page, "Direct journey");
    require(journeyDoor("home").empty() && journeyDoor("help").empty(), "Home journey");

    WildJourney journey;
    checkPose(journey.sample(0.0), 0.0, false, "", "initial home");
    journey.go("new", 10.0, false);
    for (double t : {0.0, 0.075, 0.12, 0.25, 0.51, 0.78, 0.925}) {
        checkPose(journey.sample(10.0 + 1.7 * t), t, true, "new", "outbound curve");
    }
    checkPose(journey.sample(13.0), 1.0, true, "new", "outbound clamped");

    // Reversal uses the position at the exact call time, not the last sample.
    WildJourney reverse;
    reverse.go("options", 20.0, false);
    const WildTrip before = reverse.sample(20.86);
    reverse.go("", 20.86, false);
    const WildTrip after = reverse.sample(20.86);
    unchanged(before, after, "reversal must not jump");
    checkPose(after, 0.86 / 1.7, false, "options", "reverse near midpoint");
    checkPose(reverse.sample(21.285), 0.435 / 1.7, false, "options", "return curve");
    checkPose(reverse.sample(21.73), 0.0, false, "options", "return home");

    // Repeated navigation toward the same endpoint does not reset its clock
    // or change the selected door in the JS reference.
    WildJourney repeated;
    repeated.go("library", 30.0, false);
    const WildTrip original = repeated.sample(30.34);
    repeated.go("continue", 30.34, false);
    unchanged(original, repeated.sample(30.34), "repeated go must not restart");
    checkPose(repeated.sample(30.867), 0.51, true, "library", "repeated go advances");
    repeated.go("", 30.87, false);
    const WildTrip returning = repeated.sample(31.02);
    repeated.go("", 31.02, false);
    unchanged(returning, repeated.sample(31.02), "repeated home must not restart");

    WildJourney otherSide;
    otherSide.go("exit", 40.0, false);
    checkPose(otherSide.sample(40.425), 0.25, true, "exit", "negative exit sway");
    WildJourney positive;
    positive.go("continue", 40.0, false);
    checkPose(positive.sample(40.425), 0.25, true, "continue", "positive sway");

    WildJourney reduced;
    reduced.go("new", 50.0, true);
    checkPose(reduced.sample(50.0), 1.0, true, "new", "reduced outbound");
    reduced.go("", 50.1, true);
    checkPose(reduced.sample(50.1), 0.0, false, "new", "reduced return");
    reduced.go("options", 51.0, false);
    reduced.go("options", 51.2, true);
    checkPose(reduced.sample(51.2), 1.0, true, "options", "reduced during trip");

    WildJourney finished;
    finished.go("library", 60.0, false);
    finished.finish();
    checkPose(finished.sample(60.2), 1.0, true, "library", "finish outbound");
    finished.go("", 61.0, false);
    finished.finish();
    checkPose(finished.sample(61.2), 0.0, false, "library", "finish return");
    std::cout << "journey contract OK\n";
    return 0;
}
