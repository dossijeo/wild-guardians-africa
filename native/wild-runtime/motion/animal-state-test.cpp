#include "animal-state.h"
#include "animal-root.h"
#include "animal-playback.h"
#include "../animation/motion-asset.h"
#include <cmath>
#include <cstdio>
#include <limits>
#include <vector>

int main() {
    using namespace wild::motion;
    using namespace wild::animation;
    int failures = 0;
    auto check = [&](bool ok, const char *text) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", text);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-6; };
    AnimalState animal{};
    animal.id = 42;
    animal.status = "walking";
    animal.x = 3;
    animal.z = -4;
    animal.heading = .6;
    AnimalPose pose{};
    Transform root{};
    check(selectAnimalPose(animal, 5.25, 2, pose) && pose.name == "Walking" && pose.loop &&
              near(pose.time, 1.25),
          "walking elapsed modulo logical duration");
    animal.motionPhase = .35;
    check(selectAnimalPose(animal, 5.25, 2, pose) && near(pose.time, .35), "motion phase");
    animal.status = "waiting";
    animal.hasPath = false;
    check(selectAnimalPose(animal, 5.25, 2, pose) && near(pose.time, 0), "waiting without path");
    animal.hasPath = true;
    check(selectAnimalPose(animal, 5.25, 2, pose) && near(pose.time, .35), "waiting with empty path");
    animal.status = "retreating";
    check(selectAnimalPose(animal, 5.25, 2, pose) && pose.name == "Running" && pose.loop, "retreat running");
    animal.status = "attacking";
    animal.animation = "Slash";
    animal.attackId = "hit-1";
    animal.attackRemaining = .2;
    animal.attackDuration = 3;
    check(selectAnimalPose(animal, 5.25, 2, pose) && pose.name == "Slash" && pose.key == "hit-1" &&
              !pose.loop && near(pose.time, 2),
          "attack duration clamps to clip");
    animal.attackDuration.reset();
    animal.attackRemaining = .75;
    check(selectAnimalPose(animal, 5.25, 2, pose) && near(pose.time, 1.25), "attack default duration");
    animal.attackRemaining = 3;
    check(selectAnimalPose(animal, 5.25, 2, pose) && near(pose.time, 0), "attack lower clamp");
    animal.status = "walking";
    animal.hasWaypoint = false;
    animal.down = false;
    animal.downHeading.reset();
    check(placeAnimal(animal, 1.7, root) && near(root.v[0], 3) && near(root.v[1], 1.7) &&
              near(root.v[2], -4) && near(root.v[4], std::sin(.3)) && near(root.v[6], std::cos(.3)),
          "root position and heading");
    animal.hasWaypoint = true;
    animal.nextX = 4;
    animal.nextZ = -4;
    check(placeAnimal(animal, 1.7, root) && near(root.v[4], std::sin(3.141592653589793 / 4)),
          "waypoint heading");
    animal.down = true;
    animal.downHeading = -.4;
    check(placeAnimal(animal, 1.7, root) && near(root.v[4], std::sin(-.2)), "down heading priority");
    animal.down = false;
    check(placeAnimal(animal, 1.7, root) && near(root.v[4], std::sin(3.141592653589793 / 4)),
          "down heading ignored when standing");
    animal.x = std::numeric_limits<double>::quiet_NaN();
    check(!placeAnimal(animal, 1.7, root), "invalid coordinates");
    animal.x = 3;
    check(!placeAnimal(animal, std::numeric_limits<double>::quiet_NaN(), root), "invalid surface");
    check(!selectAnimalPose(animal, std::numeric_limits<double>::quiet_NaN(), 2, pose), "invalid elapsed");
    check(!selectAnimalPose(animal, 1, 0, pose), "invalid duration");
    Rig rig({Node{-1, true, Matrix{}}}, {Joint{0, Matrix{}}});
    Clip walk(1, {{0, Channel::Translation, false, {0, 1.999f}, {0, 0, 0, 1, 0, 0}}});
    Clip run(1, {{0, Channel::Translation, false, {0, 2.999f}, {0, 0, 0, 1, 0, 0}}});
    MotionAsset asset{"test",        std::move(rig),
                      {"bone"},      {"Walking", "Running"},
                      {Transform{}}, {std::move(walk), std::move(run)},
                      {"bone"}};
    const double durations[] = {2, 3};
    Playback playback{};
    animal.status = "retreating";
    animal.motionPhase = 3.5;
    animal.hasWaypoint = false;
    check(resolveAnimal(animal, 0, 1.7, asset, durations, 2, playback, pose), "resolve animal");
    check(playback.id == 42 && playback.asset == &asset && playback.clip == 1 && near(playback.time, .5),
          "resolve logical duration, not float keys");
    check(!resolveAnimal(animal, 0, 1.7, asset, durations, 1, playback, pose), "reject incomplete durations");
    animal.id = 0;
    check(!resolveAnimal(animal, 0, 1.7, asset, durations, 2, playback, pose), "reject invalid id");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
