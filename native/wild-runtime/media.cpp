#include "media.h"
#include "resources/layout.h"
#include "audio/prepare.h"
#include "audio/sdl-clip.h"
#include "media-pointer.h"
#include "wild-ui.h"
#include "ui-renderer.h"
#include <windows.h>
#include <wincodec.h>
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <chrono>
#include <future>
#include <memory>
#include <sstream>
#include <vector>

namespace {
namespace fs = std::filesystem;
struct Layer {
    std::string file;
    float x0, x1, y0, y1, s0, s1;
};
struct Scene {
    unsigned act;
    std::string id, text[2], audio[2];
    float duration[2];
    std::vector<Layer> layers;
};
struct Sound {
    SDL_AudioStream *stream = nullptr;
    std::vector<Uint8> data;
};
struct Picture {
    std::unique_ptr<UiRenderer> renderer;
    Layer layer;
    bool pencil = false;
};

bool readIndex(const fs::path &file, std::vector<Scene> &scenes) {
    std::ifstream in(file, std::ios::binary);
    auto u32 = [&]() -> Uint32 {
        unsigned char b[4]{};
        in.read(reinterpret_cast<char *>(b), 4);
        return Uint32(b[0]) | Uint32(b[1]) << 8 | Uint32(b[2]) << 16 | Uint32(b[3]) << 24;
    };
    auto f32 = [&]() -> float {
        Uint32 bits = u32();
        float v;
        std::memcpy(&v, &bits, 4);
        return v;
    };
    auto str = [&]() -> std::string {
        Uint32 n = u32();
        if (n > 4096) {
            in.setstate(std::ios::failbit);
            return {};
        }
        std::string s(n, '\0');
        if (n)
            in.read(&s[0], n);
        return s;
    };
    char magic[4]{};
    in.read(magic, 4);
    if (!in || std::memcmp(magic, "WGM1", 4) || u32() != 50)
        return false;
    scenes.clear();
    for (int i = 0; i < 50 && in; ++i) {
        Scene s{};
        s.act = u32();
        s.id = str();
        s.text[0] = str();
        s.text[1] = str();
        for (int lang = 0; lang < 2; ++lang) {
            s.audio[lang] = str();
            s.duration[lang] = f32();
        }
        Uint32 n = u32();
        if (s.act < 1 || s.act > 10 || n < 1 || n > 16)
            return false;
        for (Uint32 k = 0; k < n; ++k) {
            Layer l{};
            l.file = str();
            l.x0 = f32();
            l.x1 = f32();
            l.y0 = f32();
            l.y1 = f32();
            l.s0 = f32();
            l.s1 = f32();
            s.layers.push_back(l);
        }
        scenes.push_back(std::move(s));
    }
    return in.good() && scenes.size() == 50;
}
bool safePath(const fs::path &base, const std::string &name, fs::path &result) {
    const fs::path rel = fs::u8path(name);
    if (rel.empty() || rel.is_absolute() || rel.has_root_name())
        return false;
    for (const auto &part : rel)
        if (part == "..")
            return false;
    result = base / rel;
    return true;
}
bool readPacked(const wild::resource::Location &location, std::vector<Uint8> &bytes) {
    auto input = location.stream(true);
    const auto size = input.tellg();
    if (size <= 0 || size > 32*1024*1024) return false;
    bytes.resize(size_t(size));
    return bool(input.seekg(0).read(reinterpret_cast<char *>(bytes.data()), size));
}
bool loadSound(const fs::path &file, Sound &sound) {
    SDL_AudioSpec spec{};
    if (!wild::audio::load(file, spec, sound.data, 180, 40u << 20)) return false;
    sound.stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, nullptr, nullptr);
    return sound.stream != nullptr;
}
void destroySound(Sound &sound) {
    if (sound.stream)
        SDL_DestroyAudioStream(sound.stream);
    sound.stream = nullptr;
    sound.data.clear();
}
void play(Sound &sound, float gain, bool restart) {
    if (!sound.stream || sound.data.empty())
        return;
    SDL_SetAudioStreamGain(sound.stream, std::clamp(gain, 0.f, 1.f));
    if (restart)
        SDL_ClearAudioStream(sound.stream);
    // Sound owns immutable PCM until destroySound has closed its stream.
    SDL_PutAudioStreamDataNoCopy(sound.stream, sound.data.data(), int(sound.data.size()), nullptr, nullptr);
    SDL_ResumeAudioStreamDevice(sound.stream);
}
bool image(IWICImagingFactory *factory, const fs::path &filename, std::vector<Uint8> &pixels, Uint32 &w,
           Uint32 &h) {
    IWICBitmapDecoder *decoder = nullptr;
    IWICBitmapFrameDecode *frame = nullptr;
    IWICFormatConverter *converter = nullptr;
    const auto location = wild::resource::locate(filename);
    std::vector<Uint8> png;
    HRESULT hr;
    if (!location.key.empty()) {
        if (!readPacked(location, png)) return false;
        IWICStream *stream = nullptr;
        hr = factory->CreateStream(&stream);
        if (SUCCEEDED(hr)) hr = stream->InitializeFromMemory(png.data(), DWORD(png.size()));
        if (SUCCEEDED(hr)) hr = factory->CreateDecoderFromStream(stream, nullptr, WICDecodeMetadataCacheOnLoad, &decoder);
        if (stream) stream->Release();
    } else {
        hr = factory->CreateDecoderFromFilename(filename.c_str(), nullptr, GENERIC_READ,
                                                 WICDecodeMetadataCacheOnLoad, &decoder);
    }
    if (SUCCEEDED(hr))
        hr = decoder->GetFrame(0, &frame);
    if (SUCCEEDED(hr))
        hr = factory->CreateFormatConverter(&converter);
    if (SUCCEEDED(hr))
        hr = converter->Initialize(frame, GUID_WICPixelFormat32bppRGBA, WICBitmapDitherTypeNone, nullptr, 0,
                                   WICBitmapPaletteTypeCustom);
    UINT width = 0, height = 0;
    if (SUCCEEDED(hr))
        hr = converter->GetSize(&width, &height);
    if (SUCCEEDED(hr) && width && height && width <= 4096 && height <= 4096) {
        pixels.resize(size_t(width) * height * 4);
        hr = converter->CopyPixels(nullptr, width * 4, UINT(pixels.size()), pixels.data());
    } else if (SUCCEEDED(hr))
        hr = E_INVALIDARG;
    if (converter)
        converter->Release();
    if (frame)
        frame->Release();
    if (decoder)
        decoder->Release();
    w = width;
    h = height;
    return SUCCEEDED(hr);
}
std::vector<std::string> lines(const std::string &text, size_t maxChars) {
    std::istringstream input(text);
    std::vector<std::string> out;
    std::string word, line;
    while (input >> word) {
        if (!line.empty() && line.size() + 1 + word.size() > maxChars) {
            out.push_back(line);
            line.clear();
        }
        if (!line.empty())
            line += ' ';
        line += word;
    }
    if (!line.empty())
        out.push_back(line);
    return out;
}
float mix(float a, float b, float t) {
    return a + (b - a) * t;
}
} // namespace

