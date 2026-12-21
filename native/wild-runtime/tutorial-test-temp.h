#pragma once
#include <filesystem>
#include <random>
#include <stdexcept>
struct TutorialTemp {
    std::filesystem::path path;
    TutorialTemp()
        : path(std::filesystem::temp_directory_path() /
               ("wild-tutorial-" + std::to_string(std::random_device{}()))) {
        if (!std::filesystem::create_directory(path))
            throw std::runtime_error("Temporary directory unavailable");
    }
    ~TutorialTemp() {
        std::error_code ec;
        std::filesystem::remove_all(path, ec);
    }
};
