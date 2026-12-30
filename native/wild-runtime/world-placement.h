#pragma once
#include <string>
struct WorldItem {
    std::string mesh; // name as stored in WGL or world resources
    float x = 0, y = 0, z = 0, scale = 1, yaw = 0, radius = 0, scaleX = 1;
    unsigned cropPose = 0;
};