struct WildMedia::Impl {
    SDL_GPUDevice *gpu = nullptr;
    SDL_GPUTextureFormat format{};
    IWICImagingFactory *wic = nullptr;
    bool comOwned = false;
    fs::path base;
    std::vector<Scene> scenes;
    std::vector<Picture> pictures;
    std::unique_ptr<UiRenderer> black;
    Sound music, click, voice;
    std::future<wild::audio::Clip> menu;
    bool audioInit = false, musicOn = true, suspended = false, english = false, reduced = false;
    float musicGain = 1, sfxGain = 1, elapsed = 0;
    int scene = -1, width = 0, height = 0, nextScene = -1;
    float outgoing = -1, pencilProgress = 0, pencilSeed = 0;
    bool loadPending = false, voiceStarted = false;
    MediaPointer pointer;
    wild::audio::VoicePreparation voices;
    int requested = -1;
    bool waiting = false;
    void request(int index) {
        if (index == requested || !audioInit) return;
        fs::path path;
        if (index >= 0 && size_t(index) < scenes.size() && scenes[index].act == scenes[scene].act &&
            safePath(base, scenes[index].audio[english ? 1 : 0], path) && path.extension() == ".opus") {
            requested = index;
            voices.request(std::move(path));
        } else {
            requested = -1;
            voices.request({});
        }
    }
    void dropPictures() {
        for (auto &p : pictures)
            if (p.renderer)
                p.renderer->release();
        pictures.clear();
    }
};

