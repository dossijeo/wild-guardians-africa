#include "palette-exchange.h"
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::motion;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    JointMatrix p{}, q{};
    for (int i = 0; i < 4; i++) {
        p.v[i * 5] = 1;
        q.v[i * 5] = 1;
    }
    q.v[12] = 3;
    const std::array<double, 3> origin{1, 2, 3};
    PaletteBatch batch(2, 2, 1);
    check(batch.appendPalette(1, origin, &p, 1), "append palette");
    check(batch.id(0) == 1 && batch.used() == 1 && batch.data()[0].v == p.v, "append content");
    check(!batch.appendPalette(1, origin, &q, 1), "duplicate rejected");
    check(!batch.appendPalette(2, origin, batch.data(), 1), "aliased input rejected");
    JointMatrix bad = q;
    bad.v[0] = std::numeric_limits<float>::quiet_NaN();
    check(!batch.appendPalette(2, origin, &bad, 1), "nonfinite rejected");
    check(batch.size() == 1 && batch.data()[0].v == p.v, "failed appends preserve data");
    check(batch.appendPalette(2, origin, &q, 1), "append second");
    check(!batch.appendPalette(3, origin, &q, 1), "capacity rejected");
    PaletteExchange exchange(2, 2);
    check(!exchange.acquire().batch, "no initial frame");
    ActorPalette actors[] = {{1, origin, &p, 1}, {2, origin, &q, 1}};
    check(exchange.publish(1, actors, 2), "publish first");
    const auto held = exchange.acquire();
    check(held.sequence == 1 && held.batch && held.batch->size() == 2, "acquire first");
    if (!held.batch || held.batch->size() != 2)
        return 1;
    check(!exchange.acquire().batch, "reject nested read");
    const auto first = held.batch->data()[0];
    actors[1].data = &bad;
    check(!exchange.publish(2, actors, 2), "last actor invalid");
    check(held.batch->data()[0].v == first.v, "failed publish preserves reader");
    actors[1].data = &q;
    check(exchange.publish(2, actors, 2), "failure does not consume sequence");
    check(exchange.publish(3, actors, 2), "publish newer while held");
    actors[1].data = &bad;
    check(!exchange.publish(4, actors, 2), "failed publish after unread frame");
    actors[1].data = &q;
    check(held.batch->data()[0].v == first.v, "held frame immutable");
    exchange.release();
    const auto latest = exchange.acquire();
    check(latest.sequence == 3 && latest.batch && latest.batch->size() == 2, "latest wins");
    exchange.release();
    check(!exchange.acquire().batch, "intermediate discarded");
    check(!exchange.publish(4, actors, 3), "too many actors");
    check(!exchange.publish(3, actors, 2), "sequence must increase");
    check(exchange.publish(4, nullptr, 0), "empty frame published");
    const auto empty = exchange.acquire();
    check(empty.sequence == 4 && empty.batch && empty.batch->size() == 0, "empty clears actors");
    exchange.release();
    check(exchange.publish(5, actors, 2), "reuse after empty");
    const auto reused = exchange.acquire();
    check(reused.sequence == 5 && reused.batch && reused.batch->size() == 2, "reused frame");
    exchange.release();
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
