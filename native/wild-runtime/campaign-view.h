#pragma once
#include "profile.h"
#include "wild-menu.h"
#include <utility>

// Details overlay for the current exploration session.
// Viewing a campaign is read-only and never advances the simulation.
struct CampaignView {
    Campaign game;
    Preferences graphics;
    bool active = false, fresh = false;
    SDL_FRect back{};
    bool armed = false;
    SDL_FingerID finger = 0;
    bool touch = false;
    bool inPlay=false;
    void open(Campaign snapshot, Preferences p, bool created) {
        game = std::move(snapshot);
        graphics = p;
        active = true;
        fresh = created;
        armed = false;
    }
    void close() {
        active = false;
        armed = false;
    }
    void event(const SDL_Event &ev, int w, int h) {
        if (ev.type == SDL_EVENT_KEY_DOWN && !ev.key.repeat &&
            (ev.key.key == SDLK_ESCAPE || ev.key.key == SDLK_RETURN || ev.key.key == SDLK_SPACE)) {
            close();
            return;
        }
        if (ev.type == SDL_EVENT_WINDOW_FOCUS_LOST || ev.type == SDL_EVENT_FINGER_CANCELED)
            armed = false;
        auto hit = [&](float x, float y) {
            SDL_FPoint p{x, y};
            return SDL_PointInRectFloat(&p, &back);
        };
        if (ev.type == SDL_EVENT_FINGER_DOWN && !armed) {
            finger = ev.tfinger.fingerID;
            touch = true;
            armed = hit(ev.tfinger.x * w, ev.tfinger.y * h);
        } else if (ev.type == SDL_EVENT_MOUSE_BUTTON_DOWN && ev.button.button == SDL_BUTTON_LEFT && !armed) {
            touch = false;
            armed = hit(ev.button.x, ev.button.y);
        } else if (armed && touch && ev.type == SDL_EVENT_FINGER_UP && ev.tfinger.fingerID == finger) {
            armed = false;
            if (hit(ev.tfinger.x * w, ev.tfinger.y * h))
                close();
        } else if (armed && !touch && ev.type == SDL_EVENT_MOUSE_BUTTON_UP &&
                   ev.button.button == SDL_BUTTON_LEFT) {
            armed = false;
            if (hit(ev.button.x, ev.button.y))
                close();
        }
    }
    void draw(WildUI &ui, const WildMenu &menu, int w, int h) {
        const bool en = menu.english, portrait = h > w * 1.14f;
        const float cx = w * .5f, cy = h * .5f, pw = std::min(w * .95f, 800.f);
        const float ph = std::min(h * .96f, portrait ? 740.f : 530.f);
        const float top = cy - ph * .5f;
        ui.sprite("white", 0, 0, float(w), float(h), 0x07141080);
        ui.sprite("panel", cx - pw * .5f, top, pw, ph);
        ui.text(fresh ? (en ? "Campaign created" : "Partida creada")
                      : (en ? "Saved campaign" : "Partida guardada"),
                cx, top + ph * .112f, std::min(38.f, ph * .08f), pw * .86f, 0xffd989ff, true);
        const float iw = std::min(pw * (portrait ? .78f : .419f), ph * (portrait ? .395f : .585f));
        for (int i = 0; i < 2; ++i) {
            const auto idx = i ? game.culture : game.biome;
            const float x = cx + (portrait ? 0.f : (i ? .526f : -.526f) * iw),
                        y = top + ph * (portrait ? (.19f + .213f * i) : .195f);
            ui.sprite((i ? "culture" : "biome") + std::to_string(idx), x - iw / 2, y, iw, iw * .5f);
            ui.sprite("white", x - iw * .48f, y + iw * .347f, iw * .96f, iw * .137f, 0x102017dc);
            ui.text(i ? menu.cultureName(idx) : menu.biomeName(idx), x, y + iw * .413f,
                    std::min(24.f, iw * .085f), iw * .9f);
        }
        const float fy = portrait ? .647f : .551f;
        const auto day = (en ? "Day " : "Día ") + std::to_string(game.day) +
                         (en ? "   ·   Nights " : "   ·   Noches ") + std::to_string(game.nights) +
                         (en ? "   ·   Balance " : "   ·   Saldo ") + std::to_string(game.money);
        ui.text(day, cx, top + ph * fy, std::min(24.f, ph * .058f), pw * .84f, 0xffdc94ff);
        ui.text((en ? "Seed   " : "Semilla   ") + game.seed, cx, top + ph * (portrait ? .699f : .631f),
                std::min(19.f, ph * .048f), pw * .8f, 0xe2efdaff);
        ui.text(inPlay?(en ? "Campaign  ·  Simulation paused" : "Campaña  ·  Simulación en pausa"):
                (en ? "Exploration mode  ·  Simulation paused" : "Modo exploración  ·  Simulación en pausa"),
                cx, top + ph * (portrait ? .777f : .725f), std::min(20.f, ph * .05f), pw * .85f);
        const float bw = std::min(pw * .62f, 290.f), bh = std::clamp(ph * .117f, 36.f, 57.f);
        back = {cx - bw * .5f, top + ph * .866f - bh * .5f, bw, bh};
        ui.sprite("primary", back.x, back.y, bw, bh, armed ? 0xb3c3aaff : 0xffffffff);
        ui.text(en ? "Back" : "Volver", cx, back.y + bh * .5f, bh * .48f, bw * .8f);
    }
};
