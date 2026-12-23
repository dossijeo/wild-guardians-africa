#pragma once
#include "impact-rotation.h"
#include "../animation/motion-asset.h"
#include <array>
#include <cstddef>
#include <string_view>
namespace wild::physics {
using Point = std::array<double, 3>;
struct LinkSpec {
    std::string_view bone, tip;
    int parent;
    double radius;
    char axis;
    double low, high;
};
using LinkSpecs = std::array<LinkSpec, 14>;
struct Link {
    std::size_t bone, tip;
    int parent;
    bool virtualTip;
    Point localTip;
};
using Links = std::array<Link, 14>;
struct Segment {
    Point start, end;
    double length;
    Quaternion offset;
};
using BodyFrame = std::array<Segment, 14>;
Links bindLinks(const animation::MotionAsset &, const LinkSpecs &);
bool captureFrame(const Links &, const motion::Matrix *, std::size_t, const Point &, BodyFrame &) noexcept;
} // namespace wild::physics
