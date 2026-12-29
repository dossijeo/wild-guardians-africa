#include "workforce.h"
#include <iostream>

using namespace wild::campaign::workforce;

// The reference runner supplies the same campaign inputs to both implementations.
int main() {
    // Alternative working day. Charge a single rounded invoice even if
    // neither shift divides the previous timetable's common denominator.
    constexpr ShiftEnds hours{240, 280};
    static_assert(invoicePeriod(hours) == 1680 && !invoicePeriod({0, 280}));
    const auto price = [&](double t) { return quote({1,1,1,1}, 40, 30, t, hours); };
    if (price(120).cost != 75 || price(std::nextafter(120., 0.)).cost != 76 ||
        price(std::nextafter(120., 121.)).cost != 75 || !price(240).ended ||
        quote({0,1,0,1}, 40, 30, 240, hours).cost != 10 ||
        quote({0,0,0,1}, 40, 30, 279, hours).ended ||
        !quote({0,0,0,1}, 40, 30, 280, hours).ended) return 4;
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
