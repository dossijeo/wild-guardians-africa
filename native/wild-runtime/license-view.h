#pragma once
#include "ui-space.h"
#include "resources/sdl-root.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <sstream>
#include <string>
#include <vector>

// Native, paginated reader for the unmodified files in <exe>/licenses/.
// Host sends physical mouse positions and normalized SDL finger positions.
struct LicenseView {
    bool active = false;

    bool open(const std::string &id, bool english) {
        if (id != "ga" && id != "banga" && id != "bangaAuthors")
            return false;
        const char *base = wild::resource::basePath();
        if (!base)
            return false;
        const auto file = std::filesystem::u8path(base) / "licenses" / (id + ".txt");
        auto in = wild::resource::locate(file).stream(true);
        if (!in)
            return false;
        const auto size = in.tellg();
        if (size < 0 || size > 1024 * 1024)
            return false;
        std::string contents(static_cast<size_t>(size), '\0');
        in.seekg(0);
        if (!contents.empty() && !in.read(&contents[0], static_cast<std::streamsize>(contents.size())))
            return false;
        cachedWidth_ = 0;
        text_ = std::move(contents);
        id_ = id;
        english_ = english;
        page_ = 0;
        focus_ = 1;
        pressed_ = 0;
        active = true;
        return true;
    }

    void event(const SDL_Event &raw, int pixelWidth, int pixelHeight) {
        if (!active || pixelWidth <= 0 || pixelHeight <= 0)
            return;
        wild::engine::UiSpace space;
        space.resize(pixelWidth, pixelHeight, true);
        const auto ev = space.input(raw);
        const int w = space.width, h = space.height;
        const Layout &layout = readLayout(w, h);
        clampPage(layout);
        if (ev.type == SDL_EVENT_WINDOW_FOCUS_LOST || ev.type == SDL_EVENT_FINGER_CANCELED) {
            pressed_ = 0;
            return;
        }
        if (ev.type == SDL_EVENT_KEY_DOWN) {
            const auto key = ev.key.key;
            if (key == SDLK_ESCAPE) {
                if (!ev.key.repeat)
                    active = false;
                return;
            }
            if (key == SDLK_LEFT || key == SDLK_UP || key == SDLK_PAGEUP) {
                page_ = std::max(0, page_ - 1);
                return;
            }
            if (key == SDLK_RIGHT || key == SDLK_DOWN || key == SDLK_PAGEDOWN) {
                page_ = std::min(layout.pages - 1, page_ + 1);
                return;
            }
            if (key == SDLK_HOME) {
                page_ = 0;
                return;
            }
            if (key == SDLK_END) {
                page_ = layout.pages - 1;
                return;
            }
            if (key == SDLK_TAB && !ev.key.repeat) {
                focus_ = (focus_ + ((ev.key.mod & SDL_KMOD_SHIFT) ? 2 : 1)) % 3;
                return;
            }
            if ((key == SDLK_RETURN || key == SDLK_RETURN2 || key == SDLK_SPACE) && !ev.key.repeat) {
                activate(focus_ + 1, layout.pages);
                return;
            }
        }
        if (ev.type == SDL_EVENT_MOUSE_WHEEL && ev.wheel.y != 0) {
            const float direction = (ev.wheel.direction == SDL_MOUSEWHEEL_FLIPPED) ? -ev.wheel.y : ev.wheel.y;
            page_ = std::clamp(page_ + (direction > 0 ? -1 : 1), 0, layout.pages - 1);
            return;
        }
        const bool md = ev.type == SDL_EVENT_MOUSE_BUTTON_DOWN && ev.button.button == SDL_BUTTON_LEFT &&
                        ev.button.which != SDL_TOUCH_MOUSEID;
        const bool mu = ev.type == SDL_EVENT_MOUSE_BUTTON_UP && ev.button.button == SDL_BUTTON_LEFT &&
                        ev.button.which != SDL_TOUCH_MOUSEID;
        const bool fd = ev.type == SDL_EVENT_FINGER_DOWN, fu = ev.type == SDL_EVENT_FINGER_UP;
        if (md || fd) {
            float x = fd ? ev.tfinger.x * w : ev.button.x, y = fd ? ev.tfinger.y * h : ev.button.y;
            if (!pressed_) {
                pressed_ = hit(layout, x, y);
                touch_ = fd;
                pointer_ = fd ? ev.tfinger.fingerID : ev.button.which;
                touchId_ = fd ? ev.tfinger.touchID : 0;
                downX_ = x;
                downY_ = y;
            }
        }
        if (pressed_ && ((ev.type == SDL_EVENT_MOUSE_MOTION && !touch_ && ev.motion.which == pointer_) ||
                         (ev.type == SDL_EVENT_FINGER_MOTION && touch_ && ev.tfinger.fingerID == pointer_ &&
                          ev.tfinger.touchID == touchId_))) {
            float x = touch_ ? ev.tfinger.x * w : ev.motion.x, y = touch_ ? ev.tfinger.y * h : ev.motion.y;
            if (std::hypot(x - downX_, y - downY_) > 12.f)
                pressed_ = 0;
        }
        if (pressed_ &&
            ((mu && !touch_ && ev.button.which == pointer_) ||
             (fu && touch_ && ev.tfinger.fingerID == pointer_ && ev.tfinger.touchID == touchId_))) {
            float x = fu ? ev.tfinger.x * w : ev.button.x, y = fu ? ev.tfinger.y * h : ev.button.y;
            int selected = hit(layout, x, y), original = pressed_;
            pressed_ = 0;
            if (selected == original && std::hypot(x - downX_, y - downY_) <= 12.f) {
                focus_ = selected - 1;
                activate(selected, layout.pages);
            }
        }
    }

