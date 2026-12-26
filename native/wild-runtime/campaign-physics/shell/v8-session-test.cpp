#include "v8-session.h"
#include <filesystem>
#include <iostream>
#include <stdexcept>
int wmain(int argc, wchar_t **argv) {
    try {
        if (argc != 2)
            return 2;
        const auto dir = std::filesystem::path(argv[1]);
        for (int i = 0; i < 2; ++i) {
            wild::campaign::V8Session a(dir, dir);
            bool rejected = false;
            try {
                wild::campaign::V8Session b(dir, dir);
            } catch (const std::exception &) {
                rejected = true;
            }
            if (!rejected)
                throw std::runtime_error("overlap accepted");
            bool failed = false;
            try {
                (void)a.submit("{\"action\":\"invalid\"}");
            } catch (const std::exception &) {
                failed = true;
            }
            if (!failed)
                throw std::runtime_error("invalid command accepted");
            a.close();
        }
        std::cout << "two real sessions PASS\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
