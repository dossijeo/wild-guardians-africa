#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <json.hpp>
#include <map>
#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

struct GuardianFaceFrame {
    std::array<double, 9> visemes{};
    double blink = 0;
    std::string expression;
    double expressionWeight = 0;
};
class GuardianFaceUnit {
    struct Cue {
        double start, end;
        int value;
    };
    struct Event {
        double start, end;
        std::string expression;
    };
    struct Voice {
        double duration;
        std::string language;
        std::vector<Cue> cues;
        std::vector<double> blinks;
        std::vector<Event> events;
    };
    std::map<std::string, Voice> voices_;
    static double smooth(double x) {
        x = std::clamp(x, 0., 1.);
        return x * x * (3 - 2 * x);
    }
    static int viseme(const std::string &s) {
        const std::string names = "ABCDEFGHX";
        const auto at = names.find(s);
        if (s.size() != 1 || at == std::string::npos)
            throw std::runtime_error("Invalid viseme");
        return int(at);
    }

  public:
    static GuardianFaceUnit fromJson(const nlohmann::json &j) {
        if (j.at("version") != 1)
            throw std::runtime_error("Invalid face unit");
        GuardianFaceUnit bank;
        for (const auto &item : j.at("records")) {
            Voice v;
            v.language = item.at("language");
            v.duration = item.at("duration");
            double last = -1;
            for (const auto &c : item.at("mouthCues")) {
                Cue q{c.at("start"), c.at("end"), viseme(c.at("value"))};
                if (!std::isfinite(q.start) || !std::isfinite(q.end) || q.start < 0 || q.start < last ||
                    q.end <= q.start || q.end > v.duration)
                    throw std::runtime_error("Invalid mouth cue");
                last = q.end;
                v.cues.push_back(q);
            }
            for (const auto &p : item.at("pauses")) {
                const double start = p.at("start"), end = p.at("end");
                if (!std::isfinite(start) || !std::isfinite(end) || start < 0 || end < start || end > v.duration)
                    throw std::runtime_error("Invalid pause");
                // Leave room to reopen before the line ends. Ignore nearby breaths.
                const double center = start + (end - start) * .5;
                const double previous = v.blinks.empty() ? 0. : v.blinks.back();
                if (center - previous >= 2.1 && v.duration - center >= .35)
                    v.blinks.push_back(center);
            }
            for (const auto &e : item.at("gestures")) {
                Event q{e.at("start"), e.at("end"), e.value("expression", std::string{})};
                if (!std::isfinite(q.start) || !std::isfinite(q.end) || q.start < 0 || q.end <= q.start ||
                    q.end > v.duration)
                    throw std::runtime_error("Invalid event");
                v.events.push_back(q);
            }
            if (v.duration <= 0 || !std::isfinite(v.duration) ||
                !bank.voices_.emplace(item.at("id").get<std::string>(), std::move(v)).second)
                throw std::runtime_error("Invalid face record");
        }
        return bank;
    }
    std::optional<GuardianFaceFrame> sample(const std::string &id, const std::string &language,
                                            double voiceTime, double visualTime, bool audioPresent,
                                            bool ended, bool /*paused*/, bool reduced) const {
        const auto found = voices_.find(id);
        if (found == voices_.end() || found->second.language != language || !std::isfinite(visualTime) ||
            visualTime < 0)
            return std::nullopt;
        const auto &voice = found->second;
        GuardianFaceFrame out;
        const bool talking = audioPresent && !ended && std::isfinite(voiceTime);
        const bool inRange = talking && voiceTime >= 0 && voiceTime < voice.duration;
        auto it = inRange ? std::lower_bound(voice.cues.begin(), voice.cues.end(), voiceTime,
                                             [](const Cue &c, double t) { return c.end <= t; })
                          : voice.cues.end();
        if (it == voice.cues.end() || voiceTime < it->start)
            out.visemes[8] = 1;
        else {
            const size_t index = size_t(it - voice.cues.begin());
            out.visemes[it->value] = 1;
            const double width = std::min(.035, (it->end - it->start) / 3);
            if (voiceTime < it->start + width) {
                const double a = smooth((voiceTime - it->start + width) / (2 * width));
                out.visemes[it->value] = a;
                out.visemes[index ? voice.cues[index - 1].value : 8] += 1 - a;
            } else if (voiceTime > it->end - width) {
                const double a = smooth((voiceTime - it->end + width) / (2 * width));
                out.visemes[it->value] = 1 - a;
                out.visemes[index + 1 < voice.cues.size() ? voice.cues[index + 1].value : 8] += a;
            }
        }
        if (!reduced && inRange) {
            // Use one clock throughout a spoken line. A frozen voice sample
            // also freezes the lids, independent of the presentation clock.
            const auto next = std::lower_bound(voice.blinks.begin(), voice.blinks.end(), voiceTime);
            const double left = next == voice.blinks.begin() ? 0. : next[-1];
            const double right = next == voice.blinks.end() ? voice.duration : *next;
            double offset = voiceTime < left + (right - left) * .5 ? voiceTime - left : voiceTime - right;
            // Space extra blinks evenly through long uninterrupted passages.
            if (right - left > 5.6) {
                const double period = (right - left) / std::ceil((right - left) / 4.5);
                offset = (voiceTime - left) - period * std::round((voiceTime - left) / period);
            }
            if (voiceTime > .18 && voice.duration - voiceTime > .18)
                out.blink = offset < 0 ? smooth((offset + .12) / .11) : smooth((.14 - offset) / .125);
        } else if (!reduced) {
            const double t = std::fmod(visualTime, 17.3);
            for (const double center : {3.1, 7.8, 12.4, 12.77}) {
                const double d = std::abs(t - center);
                if (d < .11)
                    out.blink = std::max(out.blink, std::pow(std::cos(d / .11 * 1.5707963267948966), 2));
            }
        }
        if (talking) {
            // Fade from the first visible instant, as for the spoken gesture.
            double available = 0;
            for (const auto &event : voice.events) {
                if (voiceTime >= event.end)
                    available = std::max(available, event.end);
                if (voiceTime >= event.start && voiceTime < event.end) {
                    const double onset = std::max(available, event.start);
                    out.expression = event.expression;
                    out.expressionWeight =
                        .35 * std::min({1., (voiceTime - onset) / .35, (event.end - voiceTime) / .45});
                    break;
                }
            }
        }
        return out;
    }
};
