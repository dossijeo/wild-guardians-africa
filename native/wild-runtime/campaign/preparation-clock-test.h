#pragma once
#include <cmath>
#include <stdexcept>
#include <json.hpp>
#include <string>

namespace wild::campaign::test {
// Both transports must distinguish initial placement from a paused hiring
// modal. A guided native session also waits through the first sowing.
template<class Send>
void preparationClock(const nlohmann::json &start, Send send, bool requireCenter=true) {
    using Json = nlohmann::json;
    auto check=[&](int request, bool hiring) {
        const Json view=send(Json{{"action","advance"},{"requestId",request},{"seconds",.25}});
        const auto &ack=view.at("advanceAck");
        const bool waiting=requireCenter && request<3;
        const auto time=requireCenter ? 0. : .25*(hiring?3:request);
        if (ack.at("requestId")!=request || ack.at("inputSecondsConsumed")!=((hiring || requireCenter)?0.:.25) ||
            (requireCenter && (view.at("waitingForCenter")!=waiting || view.at("waitingForFirstHire")==waiting)) ||
            view.at("hiring")!=hiring || std::abs(view.at("time").get<double>()-time)>1e-9 ||
            std::abs(view.at("elapsed").get<double>()-time)>1e-9)
            throw std::runtime_error("Initial clock mismatch at receipt "+std::to_string(request));
    };
    send(start);
    check(1,false);
    send(Json{{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
    check(2,false);
    send(Json{{"action","recommended"}});
    check(3,false);
    const Json guide=send(Json{{"action","tutorialGuide"},{"toolKind","plant"}});
    const auto &at=guide.at("guide").at("target").at("position");
    send(Json{{"action","plant"},{"crop",0},{"x",at[0]},{"z",at[2]}});
    check(4,true);
}
} // namespace wild::campaign::test