WildMedia::~WildMedia() {
    release();
}
bool WildMedia::init(SDL_GPUDevice *gpu, SDL_GPUTextureFormat format) {
    if (impl || !gpu) {
        error = "Invalid media device";
        return false;
    }
    impl = new Impl;
    impl->gpu = gpu;
    impl->format = format;
    const char *base = SDL_GetBasePath();
    if (!base) {
        error = SDL_GetError();
        release();
        return false;
    }
    impl->base = fs::u8path(base) / "media";
    if (!readIndex(impl->base / "timeline.wgm", impl->scenes)) {
        error = "Invalid cinematic timeline";
        release();
        return false;
    }
    HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    impl->comOwned = SUCCEEDED(hr);
    if (FAILED(hr) && hr != RPC_E_CHANGED_MODE) {
        error = "COM initialization failed";
        release();
        return false;
    }
    hr = CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&impl->wic));
    if (FAILED(hr)) {
        error = "Windows image decoder unavailable";
        release();
        return false;
    }
    impl->black = std::make_unique<UiRenderer>();
    const Uint8 blackPixel[4] = {0, 0, 0, 255};
    if (!impl->black->init(gpu, format, blackPixel, 1, 1)) {
        error = SDL_GetError();
        release();
        return false;
    }
    impl->audioInit = SDL_InitSubSystem(SDL_INIT_AUDIO);
    if (!impl->audioInit)
        SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Audio unavailable; continuing silently: %s", SDL_GetError());
    if (impl->audioInit) {
        try {
            impl->menu = std::async(std::launch::async, [path = impl->base / "menu.opus"] {
                return wild::audio::decode(path, 180);
            });
        } catch (const std::exception &e) {
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Menu music unavailable: %s", e.what());
        }
    }
    if (impl->audioInit && !loadSound(impl->base / "click.opus", impl->click))
        SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Menu click unavailable; continuing silently: %s",
                    SDL_GetError());
    return true; // Apply saved volume before the first sample.
}
void WildMedia::settings(bool on, float music, float sfx, bool suspended) {
    if (!impl)
        return;
    impl->musicOn = on;
    impl->musicGain = std::clamp(music, 0.f, 1.f);
    impl->sfxGain = std::clamp(sfx, 0.f, 1.f);
    impl->suspended = suspended;
    if (impl->music.stream) {
        SDL_SetAudioStreamGain(impl->music.stream, 0.55f * impl->musicGain);
        if (on && !suspended && !active)
            SDL_ResumeAudioStreamDevice(impl->music.stream);
        else
            SDL_PauseAudioStreamDevice(impl->music.stream);
    }
    if (impl->voice.stream) {
        SDL_SetAudioStreamGain(impl->voice.stream, impl->sfxGain);
        if (suspended)
            SDL_PauseAudioStreamDevice(impl->voice.stream);
        else
            SDL_ResumeAudioStreamDevice(impl->voice.stream);
    }
    if (impl->click.stream) {
        if (suspended)
            SDL_PauseAudioStreamDevice(impl->click.stream);
        else
            SDL_ResumeAudioStreamDevice(impl->click.stream);
    }
}
void WildMedia::click() {
    if (impl && !impl->suspended)
        play(impl->click, impl->sfxGain, true);
}
void WildMedia::reducedMotion(bool reduced) {
    if (impl)
        impl->reduced = reduced;
}
bool WildMedia::open(int act, bool english) {
    if (!impl || active || act < 1 || act > 10) {
        error = "Cinematic unavailable";
        return false;
    }
    auto it = std::find_if(impl->scenes.begin(), impl->scenes.end(),
                           [&](const Scene &s) { return int(s.act) == act; });
    if (it == impl->scenes.end()) {
        error = "Cinematic act unavailable";
        return false;
    }
    impl->scene = int(it - impl->scenes.begin());
    impl->english = english;
    impl->request(impl->scene);
    impl->elapsed = 0;
    impl->outgoing = -1;
    impl->nextScene = -1;
    impl->pointer.cancel();
    impl->loadPending = true;
    active = true;
    error.clear();
    if (impl->music.stream)
        SDL_PauseAudioStreamDevice(impl->music.stream);
    return true;
}
void WildMedia::event(const SDL_Event &ev) {
    if (!impl || !active)
        return;
    bool skip = false, next = false;
    if (ev.type == SDL_EVENT_KEY_DOWN && !ev.key.repeat) {
        skip = ev.key.key == SDLK_ESCAPE;
        next = ev.key.key == SDLK_RETURN || ev.key.key == SDLK_SPACE || ev.key.key == SDLK_RIGHT;
    }
    const int pointerAction = impl->pointer.event(ev, impl->width, impl->height);
    next = next || pointerAction == 1;
    skip = skip || pointerAction == 2;
    if (skip)
        close();
    else if (next && impl->outgoing < 0) {
        impl->nextScene = impl->scene + 1;
        impl->outgoing = 0;
        if (impl->voice.stream)
            SDL_ClearAudioStream(impl->voice.stream);
    }
}
bool WildMedia::prepare(SDL_GPUCommandBuffer *cmd, WildUI &ui, int w, int h, float dt) {
    if (!impl || !cmd || w <= 0 || h <= 0)
        return false;
    impl->width = w;
    impl->height = h;
    if (!active) {
        if (impl->menu.valid() && impl->menu.wait_for(std::chrono::seconds(0)) == std::future_status::ready) {
            try {
                auto clip = impl->menu.get();
                SDL_AudioSpec format{SDL_AUDIO_S16, clip.channels, wild::audio::rate};
                impl->music.stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &format, nullptr, nullptr);
                if (!impl->music.stream) throw std::runtime_error(SDL_GetError());
                impl->music.data = std::move(clip.data);
            } catch (const std::exception &e) {
                SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Menu music unavailable: %s", e.what());
            }
        }
        if (impl->musicOn && !impl->suspended && impl->music.stream &&
            SDL_GetAudioStreamQueued(impl->music.stream) == 0)
            play(impl->music, 0.55f * impl->musicGain, false);
        return true;
    }
    const auto blackVertex = [](float x, float y, float u, float v) {
        return UiVertex{x, y, u, v, 1, 1, 1, 1, 0, 0, 1, 1};
    };
    std::vector<UiVertex> black = {
        blackVertex(0, 0, 0, 0), blackVertex(float(w), 0, 1, 0),        blackVertex(float(w), float(h), 1, 1),
        blackVertex(0, 0, 0, 0), blackVertex(float(w), float(h), 1, 1), blackVertex(0, float(h), 0, 1)};
    if (!impl->black->prepare(cmd, black)) {
        error = SDL_GetError();
        return false;
    }
    if (impl->loadPending) {
        if (!SDL_WaitForGPUIdle(impl->gpu)) {
            error = SDL_GetError();
            close();
            return false;
        }
        impl->dropPictures();
        destroySound(impl->voice);
        const Scene &scene = impl->scenes[impl->scene];
        fs::path audio;
        if (!safePath(impl->base, scene.audio[impl->english ? 1 : 0], audio)) {
            error = "Invalid narration path";
            close();
            return false;
        }
        impl->request(impl->scene);
        for (size_t layerIndex = 0; layerIndex < scene.layers.size(); ++layerIndex) {
            const Layer &layer = scene.layers[layerIndex];
            fs::path filename;
            std::vector<Uint8> pixels;
            Uint32 iw = 0, ih = 0;
            if (!safePath(impl->base, layer.file, filename) || !image(impl->wic, filename, pixels, iw, ih)) {
                error = "Cinematic image unavailable: " + layer.file;
                close();
                return false;
            }
            Picture pic;
            pic.layer = layer;
            pic.renderer = std::make_unique<UiRenderer>();
            if (layerIndex == 0) {
                const fs::path guide = impl->base / "guides" / fs::u8path(scene.id + ".png");
                std::vector<Uint8> guidePixels;
                Uint32 gw = 0, gh = 0;
                if (image(impl->wic, guide, guidePixels, gw, gh) && gw == iw &&
                    gh == ih && iw <= 4096) {
                    std::vector<Uint8> joined(size_t(iw) * ih * 8);
                    for (Uint32 row = 0; row < ih; ++row) {
                        std::memcpy(joined.data() + size_t(row) * iw * 8,
                                    pixels.data() + size_t(row) * iw * 4, size_t(iw) * 4);
                        std::memcpy(joined.data() + size_t(row) * iw * 8 + size_t(iw) * 4,
                                    guidePixels.data() + size_t(row) * iw * 4, size_t(iw) * 4);
                    }
                    pixels.swap(joined);
                    iw *= 2;
                    pic.pencil = true;
                } else
                    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION,
                                "Cinematic pencil guide unavailable for scene %s", scene.id.c_str());
            }
            if (!pic.renderer->init(impl->gpu, impl->format, pixels.data(), iw, ih, pic.pencil)) {
                error = SDL_GetError();
                pic.renderer->release();
                close();
                return false;
            }
            impl->pictures.push_back(std::move(pic));
        }
        impl->waiting = impl->requested == impl->scene;
        if (impl->audioInit && !impl->waiting && !loadSound(audio, impl->voice))
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Narration unavailable; subtitles remain visible: %s",
                        SDL_GetError());
        impl->voiceStarted = false;
        impl->loadPending = false;
    }
    if (impl->waiting && impl->outgoing < 0) {
        wild::audio::Clip clip;
        if (impl->voices.take(clip)) {
            impl->waiting = false;
            if (clip.frames()) {
                SDL_AudioSpec spec{SDL_AUDIO_S16, clip.channels, wild::audio::rate};
                impl->voice.data = std::move(clip.data);
                impl->voice.stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, nullptr, nullptr);
            }
            if (!impl->voice.stream)
                SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Narration unavailable for scene %d", impl->scene);
            impl->request(impl->scene + 1);
        }
    }
    if (!impl->suspended) {
        const float step = std::clamp(dt, 0.f, 0.25f);
        if (impl->outgoing >= 0)
            impl->outgoing += step;
        else
            impl->elapsed += step;
    }
    const float fadeSeconds = impl->reduced ? 0.077f : 0.319f;
    if (impl->outgoing >= fadeSeconds) {
        if (impl->nextScene >= int(impl->scenes.size()) ||
            impl->scenes[impl->nextScene].act != impl->scenes[impl->scene].act) {
            close();
            return true;
        }
        impl->scene = impl->nextScene;
        impl->nextScene = -1;
        impl->outgoing = -1;
        impl->elapsed = 0;
        impl->loadPending = true;
        return true;
    }
    const Scene &scene = impl->scenes[impl->scene];
    const int lang = impl->english ? 1 : 0;
    const float duration = std::max(10.f, scene.duration[lang] + 0.8f);
    if (impl->waiting) impl->elapsed = std::min(impl->elapsed, fadeSeconds);
    const float storyTime = std::max(0.f, impl->elapsed - fadeSeconds);
    if (!impl->waiting && mediaVoiceMayStart(impl->outgoing >= 0, impl->voiceStarted, impl->suspended, impl->elapsed,
                           fadeSeconds)) {
        play(impl->voice, impl->sfxGain, true);
        impl->voiceStarted = true;
    }
    if (impl->outgoing < 0 && impl->voiceStarted && storyTime >= duration &&
        (!impl->voice.stream || SDL_GetAudioStreamQueued(impl->voice.stream) == 0 ||
         storyTime >= duration + 8.f)) {
        SDL_Event next{};
        next.type = SDL_EVENT_KEY_DOWN;
        next.key.key = SDLK_RIGHT;
        event(next);
    }
    const float t = std::clamp(storyTime / duration, 0.f, 1.f);
    impl->pencilProgress = impl->reduced ? 1.f : std::min(1.f, t * 2.f);
    impl->pencilSeed = std::strtof(scene.id.c_str(), nullptr) * 0.173f;
    const float fade = std::clamp(impl->elapsed / fadeSeconds, 0.f, 1.f) *
                       (impl->outgoing < 0 ? 1.f : 1.f - std::clamp(impl->outgoing / fadeSeconds, 0.f, 1.f));
    for (auto &pic : impl->pictures) {
        const auto &m = pic.layer;
        const float baseW = std::max(float(w), float(h) * 16.f / 9.f), baseH = baseW * 9.f / 16.f;
        const float scale = impl->reduced ? 1.f : mix(m.s0, m.s1, t), pw = baseW * scale, ph = baseH * scale;
        const float cx = w * .5f + (impl->reduced ? 0.f : baseW * mix(m.x0, m.x1, t) / 100.f),
                    cy = h * .5f - (impl->reduced ? 0.f : baseH * mix(m.y0, m.y1, t) / 100.f);
        const float x0 = cx - pw * .5f, x1 = cx + pw * .5f, y0 = cy - ph * .5f, y1 = cy + ph * .5f;
        const auto v = [fade](float x, float y, float u, float v) {
            return UiVertex{x, y, u, v, 1, 1, 1, fade, 0, 0, 1, 1};
        };
        const float u = pic.pencil ? .5f : 1.f;
        std::vector<UiVertex> vertices = {v(x0, y0, 0, 0), v(x1, y0, u, 0), v(x1, y1, u, 1),
                                          v(x0, y0, 0, 0), v(x1, y1, u, 1), v(x0, y1, 0, 1)};
        if (!pic.renderer->prepare(cmd, vertices)) {
            error = SDL_GetError();
            return false;
        }
    }
    auto caption = lines(scene.text[lang], w < 600 ? 42 : 78);
    const float font = std::clamp(float(w) / 48.f, 14.f, 24.f), lineHeight = font * 1.25f;
    const float padding = 10.f;
    const float panelHeight = lineHeight * caption.size() + 2.f * padding;
    const float panelTop = float(h) - 68.f - panelHeight;
    ui.sprite("button", float(w) * .07f, panelTop, float(w) * .86f, panelHeight, 0xffffffd9);
    for (size_t i = 0; i < caption.size(); ++i) {
        const float centerY = panelTop + padding + (float(i) + .5f) * lineHeight;
        ui.text(caption[i], float(w) * .5f, centerY, font, float(w) * .8f);
    }
    ui.sprite("button", float(w) - 305, float(h) - 55, 145, 42);
    ui.text(impl->english ? "Next" : "Avanzar", float(w) - 232.5f, float(h) - 34, 17, 125);
    ui.sprite("button", float(w) - 150, float(h) - 55, 140, 42);
    ui.text(impl->english ? "Skip" : "Saltar", float(w) - 80, float(h) - 34, 17, 120);
    return true;
}
void WildMedia::draw(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, Uint32 w, Uint32 h) {
    if (!impl || !active)
        return;
    impl->black->draw(cmd, pass, w, h);
    if (impl->loadPending)
        return;
    for (auto &pic : impl->pictures)
        pic.renderer->draw(cmd, pass, w, h, impl->pencilProgress, impl->pencilSeed);
}
void WildMedia::close() {
    if (!impl) {
        active = false;
        return;
    }
    active = false;
    impl->loadPending = false;
    impl->request(-1);
    impl->waiting = false;
    impl->pointer.cancel();
    destroySound(impl->voice);
    if (impl->music.stream && impl->musicOn && !impl->suspended)
        SDL_ResumeAudioStreamDevice(impl->music.stream);
}
void WildMedia::release() {
    if (!impl)
        return;
    active = false;
    if (impl->gpu)
        SDL_WaitForGPUIdle(impl->gpu);
    impl->dropPictures();
    if (impl->black)
        impl->black->release();
    destroySound(impl->voice);
    destroySound(impl->music);
    destroySound(impl->click);
    if (impl->audioInit)
        SDL_QuitSubSystem(SDL_INIT_AUDIO);
    if (impl->wic)
        impl->wic->Release();
    if (impl->comOwned)
        CoUninitialize();
    delete impl;
    impl = nullptr;
}
