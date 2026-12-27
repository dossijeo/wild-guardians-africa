#include "frame-reader.h"
#include "frame-writer.h"
#include "frame-session.h"
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>
using wild::campaign::FrameReader;
static void check(bool value, const char *why) {
    if (!value)
        throw std::runtime_error(why);
}
static std::string frame(std::uint32_t j, std::uint32_t b) {
    std::string s = "WGP1";
    for (auto v : {j, b})
        for (int i = 0; i < 4; i++)
            s.push_back(char(v >> (8 * i)));
    return s;
}
static void sessionChecks() {
    using Json = nlohmann::json;
    wild::campaign::FrameSession session;
    auto reply = Json::parse(R"({"impactOwners":{"session":"A","seq":1,"rows":[
        {"id":"animal-1","phase":"falling","species":"lion","since":3,"palette":false,"joints":1},
        {"id":"animal-2","phase":"rolling","species":"rhino","since":2,"palette":false,"joints":1}]},
        "elapsed":4,"palettes":[],"actors":[["animal-2","rhino"],["animal-1","lion"]]})");
    constexpr unsigned size = 24 + 64;
    std::vector<uint8_t> bytes(2 * size);
    bytes[26] = 0x80;
    bytes[27] = 0x3f; // float 1
    bytes[size + 6] = 0xf0;
    bytes[size + 7] = 0x3f; // double 1
    session.accept(reply, bytes);
    auto checkFirst = [&] {
        check(session.find("animal-1") && session.find("animal-1")->bones.at(0) == 1 &&
                  session.find("animal-2") && session.find("animal-2")->origin[0] == 1,
              "pair identity");
    };
    auto reject = [&](const Json &j, const std::vector<uint8_t> &b) {
        try {
            session.accept(j, b);
        } catch (const std::exception &) {
            checkFirst();
            return;
        }
        throw std::runtime_error("invalid frame accepted");
    };
    checkFirst();
    reject(reply, bytes);
    auto &meta = reply.at("impactOwners");
    meta["seq"] = 2u;
    meta["session"] = "B";
    reject(reply, bytes);
    meta["session"] = "A";
    reply["elapsed"] = 3;
    reject(reply, bytes);
    reply["elapsed"] = 4;
    auto &rows = meta["rows"];
    rows[1]["id"] = "animal-1";
    reject(reply, bytes);
    rows[1]["id"] = "animal-2";
    rows[1]["species"] = "lion";
    reject(reply, bytes);
    rows[1]["species"] = "rhino";
    bytes[27] = 0x7f;
    reject(reply, bytes);
    bytes[27] = 0x3f;
    bytes.pop_back();
    reject(reply, bytes);
    bytes.resize(size);
    // An ordinary row can receive its final local pose in the same packet
    // as another body's world palette. Neither section may consume the other.
    auto mixed = reply;
    auto &m = mixed.at("impactOwners");
    m["rows"].erase(1);
    mixed["actors"][0] = Json::parse(R"({"id":"animal-2","species":"rhino"})");
    auto &exits = m["exits"] = Json::parse(R"([{"id":"animal-2","species":"rhino","at":4,"bones":1}])");
    auto both = bytes;
    both.resize(size + 3 * 80);
    for (unsigned i = 0; i < 3; i++)
        for (unsigned k = 6; k < 10; k++) {
            auto off = size + i * 80 + k * 8;
            both[off + 6] = 0xf0;
            both[off + 7] = 0x3f;
        }
    reject(mixed, bytes);
    exits[0]["id"] = "animal-1";
    reject(mixed, both);
    exits[0]["id"] = "animal-2";
    exits[0]["at"] = 3;
    reject(mixed, both);
    exits[0]["at"] = 4;
    exits[0]["species"] = "lion";
    reject(mixed, both);
    exits[0]["species"] = "rhino";
    exits.push_back(Json(exits[0]));
    reject(mixed, both);
    exits.erase(1);
    both.back() = 0x7f;
    reject(mixed, both);
    both.back() = 0x3f;
    both[size + 55] = 0;
    reject(mixed, both);
    both[size + 55] = 0x3f;
    auto combined = session;
    combined.accept(mixed, both);
    auto copied = combined.takeExits();
    check(copied.size() == 1 && copied[0].id == "animal-2" && copied[0].transforms.size() == 3 &&
              copied[0].transforms[2].v[9] == 1 && combined.find("animal-1") && !combined.find("animal-2") &&
              combined.takeExits().empty(),
          "one-shot exit with physical prefix");
    rows[1]["joints"] = 0;
    session.accept(reply, bytes);
    check(session.find("animal-1") && !session.find("animal-2"), "missing pose reused");
    meta["seq"] = 3u;
    rows.clear();
    session.accept(reply, {});
    check(!session.find("animal-1"), "released actor retained");
}
int main() {
    try {
        sessionChecks();
        const auto packet = frame(2, 3) + std::string("{}\0\nX", 5);
        wild::campaign::FrameWriter writer;
        check(writer.write("{}", {0, 10, 'X'}) == packet, "binary wire compatibility");
        check(writer.write("[]") == frame(2, 0) + "[]", "stale body bytes");
        auto rejects = [&](std::string_view json, const std::vector<std::uint8_t> &data) {
            try {
                writer.write(json, data);
            } catch (const std::invalid_argument &) {
                return;
            }
            throw std::runtime_error("invalid frame accepted");
        };
        rejects("", {});
        rejects("{\n}", {});
        rejects("{}", std::vector<std::uint8_t>(FrameReader::maxBinary + 1));
        const std::string text = "{\"value\":\"" + std::string(65536, 'a') + "\"}";
        check(writer.write(text) == frame(static_cast<std::uint32_t>(text.size()), 0) + text, "large frame");
        for (std::size_t stride = 1; stride <= packet.size(); ++stride) {
            FrameReader r;
            for (std::size_t i = 0; i < packet.size(); i += stride)
                check(r.append(packet.data() + i, std::min(stride, packet.size() - i)), "fragment");
            check(r.ready() && r.json() == "{}" && r.binary() == std::vector<std::uint8_t>({0, 10, 'X'}),
                  "contents");
            check(!r.append("x", 1) && !r.ready() && !r.append(nullptr, 0), "excess sticky");
            r.reset();
            check(!r.ready() && r.append(packet.data(), packet.size()) && r.ready(), "reset");
        }
        FrameReader r;
        auto bad = frame(0, 0);
        check(!r.append(bad.data(), bad.size()), "zero json");
        r.reset();
        bad = frame(96u * 1024u * 1024u + 1, 0);
        check(!r.append(bad.data(), bad.size()), "json limit");
        r.reset();
        bad = frame(1, 4u * 1024u * 1024u + 1);
        check(!r.append(bad.data(), bad.size()), "binary limit");
        r.reset();
        bad = frame(1, 0) + "\n";
        check(!r.append(bad.data(), bad.size()), "json LF");
        r.reset();
        bad = frame(1, 0) + "xx";
        check(!r.append(bad.data(), bad.size()), "same fragment excess");
        r.reset();
        bad = frame(1, 0) + "x";
        check(r.append(bad.data(), bad.size()) && r.ready(), "valid retry");
        r.reset();
        check(!r.append(nullptr, 1), "null fragment");
        r.reset();
        bad = frame(1, 0);
        bad[0] = 'x';
        check(!r.append(bad.data(), bad.size()), "magic");
        std::cout << "frame-reader OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
