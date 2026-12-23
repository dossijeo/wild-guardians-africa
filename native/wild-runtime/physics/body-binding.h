#pragma once
#include "body-snapshot.h"
#include <vector>
namespace wild::physics {
class BodyBinding {
    const animation::MotionAsset &asset_;
    double hipLength_ = 0;
    std::array<Quaternion, 14> offsets_{};
    std::vector<int> boneAt_, linkAt_;
    std::vector<motion::Transform> saved_, output_;
    std::vector<motion::Matrix> world_;
    motion::PoseView view_{};
    bool bound_ = false;

  public:
    BodyBinding(const animation::MotionAsset &, const Links &);
    BodyBinding(const BodyBinding &) = delete;
    BodyBinding &operator=(const BodyBinding &) = delete;
    // A successful binding owns its passive transforms. The next apply invalidates the borrowed view.
    bool bind(const motion::PoseView &, const BodyFrame &) noexcept;
    bool apply(const motion::PoseView &, const BodySnapshot &, double weight = 1) noexcept;
    // The local bind pose remains owned by this binding until the next successful bind.
    const motion::Transform *boundBones() const noexcept { return bound_ ? saved_.data() : nullptr; }
    motion::PoseView view() const noexcept { return view_; }
};
} // namespace wild::physics