    void draw(WildUI &ui, int pixelWidth, int pixelHeight) {
        if (!active || pixelWidth <= 0 || pixelHeight <= 0)
            return;
        wild::engine::UiSpace space;
        space.resize(pixelWidth, pixelHeight, true);
        const size_t firstVertex = ui.vertices.size();
        const int w = space.width, h = space.height;
        const Layout &p = readLayout(w, h);
        clampPage(p);
        ui.sprite("white", 0, 0, float(w), float(h), 0x0d0809bd);
        ui.sprite("panel", p.x, p.y, p.w, p.h);
        const std::string title = id_ == "ga"      ? "Ga Maamli"
                                  : id_ == "banga" ? "Banga"
                                                   : (english_ ? "Banga authors" : "Autoría de Banga");
        ui.text(title, float(w) * .5f, p.y + 39, p.titleSize, p.w - 40, 0xffedc4ff, true);
        const int first = page_ * p.perPage;
        for (int i = 0; i < p.perPage && first + i < int(p.lines.size()); ++i)
            if (!p.lines[first + i].empty()) {
                const bool authors = id_ == "bangaAuthors";
                ui.text(p.lines[first + i], authors ? float(w) * .5f : p.x + p.w * .065f,
                        p.bodyY + p.lineHeight * (i + .5f), p.font, p.w * .87f, 0xfff0d7ff, false, !authors);
            }
        const std::string page =
            (english_ ? "Page " : "Página ") + std::to_string(page_ + 1) + " / " + std::to_string(p.pages);
        ui.text(page, float(w) * .5f, p.buttonY - 15, 13, p.w - 30, 0xffddb4ff);
        for (int i = 0; i < 3; i++) {
            const float x = p.buttonX[i];
            ui.sprite("button", x, p.buttonY, p.buttonWidth, p.buttonHeight);
            if (i == focus_)
                ui.sprite("focus", x - 2, p.buttonY - 2, p.buttonWidth + 4, p.buttonHeight + 4);
            const std::string label = i == 0 ? "<" : i == 2 ? ">" : english_ ? "Back" : "Volver";
            ui.text(label, x + p.buttonWidth * .5f, p.buttonY + p.buttonHeight * .5f, 16, p.buttonWidth - 12);
        }
        space.apply(ui, firstVertex);
    }

