#pragma once
#include <filesystem>
#include <memory>
#include <string_view>
namespace wild::campaign {
class V8Session {
  public:
    V8Session(const std::filesystem::path &engineDir, const std::filesystem::path &motionRoot);
    ~V8Session() noexcept;
    V8Session(const V8Session &) = delete;
    V8Session &operator=(const V8Session &) = delete;
    void close();
    // Borrowed WGP1 bytes, valid until the next submit or close.
    std::string_view submit(std::string_view json);

  private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
} // namespace wild::campaign
