#include "workforce.h"
#include <iostream>

using namespace wild::campaign::workforce;

// The reference runner supplies the same campaign inputs to both implementations.
int main() {
    Crew crew;
    int young, older;
    size_t n;
    double time;
    while (std::cin >> time >> young >> older >> n) {
        for (auto &v : crew) std::cin >> v;
        std::vector<Center> centers(n);
        for (auto &c : centers) std::cin >> c.id >> c.created >> c.plants;
        if (!std::cin) return 1;
        const auto bill = quote(crew, young, older, time);
        std::cout << (bill.ended ? -1 : bill.cost);
        for (const auto &row : assign(std::move(centers), crew)) {
            std::cout << ' ' << (row.center.empty() ? "-" : row.center);
            for (int p : allocationOrder)
                for (int j = 0; j < row.crew[p]; ++j) std::cout << ' ' << names[p];
        }
        std::cout << '\n';
    }
    if (!std::cin.eof()) return 2;
    for (int invalid : {-1, 1000}) {
        try {
            quote({0, 0, invalid, 0}, 40, 30, 0);
            return 3;
        } catch (const std::invalid_argument &) {}
    }
    return 0;
}
