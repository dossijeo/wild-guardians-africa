#include "wait-fence-trace.h"
#include "fence-observation.h"
#include <fstream>
#include <iostream>
#include <string>
#include <vector>
#include <random>
int main() {
    namespace fs = std::filesystem;
    const auto path =
        fs::temp_directory_path() / ("wild-wait-fence-" + std::to_string(std::random_device{}()) + ".csv");
    const auto name = path.u8string();
    FenceObservation<int, 4, 8> q;
    if (!q.add(1, {10, 11, 0, 1, 1, 1}) || !q.add(2, {12, 13, 0, 2, 1, 1}))
        return 1;
    int phase = 0, releases = 0;
    uint64_t time = 20;
    auto poll = [&] {
        q.poll([&](int f) { return phase == 1 && f == 1; }, [&](int) { ++releases; }, [&] { return ++time; });
    };
    poll();
    auto before = q.pending();
    phase = 1;
    poll();
    auto after = q.pending();
    if (before != 2 || after != 1 || releases != 1 || q.size() != 1 || q.at(0).frame != 1)
        return 1;
    WaitFenceTrace t;
    t.push(50, 30, 40, before, after);
    t.push(60, 40, 39, 0, 0);
    t.push(70, 50, 60, 0, 1);
    if (!t.write(name.c_str()))
        return 1;
    if (t.write(name.c_str()))
        return 1;
    std::ifstream f(path);
    std::vector<std::string> rows;
    for (std::string s; std::getline(f, s);)
        rows.push_back(s);
    f.close();
    fs::remove(path);
    if (rows.size() != 2 || rows[1] != "50,30,40,2,1,1,0")
        return 1;
    q.abandon([&](int) { ++releases; });
    if (releases != 2 || q.pending() != 0)
        return 1;
    std::cout << "PASS pre/post fence, release, invalid rows, exclusive CSV\n";
}
