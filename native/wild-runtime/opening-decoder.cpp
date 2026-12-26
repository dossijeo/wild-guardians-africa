#define NOMINMAX
#include "opening-decoder.h"
#include <windows.h>
#include <mfapi.h>
#include <mferror.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <algorithm>
#include <cstring>
#include <limits>
#include <sstream>
#include <utility>

namespace {
template <class T> void release(T *&p) {
    if (p) {
        p->Release();
        p = nullptr;
    }
}
std::string describe(const char *where, HRESULT hr) {
    std::ostringstream s;
    s << where << " (HRESULT 0x" << std::hex << static_cast<unsigned long>(hr) << ')';
    return s.str();
}
constexpr std::size_t width = 1280, height = 720, rowBytes = width * 4;
} // namespace
struct OpeningDecoder::Impl {
    HMODULE platform = nullptr, readwrite = nullptr;
    using Startup = HRESULT(WINAPI *)(ULONG, DWORD);
    using Shutdown = HRESULT(WINAPI *)();
    using CreateType = HRESULT(WINAPI *)(IMFMediaType **);
    using CreateAttributes = HRESULT(WINAPI *)(IMFAttributes **, UINT32);
    using GetStride = HRESULT(WINAPI *)(DWORD, DWORD, LONG *);
    using CreateReader = HRESULT(WINAPI *)(LPCWSTR, IMFAttributes *, IMFSourceReader **);
    Startup startup = nullptr;
    Shutdown shutdown = nullptr;
    CreateType createType = nullptr;
    CreateReader createReader = nullptr;
    GetStride getStride = nullptr;
    CreateAttributes createAttributes = nullptr;
    IMFSourceReader *reader = nullptr;
    LONG stride = 0;
    bool com = false, started = false, ended = false;
    void closeReader() {
        release(reader);
        stride = 0;
        ended = false;
    }
    ~Impl() {
        closeReader();
        if (started)
            shutdown();
        if (readwrite)
            FreeLibrary(readwrite);
        if (platform)
            FreeLibrary(platform);
        if (com)
            CoUninitialize();
    }
};
OpeningDecoder::OpeningDecoder() : impl_(new Impl) {}
OpeningDecoder::~OpeningDecoder() { delete impl_; }
bool OpeningDecoder::open(const std::filesystem::path &path) {
    error.clear();
    impl_->closeReader();
    auto fail = [&](const char *where, HRESULT hr) {
        error = describe(where, hr);
        impl_->closeReader();
        return false;
    };
    if (!impl_->com) {
        HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
        if (FAILED(hr))
            return fail("COM initialization failed", hr);
        impl_->com = true;
    }
    if (!impl_->platform)
        impl_->platform = LoadLibraryExW(L"mfplat.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (!impl_->readwrite)
        impl_->readwrite = LoadLibraryExW(L"mfreadwrite.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (!impl_->platform || !impl_->readwrite) {
        error = "Windows Media Foundation is unavailable";
        return false;
    }
    impl_->startup = reinterpret_cast<Impl::Startup>(GetProcAddress(impl_->platform, "MFStartup"));
    impl_->shutdown = reinterpret_cast<Impl::Shutdown>(GetProcAddress(impl_->platform, "MFShutdown"));
    impl_->createType =
        reinterpret_cast<Impl::CreateType>(GetProcAddress(impl_->platform, "MFCreateMediaType"));
    impl_->createAttributes =
        reinterpret_cast<Impl::CreateAttributes>(GetProcAddress(impl_->platform, "MFCreateAttributes"));
    impl_->getStride =
        reinterpret_cast<Impl::GetStride>(GetProcAddress(impl_->platform, "MFGetStrideForBitmapInfoHeader"));
    impl_->createReader =
        reinterpret_cast<Impl::CreateReader>(GetProcAddress(impl_->readwrite, "MFCreateSourceReaderFromURL"));
    if (!impl_->startup || !impl_->shutdown || !impl_->createType || !impl_->createReader ||
        !impl_->getStride || !impl_->createAttributes) {
        error = "Windows Media Foundation is incomplete";
        return false;
    }
    HRESULT hr;
    if (!impl_->started) {
        hr = impl_->startup(MF_VERSION, MFSTARTUP_FULL);
        if (FAILED(hr))
            return fail("Media Foundation initialization failed", hr);
        impl_->started = true;
    }
    IMFAttributes *attributes = nullptr;
    hr = impl_->createAttributes(&attributes, 1);
    if (SUCCEEDED(hr))
        hr = attributes->SetUINT32(MF_SOURCE_READER_ENABLE_VIDEO_PROCESSING, TRUE);
    if (SUCCEEDED(hr))
        hr = impl_->createReader(path.c_str(), attributes, &impl_->reader);
    release(attributes);
    if (FAILED(hr))
        return fail("Opening video failed", hr);
    hr = impl_->reader->SetStreamSelection(MF_SOURCE_READER_ALL_STREAMS, FALSE);
    if (SUCCEEDED(hr))
        hr = impl_->reader->SetStreamSelection(MF_SOURCE_READER_FIRST_VIDEO_STREAM, TRUE);
    if (FAILED(hr))
        return fail("Selecting video stream failed", hr);
    IMFMediaType *type = nullptr;
    hr = impl_->createType(&type);
    if (SUCCEEDED(hr))
        hr = type->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
    if (SUCCEEDED(hr))
        hr = type->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_RGB32);
    if (SUCCEEDED(hr))
        hr = impl_->reader->SetCurrentMediaType(MF_SOURCE_READER_FIRST_VIDEO_STREAM, nullptr, type);
    release(type);
    if (FAILED(hr))
        return fail("BGRA video conversion unavailable", hr);
    hr = impl_->reader->GetCurrentMediaType(MF_SOURCE_READER_FIRST_VIDEO_STREAM, &type);
    if (FAILED(hr))
        return fail("Reading video format failed", hr);
    UINT64 size = 0;
    UINT32 rawStride = 0;
    hr = type->GetUINT64(MF_MT_FRAME_SIZE, &size);
    if (SUCCEEDED(hr) && (UINT32(size >> 32) != width || UINT32(size) != height))
        hr = MF_E_INVALIDMEDIATYPE;
    if (SUCCEEDED(hr)) {
        if (FAILED(type->GetUINT32(MF_MT_DEFAULT_STRIDE, &rawStride))) {
            LONG defaultStride = 0;
            hr = impl_->getStride(MFVideoFormat_RGB32.Data1, static_cast<DWORD>(width), &defaultStride);
            rawStride = static_cast<UINT32>(defaultStride);
        }
        impl_->stride = static_cast<LONG>(rawStride);
        if (!impl_->stride || impl_->stride == std::numeric_limits<LONG>::min() ||
            std::abs(static_cast<long long>(impl_->stride)) < static_cast<long long>(rowBytes))
            hr = MF_E_INVALIDMEDIATYPE;
    }
    release(type);
    if (FAILED(hr))
        return fail("Unsupported video dimensions or stride", hr);
    return true;
}
bool OpeningDecoder::next(std::uint8_t *bgra, std::size_t capacity, double &pts, bool &eof) {
    error.clear();
    if (!impl_->reader || !bgra || capacity < rowBytes * height) {
        error = "Video decoder is not ready or frame buffer is too small";
        return false;
    }
    if (impl_->ended) {
        eof = true;
        return true;
    }
    for (;;) {
        DWORD flags = 0;
        LONGLONG time = 0;
        IMFSample *sample = nullptr;
        HRESULT hr = impl_->reader->ReadSample(MF_SOURCE_READER_FIRST_VIDEO_STREAM, 0, nullptr, &flags, &time,
                                               &sample);
        if (FAILED(hr)) {
            release(sample);
            error = describe("Reading video sample failed", hr);
            return false;
        }
        if (flags & MF_SOURCE_READERF_ERROR) {
            release(sample);
            error = "Video stream failed";
            return false;
        }
        if (flags & MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED) {
            IMFMediaType *actual = nullptr;
            HRESULT change = impl_->reader->GetCurrentMediaType(MF_SOURCE_READER_FIRST_VIDEO_STREAM, &actual);
            UINT64 dimensions = 0;
            GUID subtype{};
            UINT32 stride = 0;
            if (SUCCEEDED(change))
                change = actual->GetUINT64(MF_MT_FRAME_SIZE, &dimensions);
            if (SUCCEEDED(change))
                change = actual->GetGUID(MF_MT_SUBTYPE, &subtype);
            if (SUCCEEDED(change) && (UINT32(dimensions >> 32) != width || UINT32(dimensions) != height ||
                                      subtype != MFVideoFormat_RGB32))
                change = MF_E_INVALIDMEDIATYPE;
            if (SUCCEEDED(change)) {
                if (FAILED(actual->GetUINT32(MF_MT_DEFAULT_STRIDE, &stride))) {
                    LONG fallback = 0;
                    change =
                        impl_->getStride(MFVideoFormat_RGB32.Data1, static_cast<DWORD>(width), &fallback);
                    stride = static_cast<UINT32>(fallback);
                }
                const LONG parsed = static_cast<LONG>(stride);
                if (!parsed || parsed == std::numeric_limits<LONG>::min() ||
                    std::abs(static_cast<long long>(parsed)) < static_cast<long long>(rowBytes))
                    change = MF_E_INVALIDMEDIATYPE;
                if (SUCCEEDED(change))
                    impl_->stride = parsed;
            }
            release(actual);
            if (FAILED(change)) {
                release(sample);
                error = describe("Video format changed", change);
                return false;
            }
        }
        if (flags & MF_SOURCE_READERF_ENDOFSTREAM) {
            release(sample);
            impl_->ended = true;
            eof = true;
            return true;
        }
        if (!sample)
            continue;
        IMFMediaBuffer *buffer = nullptr;
        hr = sample->ConvertToContiguousBuffer(&buffer);
        release(sample);
        if (FAILED(hr)) {
            error = describe("Accessing video sample failed", hr);
            return false;
        }
        BYTE *data = nullptr;
        DWORD maximum = 0, used = 0;
        hr = buffer->Lock(&data, &maximum, &used);
        if (FAILED(hr)) {
            release(buffer);
            error = describe("Locking video sample failed", hr);
            return false;
        }
        const std::size_t pitch = static_cast<std::size_t>(std::abs(static_cast<long long>(impl_->stride)));
        if (!data || used < pitch * (height - 1) + rowBytes) {
            buffer->Unlock();
            release(buffer);
            error = "Video sample is truncated";
            return false;
        }
        for (std::size_t y = 0; y < height; ++y) {
            const std::size_t sourceY = impl_->stride < 0 ? height - 1 - y : y;
            auto *dst = bgra + y * rowBytes;
            std::memcpy(dst, data + sourceY * pitch, rowBytes);
            for (std::size_t x = 0; x < width; ++x)
                dst[x * 4 + 3] = 255;
        }
        buffer->Unlock();
        release(buffer);
        pts = static_cast<double>(time) / 10000000.;
        eof = false;
        return true;
    }
}
