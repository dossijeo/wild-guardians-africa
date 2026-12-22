#pragma once
#include "world-frame.h"
#include <json.hpp>

// Appends player structures and plants to the existing village items.
void populatePlacedWorld(WorldFrame &frame, const nlohmann::json &placed);
