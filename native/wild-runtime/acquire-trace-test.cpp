#include "acquire-trace.h"
#include <fstream>
#include <iostream>
#include <string>
#include <vector>
#include <random>
int main() {
    const auto path = std::filesystem::temp_directory_path() /
                      ("wild-acquire-" + std::to_string(std::random_device{}()) + ".csv");
    const auto output = path.u8string();
    AcquireTrace t;
    t.push(200, 100, 110, 160, 0, true, false);
    t.push(300, 220, 210, 270, 0, false, false); // invalid timestamps must not underflow
    t.push(400, 300, 330, 390, 2, false, true);
    if (!t.write(output.c_str()) || t.write(output.c_str()))
        return 1;
    std::ifstream f(path);
    std::vector<std::string> rows;
    for (std::string s; std::getline(f, s);)
        rows.push_back(s);
    f.close();
    std::filesystem::remove(path);
    if (rows.size() != 3 || rows[1] != "200,10,50,0,1,0,0" || rows[2] != "400,30,60,2,0,1,0")
        return 1;
    std::cout << "PASS split, invalid time, exclusive CSV\n";
}
