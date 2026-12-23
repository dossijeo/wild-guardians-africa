#pragma once
// Include once, in the test executable only. Excludes worker threads, aligned new and C allocators.
#include <cstddef>
#include <cstdlib>
#include <new>
namespace allocation_test {
inline thread_local std::size_t calls = 0;
inline thread_local std::size_t bytes = 0;
} // namespace allocation_test
void *operator new(std::size_t size) {
    ++allocation_test::calls;
    allocation_test::bytes += size;
    if (void *p = std::malloc(size ? size : 1))
        return p;
    throw std::bad_alloc();
}
void *operator new[](std::size_t size) { return ::operator new(size); }
void operator delete(void *p) noexcept { std::free(p); }
void operator delete[](void *p) noexcept { std::free(p); }
void operator delete(void *p, std::size_t) noexcept { std::free(p); }
void operator delete[](void *p, std::size_t) noexcept { std::free(p); }
