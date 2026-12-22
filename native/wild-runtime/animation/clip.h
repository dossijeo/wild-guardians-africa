#pragma once
#include "../motion/pose.h"
#include <cstddef>
#include <vector>

namespace wild::animation {
enum class Channel { Translation, Rotation, Scale };
struct Track {
    std::size_t bone;
    Channel channel;
    bool step;
    std::vector<float> times, values;
};
class Clip {
  public:
    Clip(std::size_t bones, std::vector<Track> tracks);
    double duration() const noexcept;
    // Rest and output are disjoint arrays. Publish output only on success.
    bool sample(double time, const motion::Transform *rest, motion::Transform *out,
                std::size_t count) const noexcept;

  private:
    std::size_t bones_;
    std::vector<Track> tracks_;
    double duration_ = 0;
};
} // namespace wild::animation
