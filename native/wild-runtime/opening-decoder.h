#pragma once
#include <cstddef>
#include <cstdint>
#include <filesystem>
#include <string>

// Construct, use and destroy on the same thread.
class OpeningDecoder {
  public:
    OpeningDecoder();
    ~OpeningDecoder();
    OpeningDecoder(const OpeningDecoder &) = delete;
    OpeningDecoder &operator=(const OpeningDecoder &) = delete;
    bool open(const std::filesystem::path &path);
    bool next(std::uint8_t *bgra, std::size_t capacity, double &pts, bool &eof);
    std::string error;

  private:
    struct Impl;
    Impl *impl_;
};
