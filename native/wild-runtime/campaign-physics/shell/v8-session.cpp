#include "v8-session.h"
#include "../host-assets.h"
#include <chrono>
#include <condition_variable>
#include <cstring>
#include <mutex>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>
#include <objbase.h>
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
    bool invalid = false;
};
Mailbox mailbox;
void receive(Id id, Raw *raw) {
    // Called with the isolate locked. Only transfer ownership and signal.
    std::lock_guard lock(mailbox.mutex);
    if (id < 1 || id > 2 || !raw || mailbox.results[id - 1])
        mailbox.invalid = true;
    else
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
        if (!mailbox.changed.wait_for(lock, 90s, [&] { return slot != nullptr || mailbox.invalid; }))
            throw std::runtime_error("V8 task timeout");
        if (mailbox.invalid)
            throw std::runtime_error("Invalid campaign VM callback");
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
    ~Isolate() {
        mr_free_context(context); // joins the context message loop before slots are reused
        std::lock_guard lock(mailbox.mutex);
        mailbox.results[0] = mailbox.results[1] = nullptr;
        mailbox.invalid = false;
    }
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
    Value dispatch(const Value &port, const std::string_view *line) {
        set(port, "input", line ? text(*line) : script("null"));
        script("wildDispatch()");
        wait(signalled);
        auto reply = get(port, "reply");
        if (reply->kind == stringKind)
            throw std::runtime_error(std::string(static_cast<char *>(reply->data), reply->size));
        if (!line) {
            if (reply->kind != 2)
                throw std::runtime_error("Failed to close campaign");
            return {};
        }
        if (reply->kind != bufferKind || reply->size < 12 || reply->size > 100 * 1024 * 1024 + 12 ||
            !reply->data || std::memcmp(reply->data, "WGP1", 4) != 0)
            throw std::runtime_error("Invalid response");
        return reply;
    }
};

std::mutex lifecycle;
bool active = false;
std::once_flag initialized;
std::filesystem::path initializedIcu;
} // namespace
namespace wild::campaign {
struct V8Session::Impl {
    std::unique_ptr<Isolate> vm;
    Value port{nullptr, Drop{0}};
    Value response{nullptr, Drop{0}};
    bool closed = false, poisoned = false;
    Impl(const std::filesystem::path &root, const std::filesystem::path &motionRoot) {
        HostAssets files(root, motionRoot);
        const auto icu = std::filesystem::canonical(root / "icudtl.dat");
        std::call_once(initialized, [&] {
            initializedIcu = icu;
            mr_init_v8("--single-threaded", icu.u8string().c_str());
        });
        if (initializedIcu != icu)
            throw std::runtime_error("V8 already initialized with another ICU path");
        vm = std::make_unique<Isolate>();
        port = vm->script("globalThis.wildPort={assets:Object.create(null)}");
        vm->bind(port);
        const auto assets = vm->get(port, "assets");
        vm->load(files, "wild-rules.js");
        vm->load(files, "wild-campaign-physics.js");
        // Keep the V8 asset contract and read just one spatial image. Older
        // standalone replay directories only contain the baseline module.
        bool simd = false;
#if defined(__x86_64__) && (defined(__clang__) || defined(__GNUC__)) && !defined(WILD_SPATIAL_SCALAR)
        simd = __builtin_cpu_supports("sse4.2") && std::filesystem::exists(root / "spatial-simd.wasm");
#endif
        for (const auto &name : HostAssets::dataPaths()) {
            const bool spatial = simd && name == "spatial-savanna.wasm";
            vm->publish(assets, name, spatial ? files.read("spatial-simd.wasm") : files.read(name));
        }
        vm->load(files, "wild-embedded.js");
    }
    void finish() {
        if (closed)
            return;
        closed = true;
        response.reset();
        try {
            if (!poisoned)
                vm->dispatch(port, nullptr);
        } catch (...) {
            port.reset();
            vm.reset();
            throw;
        }
        port.reset();
        vm.reset();
    }
    ~Impl() = default;
};
V8Session::V8Session(const std::filesystem::path &root, const std::filesystem::path &motionRoot) {
    std::lock_guard lock(lifecycle);
    if (active)
        throw std::runtime_error("A V8 session is already active");
    active = true;
    try {
        impl_ = std::make_unique<Impl>(root, motionRoot);
    } catch (...) {
        active = false;
        throw;
    }
}
void V8Session::close() {
    if (!impl_)
        return;
    try {
        impl_->finish();
    } catch (...) {
        impl_.reset();
        std::lock_guard lock(lifecycle);
        active = false;
        throw;
    }
    impl_.reset();
    std::lock_guard lock(lifecycle);
    active = false;
}
V8Session::~V8Session() noexcept {
    try {
        close();
    } catch (...) {
    }
}
std::string_view V8Session::submit(std::string_view input) {
    if (!impl_ || impl_->closed || impl_->poisoned)
        throw std::runtime_error("V8 session closed or failed");
    if (input.size() > 96u * 1024u * 1024u || input.find('\n') != std::string_view::npos)
        throw std::runtime_error("Invalid campaign input");
    impl_->response.reset();
    try {
        impl_->response = impl_->vm->dispatch(impl_->port, &input);
    } catch (...) {
        impl_->poisoned = true;
        throw;
    }
    return {static_cast<const char *>(impl_->response->data), impl_->response->size};
}
} // namespace wild::campaign
