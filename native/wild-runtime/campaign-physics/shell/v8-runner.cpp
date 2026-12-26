#include "v8-session.h"
#include <cstdio>
#include <filesystem>
#include <stdexcept>
#include <string>
#include <io.h>
#include <fcntl.h>
int wmain(int argc, wchar_t **argv) {
    try {
        if (argc != 1)
            throw std::runtime_error("Unexpected arguments");
        _setmode(_fileno(stdin), _O_BINARY);
        _setmode(_fileno(stdout), _O_BINARY);
        const auto dir = std::filesystem::absolute(argv[0]).parent_path();
        wild::campaign::V8Session session(dir, dir);
        std::string command;
        char chunk[32768];
        while (std::fgets(chunk, sizeof(chunk), stdin)) {
            command += chunk;
            if (command.size() > 96u * 1024u * 1024u + 1)
                throw std::runtime_error("Campaign input limit");
            if (!command.empty() && command.back() == '\n') {
                command.pop_back();
                const auto result = session.submit(command);
                if (std::fwrite(result.data(), 1, result.size(), stdout) != result.size() ||
                    std::fflush(stdout))
                    throw std::runtime_error("Campaign pipe closed");
                command.clear();
            }
        }
        if (!command.empty() || std::ferror(stdin))
            throw std::runtime_error("Truncated campaign input");
        session.close();
        return 0;
    } catch (const std::exception &e) {
        std::fprintf(stderr, "Local campaign: %s\n", e.what());
        return 1;
    }
}
