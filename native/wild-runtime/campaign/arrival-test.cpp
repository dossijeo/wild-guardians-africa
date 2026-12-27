#include "arrival.h"
#include <iostream>

extern "C" int spatial_body_count();

using namespace wild::campaign::workforce;

static void check(bool valid, const char *why) {
    if (!valid) throw std::runtime_error(why);
}

int main() try {
    constexpr double diameter = 2 * model::workerRadius;
    Json workers = Json::array();
    for (int i = 0; i < 5; ++i)
        workers.push_back({{"id","worker-"+std::to_string(i)}, {"profile","youngMale"},
                           {"x",i == 4 ? -10. : 0.}, {"z",0.}, {"status","arriving"}});
    auto snapshot = [&] { return Json{{"workers",workers},{"elapsed",1.},{"tasks",Json::array()}}; };
    check(spatial_body_count() == 0, "dirty test registry");
    {
        Arrivals a;
        std::uint64_t next = 1;
        for (auto &w : workers) a.request(w);
        a.admit(workers,next);
        check(next == 3 && a.body("worker-0") == 1 && a.body("worker-4") == 2, "independent doors");
        check(a.visibleRows(snapshot()).size() == 2 && workers.size() == 5, "invalid queue visibility");
        const auto move = [&](double x) {
            check(spatial_body_upsert(1,x,0.,model::workerRadius,0,1) == 1, "advance first actor");
            workers.at(0)["x"] = x;
            a.admit(workers,next);
        };
        move(diameter - 1e-5);
        check(next == 3 && a.pending("worker-1"), "released too early");
        move(diameter + 1e-5);
        check(next == 4 && a.body("worker-1") == 3 && a.pending("worker-2"), "wrong release order");
        for (auto &w : workers)
            w["nativeRouteAdmission"] = a.pending(w.at("id")) ? "pending-farm-arrival-resources" : "native-farm-arrival";
    }
    check(!spatial_body_count(), "body leak after first session");
    {
        Arrivals restored;
        std::uint64_t next = 1;
        const auto original = workers;
        for (const auto &w : workers) restored.restore(w,next);
        check(original == workers && restored.visibleRows(snapshot()).size() == 3, "restore changed actors");
        check(restored.pending("worker-2") && restored.pending("worker-3"), "queue changed");
        restored.release("worker-2");
        restored.release("worker-1");
        restored.admit(workers,next);
        check(restored.body("worker-3") == 4 && !restored.body("worker-2"), "queue cancellation");
    }
    check(!spatial_body_count(), "body leak after restore");
    std::cout << "Arrival occupancy, ordering, cancellation, restore and release passed\n";
    return 0;
} catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
}
