#pragma once
#include "../../physics/contact-offset.h"
#include <json.hpp>
#include <cmath>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <vector>

namespace wild::physics {
inline void checkContactOffsets(const char *path, const std::size_t &newCalls) {
    using Json = nlohmann::json;
    auto point = [](const Json &p) { return std::array<double, 3>{p.at("x"), p.at("y"), p.at("z")}; };
    auto box = [&](const Json &b) {
        return ContactBox{point(b.at("min")), point(b.at("max")), b.at("active")};
    };
    auto boxes = [&](const Json &list) {
        std::vector<ContactBox> v;
        for (const auto &b : list)
            v.push_back(box(b));
        return v;
    };
    std::ifstream input(path);
    const auto cases = Json::parse(input);
    std::size_t samples = 0, moved = 0, unresolved = 0;
    for (const auto &seq : cases) {
        auto reference = point(seq.at("reference"));
        auto solids = boxes(seq.at("solids"));
        ShiftXZ memory{};
        for (const auto &frame : seq.at("samples")) {
            const auto &list = frame.at("peers");
            const auto bounds = box(frame.at("bounds"));
            auto peers = boxes(list);
            const ContactList other{peers.data(), peers.size()};
            const auto expected = point(frame.at("shift"));
            ContactResult result{};
            const auto before = newCalls;
            if (!resolveOffset(bounds, reference, {solids.data(), solids.size()},
                               list.is_null() ? nullptr : &other, memory, result) ||
                newCalls != before)
                throw std::runtime_error("Contact resolver failed or allocated");
            if (!(std::abs(result.shift.x - expected[0]) < 1e-10 &&
                  std::abs(result.shift.z - expected[2]) < 1e-10) ||
                result.unresolved != frame.at("unresolved").get<std::size_t>())
                throw std::runtime_error("Wrong recovery shift at sample " + std::to_string(samples));
            ++samples;
            moved += result.shift.x != 0 || result.shift.z != 0;
            unresolved += result.unresolved > 0;
        }
    }
    if (samples != 1536 || !moved || !unresolved)
        throw std::runtime_error("Incomplete contact fixture");
    std::cout << "contacts samples=" << samples << " moved=" << moved << " unresolved=" << unresolved
              << " newCalls=0\n";
}
} // namespace wild::physics
