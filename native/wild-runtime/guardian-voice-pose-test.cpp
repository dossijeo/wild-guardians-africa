#include "guardian-voice-pose.h"
#include <cmath>
#include <iostream>
int main(int argc, char **argv) {
    try {
        if (argc != 3)
            throw std::runtime_error("Expected tracks and reference");
        auto pose = GuardianVoicePose::load(argv[1]);
        std::ifstream in(argv[2]);
        const auto cases = nlohmann::json::parse(in);
        if (cases.size() != 6)
            throw std::runtime_error("Expected six voice cases");
        for (const auto &item : cases) {
            std::vector<float> actual;
            pose.sample(actual, item.at("visualTime"), item.at("gesture"), item.at("gestureTime"),
                        item.at("weight"));
            const auto expected = item.at("matrix").get<std::vector<float>>();
            if (actual.size() != expected.size())
                throw std::runtime_error("Bone count mismatch");
            double max = 0;
            for (size_t i = 0; i < actual.size(); i++)
                max = std::max(max, std::abs(double(actual[i]) - expected[i]));
            if (!std::all_of(actual.begin(), actual.end(), [](float v) { return std::isfinite(v); }))
                throw std::runtime_error("Invalid skin matrix");
            std::cout << item.at("voice").get<std::string>() << " max=" << max
                      << " matrices=" << actual.size() / 16 << '\n';
            if (max > 1e-5)
                throw std::runtime_error("Pose mismatch");
        }
        std::vector<float> idle, reduced;
        pose.sample(idle, 3.1, "", 0, 0);
        pose.sample(reduced, 3.1, "", 0, 0, true);
        if (idle.empty() || idle.size() != reduced.size() || idle == reduced)
            throw std::runtime_error("Idle/reduced pose invalid");
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
