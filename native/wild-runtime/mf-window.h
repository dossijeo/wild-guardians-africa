#pragma once
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <shlwapi.h>
#include <algorithm>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <sstream>
#include <stdexcept>
#include <vector>
extern "C" HRESULT WINAPI MFCreateMFByteStreamOnStreamEx(IUnknown *, IMFByteStream **);
namespace music_window {
template <class T> struct Com {
    T *p = nullptr;
    ~Com() {
        if (p)
            p->Release();
    }
    T **out() { return &p; }
    T *operator->() const { return p; }
    Com() = default;
    Com(const Com &) = delete;
    Com &operator=(const Com &) = delete;
};
inline void check(HRESULT h, const char *stage) {
    if (FAILED(h)) {
        std::ostringstream s;
        s << stage << " HRESULT=0x" << std::hex << uint32_t(h);
        throw std::runtime_error(s.str());
    }
}

struct Range {
    uint64_t startByte, endByte, firstSample, startSample, endSample;
};

// Run on a worker with COM/MF initialized, outside the audio and render threads.
// Input ranges are exclusive at the end. PCM is interleaved stereo at 48 kHz.
inline std::vector<int16_t> decode(const std::filesystem::path &path, const Range &w) {
    constexpr uint64_t delay = 528; // measured against continuous decoding of the two authored banks
    const uint64_t begin = w.startByte, end = w.endByte;
    if (end <= begin || end - begin > 4u * 1024 * 1024 || w.startSample >= w.endSample ||
        w.firstSample > w.startSample)
        throw std::invalid_argument("invalid MP3 window");
    const auto frames = w.endSample - w.startSample;
    const auto lead = w.startSample - w.firstSample;
    if (frames > 48000u * 7 || lead > 48000u * 2 || (w.startSample && lead < delay))
        throw std::invalid_argument("invalid MP3 coverage");

    // MF skips the first 528 frames of each independent stream. The first
    // window has no preroll. Prime it with one empty MPEG-1 Layer III frame
    // (32 kbps, 48 kHz, stereo, 1152 samples). Discard all of its output.
    // Subsequent windows already include original preroll from the manifest.
    const bool initial = w.startSample == 0;
    const size_t prefix = initial ? 96 : 0;
    const auto skip = lead + (initial ? 1152 : 0) - delay;
    std::vector<uint8_t> bytes(prefix + size_t(end - begin));
    if (initial) {
        bytes[0] = 0xff;
        bytes[1] = 0xfb;
        bytes[2] = 0x14;
        bytes[3] = 0x64;
    }
    {
        std::ifstream in(path, std::ios::binary | std::ios::ate);
        if (!in)
            throw std::runtime_error("open MP3");
        const auto size = in.tellg();
        if (size < 0 || end > uint64_t(size))
            throw std::runtime_error("range outside MP3");
        in.seekg(std::streamoff(begin));
        if (!in.read(reinterpret_cast<char *>(bytes.data() + prefix), std::streamsize(end - begin)))
            throw std::runtime_error("short MP3 read");
    }
    Com<IStream> memory;
    memory.p = SHCreateMemStream(bytes.data(), UINT(bytes.size()));
    if (!memory.p)
        throw std::runtime_error("SHCreateMemStream");
    Com<IMFByteStream> stream;
    check(MFCreateMFByteStreamOnStreamEx(memory.p, stream.out()), "MF byte stream");
    Com<IMFSourceReader> reader;
    check(MFCreateSourceReaderFromByteStream(stream.p, nullptr, reader.out()), "MF source reader");
    Com<IMFMediaType> type;
    check(MFCreateMediaType(type.out()), "MF media type");
    check(type->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio), "major type");
    check(type->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_PCM), "PCM subtype");
    check(type->SetUINT32(MF_MT_AUDIO_NUM_CHANNELS, 2), "channels");
    check(type->SetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, 48000), "sample rate");
    check(type->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, 16), "bits");
    check(reader->SetCurrentMediaType(MF_SOURCE_READER_FIRST_AUDIO_STREAM, nullptr, type.p),
          "set audio format");
    Com<IMFMediaType> actual;
    check(reader->GetCurrentMediaType(MF_SOURCE_READER_FIRST_AUDIO_STREAM, actual.out()), "get audio format");
    UINT32 channels = 0, rate = 0, bits = 0;
    GUID subtype{};
    check(actual->GetGUID(MF_MT_SUBTYPE, &subtype), "read subtype");
    check(actual->GetUINT32(MF_MT_AUDIO_NUM_CHANNELS, &channels), "read channels");
    check(actual->GetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, &rate), "read sample rate");
    check(actual->GetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, &bits), "read bits");
    if (subtype != MFAudioFormat_PCM || channels != 2 || rate != 48000 || bits != 16)
        throw std::runtime_error("unexpected negotiated PCM format");
    std::vector<int16_t> result;
    result.reserve(size_t(frames) * 2);
    uint64_t seen = 0;
    for (unsigned iteration = 0; iteration < 10000; ++iteration) {
        DWORD flags = 0;
        Com<IMFSample> sample;
        check(reader->ReadSample(MF_SOURCE_READER_FIRST_AUDIO_STREAM, 0, nullptr, &flags, nullptr,
                                 sample.out()),
              "read sample");
        if (flags & MF_SOURCE_READERF_ERROR)
            throw std::runtime_error("MF source reader error");
        if (flags & (MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED | MF_SOURCE_READERF_NATIVEMEDIATYPECHANGED))
            throw std::runtime_error("MF media type changed");
        if (sample.p) {
            Com<IMFMediaBuffer> buffer;
            check(sample->ConvertToContiguousBuffer(buffer.out()), "audio buffer");
            BYTE *data = nullptr;
            DWORD len = 0;
            check(buffer->Lock(&data, nullptr, &len), "lock audio");
            if (len % 4) {
                buffer->Unlock();
                throw std::runtime_error("unaligned PCM");
            }
            const uint64_t n = len / 4, lo = std::max(seen, skip), hi = std::min(seen + n, skip + frames);
            if (hi > lo) {
                const auto old = result.size();
                result.resize(old + size_t(hi - lo) * 2);
                std::memcpy(result.data() + old, data + size_t(lo - seen) * 4, size_t(hi - lo) * 4);
            }
            check(buffer->Unlock(), "unlock audio");
            seen += n;
            if (seen >= skip + frames)
                break;
        }
        if (flags & MF_SOURCE_READERF_ENDOFSTREAM)
            break;
    }
    if (result.size() != frames * 2) {
        std::ostringstream s;
        s << "insufficient decoded coverage frames=" << result.size() / 2 << " requested=" << frames
          << " seen=" << seen;
        throw std::runtime_error(s.str());
    }
    return result;
}
} // namespace music_window
