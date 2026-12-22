#pragma once
#include "../clip.h"
#include "../../motion/pose.h"
#include <json.hpp>
#include <cmath>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace wild::animation {
// Test-only reader and comparator. Clip::sample writes into preallocated output.
inline void checkClipReference(const nlohmann::json &j) {
    try {
        auto fail = [](const char *message) { throw std::runtime_error(message); };
        const auto &name = j.at("name");
        if (!name.is_string() || name.get<std::string>().empty())
            fail("missing clip name");
        const auto &input = j.at("rest");
        if (!input.is_array() || input.empty())
            fail("missing rest poses");
        std::vector<motion::Transform> rest(input.size()), out(input.size());
        auto number = [&](const nlohmann::json &value) {
            if (!value.is_number())
                fail("expected number");
            const double v = value.get<double>();
            if (!std::isfinite(v))
                fail("nonfinite value");
            return v;
        };
        for (std::size_t i = 0; i < input.size(); i++) {
            const auto &a = input.at(i);
            if (!a.is_array() || a.size() != 10)
                fail("invalid rest dimensions");
            for (std::size_t k = 0; k < 10; k++)
                rest[i].v[k] = number(a.at(k));
        }
        const auto &source = j.at("tracks");
        if (!source.is_array())
            fail("invalid track table");
        std::vector<Track> tracks;
        tracks.reserve(source.size());
        for (const auto &row : source) {
            if (!row.at("bone").is_number_unsigned() && !row.at("bone").is_number_integer())
                fail("invalid bone");
            const auto bone = row.at("bone").get<long long>();
            if (bone < 0 || static_cast<unsigned long long>(bone) >= rest.size())
                fail("bone outside rig");
            const auto path = row.at("path").get<std::string>();
            Channel channel;
            std::size_t width;
            if (path == "translation") {
                channel = Channel::Translation;
                width = 3;
            } else if (path == "rotation") {
                channel = Channel::Rotation;
                width = 4;
            } else if (path == "scale") {
                channel = Channel::Scale;
                width = 3;
            } else {
                fail("invalid track path");
                return;
            }
            if (!row.at("step").is_boolean())
                fail("invalid step");
            const auto &times = row.at("times");
            const auto &values = row.at("values");
            if (!times.is_array() || times.empty() || !values.is_array() ||
                values.size() != times.size() * width)
                fail("invalid track dimensions");
            Track t{};
            t.bone = static_cast<std::size_t>(bone);
            t.channel = channel;
            t.step = row.at("step").get<bool>();
            t.times.reserve(times.size());
            t.values.reserve(values.size());
            double previous = -1;
            for (const auto &v : times) {
                const auto x = number(v);
                if (x < 0 || x <= previous)
                    fail("invalid track time");
                const float f = static_cast<float>(x);
                if (!std::isfinite(f) || (!t.times.empty() && f <= t.times.back()))
                    fail("invalid float time");
                t.times.push_back(f);
                previous = x;
            }
            for (const auto &v : values) {
                const float f = static_cast<float>(number(v));
                if (!std::isfinite(f))
                    fail("float overflow");
                t.values.push_back(f);
            }
            tracks.push_back(std::move(t));
        }
        Clip clip(rest.size(), std::move(tracks));
        const auto &samples = j.at("samples");
        if (!samples.is_array() || samples.empty())
            fail("missing samples");
        for (const auto &sample : samples) {
            const double time = number(sample.at("time"));
            if (time < 0)
                fail("negative sample time");
            const auto &expected = sample.at("bones");
            if (!expected.is_array() || expected.size() != rest.size())
                fail("invalid sample dimensions");
            if (!clip.sample(time, rest.data(), out.data(), rest.size()))
                fail("clip sample rejected");
            for (std::size_t i = 0; i < rest.size(); i++) {
                const auto &pose = expected.at(i);
                if (!pose.is_array() || pose.size() != 10)
                    fail("invalid sample pose");
                for (std::size_t k = 0; k < 10; k++) {
                    const double v = number(pose.at(k)), actual = out[i].v[k];
                    if (!std::isfinite(actual) || std::abs(actual - v) > 2e-5)
                        fail("clip reference mismatch");
                }
            }
        }
    } catch (const std::runtime_error &) {
        throw;
    } catch (const std::exception &e) {
        throw std::runtime_error(std::string("invalid clip reference: ") + e.what());
    }
}
} // namespace wild::animation
