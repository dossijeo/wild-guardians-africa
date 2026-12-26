// Standalone validation host, one isolate per campaign process. V8's event
// loop never enters the game, SDL or a renderer. STDIN is data, never script.
#include "../host-assets.h"
#include <chrono>
#include <condition_variable>
#include <cstdio>
#include <cstdlib>
#include <string_view>
#include <cstring>
#include <mutex>
#include <memory>
#include <objbase.h>
#include <io.h>
#include <fcntl.h>

namespace {
// Minimal C ABI, pinned to MiniRacer 0.14.1 (exports.h, value.h).
#pragma pack(push, 1)
struct Raw {
    void *data;
    size_t size;
    uint8_t kind;
};
#pragma pack(pop)
static_assert(sizeof(Raw) == 17);
using Id = uint64_t;
extern "C" {
void mr_init_v8(const char *, const char *);
Id mr_init_context(void (*)(Id, Raw *));
void mr_free_context(Id);
void mr_free_value(Id, Raw *);
Raw *mr_alloc_string_val(Id, char *, Id, uint8_t);
Raw *mr_make_js_callback(Id, Id);
Raw *mr_get_object_item(Id, Raw *, Raw *);
Raw *mr_set_object_item(Id, Raw *, Raw *, Raw *);
Id mr_eval(Id, Raw *, Id);
}
constexpr unsigned stringKind = 5, bufferKind = 102;
constexpr Id evaluated = 1, signalled = 2;
using namespace std::chrono_literals;
struct Drop {
    Id context;
    void operator()(Raw *v) const { mr_free_value(context, v); }
};
using Value = std::unique_ptr<Raw, Drop>;
struct Mailbox {
    std::mutex mutex;
    std::condition_variable changed;
    Raw *results[2]{};
};
Mailbox mailbox;
void receive(Id id, Raw *raw) {
    // Called with the isolate locked. Only transfer ownership and signal.
    std::lock_guard lock(mailbox.mutex);
    if (id < 1 || id > 2 || !raw || mailbox.results[id - 1])
        std::abort();
    mailbox.results[id - 1] = raw;
    mailbox.changed.notify_one();
}
class Isolate {
    const Id context = mr_init_context(receive);
    Value checked(Raw *raw) {
        Value v(raw, Drop{context});
        if (!raw || !raw->kind)
            throw std::runtime_error("Invalid isolate handle");
        if (raw->kind >= 200)
            throw std::runtime_error(raw->data ? std::string(static_cast<char *>(raw->data), raw->size)
                                               : "Script failed");
        return v;
    }
    Value wait(Id id) {
        std::unique_lock lock(mailbox.mutex);
        auto &slot = mailbox.results[id - 1];
        if (!mailbox.changed.wait_for(lock, 90s, [&] { return slot != nullptr; }))
            throw std::runtime_error("V8 task timeout");
        auto *result = slot;
        slot = nullptr;
        lock.unlock();
        return checked(result);
    }

  public:
    Isolate() {
        if (!context)
            throw std::runtime_error("V8 context failed");
    }
    ~Isolate() { mr_free_context(context); }
    Isolate(const Isolate &) = delete;
    Isolate &operator=(const Isolate &) = delete;
    Value text(std::string_view s) {
        return checked(mr_alloc_string_val(context, const_cast<char *>(s.data()), s.size(), stringKind));
    }
    Value script(std::string_view code) {
        auto src = text(code);
        mr_eval(context, src.get(), evaluated);
        return wait(evaluated);
    }
    void load(const wild::campaign::HostAssets &assets, const char *name) {
        auto source = assets.read(name);
        script({reinterpret_cast<const char *>(source.data()), source.size()});
    }
    void set(const Value &object, const char *key, const Value &value) {
        auto k = text(key);
        checked(mr_set_object_item(context, object.get(), k.get(), value.get()));
    }
    Value get(const Value &object, const char *key) {
        auto k = text(key);
        return checked(mr_get_object_item(context, object.get(), k.get()));
    }
    void publish(const Value &assets, const std::string &path, const std::vector<uint8_t> &bytes) {
        // Only a size known from a packaged file enters this constant expression.
        auto buffer = script("new ArrayBuffer(" + std::to_string(bytes.size()) + ")");
        if (buffer->kind != bufferKind || !buffer->data || buffer->size != bytes.size())
            throw std::runtime_error("Invalid buffer");
        std::memcpy(buffer->data, bytes.data(), bytes.size());
        set(assets, path.c_str(), buffer);
    }
    void bind(const Value &port) {
        set(port, "signal", checked(mr_make_js_callback(context, signalled)));
        GUID id{};
        wchar_t value[40]{};
        if (FAILED(CoCreateGuid(&id)) || !StringFromGUID2(id, value, 40))
            throw std::runtime_error("Session id");
        set(port, "identity", text(std::string(value + 1, value + 37)));
    }
    void dispatch(const Value &port, const std::string *line) {
        set(port, "input", line ? text(*line) : script("null"));
        script("wildDispatch()");
        wait(signalled);
        auto reply = get(port, "reply");
        if (reply->kind == stringKind)
            throw std::runtime_error(std::string(static_cast<char *>(reply->data), reply->size));
        if (!line) {
            if (reply->kind != 2)
                throw std::runtime_error("Failed to close campaign");
            return;
        }
        if (reply->kind != bufferKind || reply->size < 12 || reply->size > 100 * 1024 * 1024 + 12 ||
            !reply->data || std::memcmp(reply->data, "WGP1", 4) != 0)
            throw std::runtime_error("Invalid response");
        if (std::fwrite(reply->data, 1, reply->size, stdout) != reply->size || std::fflush(stdout))
            throw std::runtime_error("Campaign pipe closed");
    }
};
void run(const std::filesystem::path &root) {
    const wild::campaign::HostAssets files(root, root.parent_path());
    const auto icu = root / "icudtl.dat";
    if (!std::filesystem::is_regular_file(icu))
        throw std::runtime_error("Missing ICU");
    mr_init_v8("--single-threaded", icu.u8string().c_str());
    Isolate vm;
    auto port = vm.script("globalThis.wildPort={assets:Object.create(null)}");
    vm.bind(port);
    const auto assets = vm.get(port, "assets");
    vm.load(files, "wild-rules.js");
    vm.load(files, "wild-campaign-physics.js");
    for (const auto &name : wild::campaign::HostAssets::dataPaths())
        vm.publish(assets, name, files.read(name));
    vm.load(files, "wild-embedded.js");
    std::string command;
    char chunk[32768];
    while (std::fgets(chunk, sizeof(chunk), stdin)) {
        command += chunk;
        if (command.size() > 96u * 1024 * 1024 + 1)
            throw std::runtime_error("Campaign input limit");
        if (!command.empty() && command.back() == '\n') {
            command.pop_back();
            vm.dispatch(port, &command);
            command.clear();
        }
    }
    if (!command.empty() || std::ferror(stdin))
        throw std::runtime_error("Truncated campaign input");
    vm.dispatch(port, nullptr);
}
} // namespace
int wmain(int argc, wchar_t **argv) {
    try {
        if (argc != 1)
            throw std::runtime_error("Unexpected arguments");
        _setmode(_fileno(stdin), _O_BINARY);
        _setmode(_fileno(stdout), _O_BINARY);
        run(std::filesystem::absolute(argv[0]).parent_path());
        return 0;
    } catch (const std::exception &e) {
        std::fprintf(stderr, "Local campaign: %s\n", e.what());
        return 1;
    }
}
