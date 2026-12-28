#pragma once
#include "world-frame.h"
#include <json.hpp>

// Appends live items. A villageLayout also supplies all settlement units.
void populatePlacedWorld(WorldFrame &frame, const nlohmann::json &placed);
