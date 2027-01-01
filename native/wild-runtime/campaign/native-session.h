#pragma once
#include <filesystem>
#include "wall-probe.h"
#include <memory>
#include <string_view>

namespace wild::terrain { struct Expansion; }
namespace wild::campaign {
// Owned by the LocalTransport worker. No UI, Java or SDL call runs here.
class NativeSession {
  public:
    NativeSession(const std::filesystem::path &engine, const std::filesystem::path &resources);
    ~NativeSession();
    NativeSession(const NativeSession &) = delete;
    NativeSession &operator=(const NativeSession &) = delete;
    std::string_view submit(std::string_view command);
    const terrain::Expansion *expansion() const noexcept;
    int previewWall(const WallProbe &probe);
    void close() noexcept;

  private:
    struct State;
    std::unique_ptr<State> state_;
};
} // namespace wild::campaign
