#include "response-effects.h"
#include <fstream>
#include <random>
#include <iostream>
#include <string>
#include <vector>
using S = ResponseEffects::Status;
static uint64_t ticks = 0;
static uint64_t clockNow() { return ++ticks; }
static void check(bool b, const char *text) {
    if (!b)
        throw std::runtime_error(text);
}
int main() {
    try {
        const auto path = std::filesystem::temp_directory_path() /
                          ("wild-effects-" + std::to_string(std::random_device{}()) + ".csv");
        ResponseEffects q(1, 100000);
        q.enableTrace(path.u8string(), clockNow);
        check(q.begin(1), "begin");
        check(q.submit(1, 1, "1", "advance", {{"money", 1}}) == S::accepted, "submit");
        check(q.submit(1, 2, "2", "advance", {{"money", 2}}) == S::full, "full");
        check(q.submit(1, 2, "2", "advance", {{"money", 2}}) == S::full, "repeat full");
        auto one = q.take(1);
        check(one && q.ack(1, one->sequence), "ack 1");
        check(q.submit(1, 2, "2", "advance", {{"money", 2}}) == S::accepted, "resume");
        auto two = q.take(1);
        check(two && q.ack(1, two->sequence), "ack 2");
        q.close();
        check(q.writeTrace(), "write");
        check(!q.writeTrace(), "exclusive");
        std::ifstream in(path);
        std::vector<std::string> lines;
        for (std::string s; std::getline(in, s);)
            lines.push_back(s);
        in.close();
        std::filesystem::remove(path);
        check(lines.size() == 7, "row count");
        check(lines[1].find(",full,2,1,") != std::string::npos, "full row");
        check(lines[2].find(",take,1,1,") != std::string::npos, "take row");
        check(lines[3].find(",ack,1,0,0,1,100000,0") != std::string::npos, "ack row");
        check(lines[4].find(",resumed,2,1,") != std::string::npos, "resume row");
        std::cout << "PASS full deduplicated; take, ack, resumed; exclusive CSV\n";
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
