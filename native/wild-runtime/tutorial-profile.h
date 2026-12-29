#pragma once
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifdef _WIN32
#include <windows.h>
#else
#include "platform/private-file.h"
#endif
#include <json.hpp>
#include <algorithm>
#include <atomic>
#include <filesystem>
#include <fstream>
#include <stdexcept>
#include <string>
#include <vector>

// Dedicated tutorial profile, independent of campaign slots. One session writer.
class TutorialProfileStore {
    std::filesystem::path file_;
    static bool valid(const std::string &id) {
        return !id.empty() && id.size() <= 128 &&
               id.find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-") ==
                   std::string::npos;
    }

  public:
    explicit TutorialProfileStore(const std::filesystem::path &root) : file_(root / "tutorial-profile.json") {
        if (root.empty())
            throw std::invalid_argument("Missing profile root");
    }
    std::vector<std::string> read() const {
        if (!std::filesystem::exists(file_))
            return {};
        if (!std::filesystem::is_regular_file(file_) || std::filesystem::file_size(file_) > 131072)
            throw std::runtime_error("Invalid tutorial profile");
        std::ifstream in(file_, std::ios::binary);
        if (!in)
            throw std::runtime_error("Cannot read tutorial profile");
        const auto json = nlohmann::json::parse(in);
        if (!json.is_object() || json.value("version", 0) != 1 || !json.contains("seen") ||
            !json["seen"].is_array() || json["seen"].size() > 1024)
            throw std::runtime_error("Invalid tutorial profile");
        std::vector<std::string> seen;
        for (const auto &entry : json["seen"]) {
            if (!entry.is_string())
                throw std::runtime_error("Invalid tutorial record");
            const auto id = entry.get<std::string>();
            if (!valid(id) || std::find(seen.begin(), seen.end(), id) != seen.end())
                throw std::runtime_error("Invalid tutorial record");
            seen.push_back(id);
        }
        return seen;
    }
    void add(const std::vector<std::string> &records) const {
        if (records.empty())
            return;
        auto seen = read();
        for (const auto &id : records) {
            if (!valid(id))
                throw std::runtime_error("Invalid tutorial record");
            if (std::find(seen.begin(), seen.end(), id) == seen.end())
                seen.push_back(id);
        }
        if (seen.size() > 1024)
            throw std::runtime_error("Too many tutorial records");
        std::sort(seen.begin(), seen.end());
        const auto data = nlohmann::json{{"version", 1}, {"seen", seen}}.dump();
        if (data.size() > 131072)
            throw std::runtime_error("Tutorial profile too large");
        std::filesystem::create_directories(file_.parent_path());
#ifdef _WIN32
        static std::atomic<unsigned long> serial{0};
        const auto temp = file_.parent_path() / (L"tutorial-" + std::to_wstring(GetCurrentProcessId()) +
                                                 L"-" + std::to_wstring(++serial) + L".tmp");
        HANDLE h =
            CreateFileW(temp.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h == INVALID_HANDLE_VALUE)
            throw std::runtime_error("Cannot stage tutorial profile");
        bool ok = true;
        DWORD wrote = 0;
        ok = WriteFile(h, data.data(), static_cast<DWORD>(data.size()), &wrote, nullptr) &&
             wrote == data.size();
        if (ok)
            ok = FlushFileBuffers(h) != 0;
        if (!CloseHandle(h))
            ok = false;
        if (ok)
            ok = MoveFileExW(temp.c_str(), file_.c_str(),
                             MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH) != 0;
        if (!ok) {
            DeleteFileW(temp.c_str());
            throw std::runtime_error("Cannot commit tutorial profile");
        }
#else
        wild::platform::replacePrivateFile(file_, data);
#endif
    }
};
