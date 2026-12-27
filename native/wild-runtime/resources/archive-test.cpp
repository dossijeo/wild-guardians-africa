#include "layout.h"
#include "../campaign-physics/host-assets.h"
#include <algorithm>
#include <array>
#include <iostream>

namespace fs = std::filesystem;
using namespace wild::resource;

static void check(bool valid) {
    if (!valid) throw std::runtime_error("Resource test failed");
}

static void compare(const fs::path &loose, const fs::path &stage, const std::string &name) {
    check(!fs::exists(stage / name));
    std::ifstream reference(loose / name, std::ios::binary | std::ios::ate);
    const auto location = locate(stage / name);
    auto packed = location.stream(true);
    check(reference && packed && packed.tellg() == reference.tellg());
    auto left = std::streamoff(packed.tellg());
    check(left > 0);
    std::array<char, 32768> a, b;
    Input second(location.path, packed.region());
    check(second && second.tellg() == 0);
    packed.seekg(-1, std::ios::end);
    reference.seekg(-1, std::ios::end);
    check(packed.get() == reference.get() && packed.peek() == EOF);
    packed.clear();
    packed.seekg(1, std::ios::end);
    check(packed.fail());
    packed.clear();
    packed.seekg(-1, std::ios::beg);
    check(packed.fail());
    packed.clear();
    packed.seekg(0);
    reference.seekg(0);
    while (left) {
        auto n = std::min<std::streamoff>(a.size(), left);
        check(packed.read(a.data(), n) && reference.read(b.data(), n) &&
              std::equal(a.begin(), a.begin()+n, b.begin()));
        left -= n;
    }
    check(packed.peek() == EOF);
    check(second.tellg() == 0);
    reference.seekg(0);
    check(second.get() == reference.get());
}

int main(int argc, char **argv) {
    if (argc != 4) return 1;
    const auto root = fs::u8path(argv[1]), installed = fs::u8path(argv[2]);
    std::ifstream paths(fs::u8path(argv[3]));
    std::string name;
    int count = 0;
    wild::campaign::HostAssets host(installed);
    wild::campaign::HostAssets source(root);
    while (std::getline(paths, name)) {
        if (name.empty()) continue;
        if (name[0] == '!') {
            Input invalid(installed / name.substr(1), "lion.wga");
            check(!invalid);
        } else {
            compare(root, installed, name);
            if (name.find("motion-packs/") == 0) check(source.read(name) == host.read(name));
        }
        ++count;
    }
    std::cout << count << " resource checks\n";
    return count && paths.eof() ? 0 : 1;
}