  private:
    struct Layout {
        float x, y, w, h, titleSize, font, lineHeight, bodyY, buttonY, buttonWidth, buttonHeight, buttonX[3];
        int perPage, pages;
        std::vector<std::string> lines;
    };
    std::string text_, id_;
    bool english_ = false, touch_ = false;
    int page_ = 0, focus_ = 1, pressed_ = 0;
    Uint64 pointer_ = 0, touchId_ = 0;
    float downX_ = 0, downY_ = 0;

    Layout cached_{};
    int cachedWidth_ = 0, cachedHeight_ = 0;
    const Layout &readLayout(int w, int h) {
        if (w != cachedWidth_ || h != cachedHeight_) {
            cached_ = makeLayout(w, h);
            cachedWidth_ = w;
            cachedHeight_ = h;
        }
        return cached_;
    }
    Layout makeLayout(int width, int height) const {
        Layout p{};
        const float W = float(width), H = float(height);
        p.w = std::min(W - 16.f, 900.f);
        p.h = std::min(H - 20.f, id_ == "bangaAuthors" ? 300.f : 850.f);
        p.x = (W - p.w) * .5f;
        p.y = (H - p.h) * .5f;
        p.titleSize = std::clamp(H * .045f, 16.f, 26.f);
        p.font = std::clamp(H * .035f, 12.f, 17.f);
        p.lineHeight = p.font * 1.35f;
        p.bodyY = p.y + (id_ == "bangaAuthors" ? p.h * .34f : 65.f);
        p.buttonHeight = std::clamp(H * .105f, 34.f, 43.f);
        p.buttonY = p.y + p.h - p.buttonHeight - 28.f;
        p.buttonWidth = std::min(140.f, (p.w - 56.f) / 3.f);
        const float gap = 8.f, total = 3 * p.buttonWidth + 2 * gap, left = (W - total) * .5f;
        for (int i = 0; i < 3; i++)
            p.buttonX[i] = left + i * (p.buttonWidth + gap);
        const int columns = std::max(8, int((p.w - 52.f) / (p.font * .68f)));
        std::istringstream input(text_);
        std::string source;
        while (std::getline(input, source)) {
            if (!source.empty() && source.back() == '\r')
                source.pop_back();
            if (source.empty()) {
                p.lines.emplace_back();
                continue;
            }
            std::istringstream words(source);
            std::string word, line;
            while (words >> word) {
                while (int(word.size()) > columns) {
                    if (!line.empty()) {
                        p.lines.push_back(line);
                        line.clear();
                    }
                    p.lines.push_back(word.substr(0, columns));
                    word.erase(0, columns);
                }
                if (!line.empty() && int(line.size() + 1 + word.size()) > columns) {
                    p.lines.push_back(line);
                    line.clear();
                }
                if (!word.empty()) {
                    if (!line.empty())
                        line += ' ';
                    line += word;
                }
            }
            if (!line.empty())
                p.lines.push_back(line);
        }
        if (p.lines.empty())
            p.lines.emplace_back();
        p.perPage = std::max(1, int((p.buttonY - 24.f - p.bodyY) / p.lineHeight));
        p.pages = std::max(1, int((p.lines.size() + size_t(p.perPage) - 1) / size_t(p.perPage)));
        return p;
    }
    void clampPage(const Layout &p) { page_ = std::clamp(page_, 0, p.pages - 1); }
    static int hit(const Layout &p, float x, float y) {
        if (y < p.buttonY || y > p.buttonY + p.buttonHeight)
            return 0;
        for (int i = 0; i < 3; i++)
            if (x >= p.buttonX[i] && x <= p.buttonX[i] + p.buttonWidth)
                return i + 1;
        return 0;
    }
    void activate(int id, int pages) {
        if (id == 1)
            page_ = std::max(0, page_ - 1);
        else if (id == 2)
            active = false;
        else if (id == 3)
            page_ = std::min(pages - 1, page_ + 1);
    }
};
