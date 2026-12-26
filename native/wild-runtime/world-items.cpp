#include "world-items-json.h"
#include "world-placement-json.h"
#include <stdexcept>
void populateWorld(WorldFrame &frame, const Campaign &game) {
    const auto state = nlohmann::json::parse(game.snapshot);
    if (!wild::placeWorld(frame.items, state, true, frame.x, frame.z,
                          [&](float x, float z) { return frame.heightAt(x, z); }))
        throw std::runtime_error("Invalid world placement");
}
void populatePlacedWorld(WorldFrame &frame, const nlohmann::json &state) {
    if (!wild::placeWorld(frame.items, state, false, frame.x, frame.z,
                          [&](float x, float z) { return frame.heightAt(x, z); }))
        throw std::runtime_error("Invalid world placement");
}
