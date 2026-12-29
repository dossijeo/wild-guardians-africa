#pragma once
#include "world-frame.h"
#include "world-surface.h"
#include "field-geometry.h"
#include <algorithm>
#include <cmath>
#include <vector>
#include "receiver-draw.h"

struct DefenseVertex {
    float x, y, z, r, g, b, a;
    float nx = 0, ny = 0, nz = 0, age = 0;
};

// Two crossed ribbons keep the beam visible when viewed along either axis.
// The endpoints follow the sampled hands, not the character's bounding box.
inline void guardianBeams(std::vector<DefenseVertex> &out, const WorldEffect &e, bool right, float x, float y,
                          float z, float cameraDistance = 9.f) {
    constexpr float pi = 3.14159265f;
    const bool attack = e.kind == "cast-attack", grow = e.kind == "cast-growth",
               multi = e.kind == "cast-multiply";
    if (!(e.age >= 0) || (attack && (!right || e.age >= .52f)) || (!attack && e.age >= 1.25f))
        return;
    const float r = attack  ? 1
                    : grow  ? .66f
                    : multi ? .90f
                            : .55f,
                g = attack  ? .81f
                    : grow  ? 1.f
                    : multi ? .71f
                            : .91f,
                b = attack  ? .47f
                    : grow  ? .55f
                    : multi ? 1
                            : .93f;
    // Keep the core legible at strategic zoom without covering distant plots.
    const float thickness = grow || multi ? std::clamp(cameraDistance / 8.f, 1.15f, 3.f) : 1.f;
    auto ray = [&](float ax, float ay, float az, float bx, float by, float bz, float alpha) {
        float dx = bx - ax, dz = bz - az, len = std::hypot(dx, dz);
        const float nx = len < .0001f ? 1.f : -dz / len, nz = len < .0001f ? 0.f : dx / len;
        auto strip = [&](float sx, float sy, float sz, float opacity) {
            DefenseVertex p{ax + sx, ay + sy, az + sz, r, g, b, opacity},
                q{ax - sx, ay - sy, az - sz, r, g, b, opacity},
                u{bx + sx, by + sy, bz + sz, r, g, b, opacity},
                v{bx - sx, by - sy, bz - sz, r, g, b, opacity};
            out.insert(out.end(), {p, q, u, u, q, v});
        };
        for (float width : {.065f, .022f}) {
            const float a = width > .04f ? alpha * .19f : alpha;
            width *= thickness;
            strip(nx * width, 0, nz * width, a);
            strip(0, width, 0, a);
        }
    };
    if (attack) {
        const float t = std::clamp((e.age - .14f) / .10f, 0.f, 1.f);
        const float tail = std::max({0.f, t - .65f, (e.age - .24f) / .28f});
        const float dx = e.toX - x, dy = e.toY - y, dz = e.toZ - z;
        ray(x + tail * dx, y + tail * dy, z + tail * dz, x + t * dx, y + t * dy, z + t * dz, 1.f - tail);
        return;
    }
    const float a = .7f * std::sin(pi * e.age / 1.25f);
    if (grow) {
        // A travelling section of a curve, rooted at the sampled hand. No particle history.
        const float head = std::min(1.f, e.age / .52f);
        const float tail = std::max(0.f, (e.age - .52f) / .73f);
        const float dx = e.toX - x, dz = e.toZ - z, length = std::max(.1f, std::hypot(dx, dz));
        const float side = right ? 1.f : -1.f;
        auto point = [&](float u) {
            float envelope = std::sin(pi * u);
            float bend = side * envelope * (.24f + .12f * std::sin(7.f * u - 5.f * e.age));
            return DefenseVertex{x + u * dx - bend * dz / length,
                                 y + u * (e.toY - y) + envelope * (.42f + side * .13f * std::cos(6.f*u - 4.f*e.age)),
                                 z + u * dz + bend * dx / length, 0, 0, 0, 0};
        };
        auto previous = point(tail);
        for (int i = 1; i <= 18; ++i) {
            const float t = float(i) / 18.f;
            auto next = point(tail + (head - tail) * t);
            ray(previous.x, previous.y, previous.z, next.x, next.y, next.z, a * (.65f + .75f * t));
            previous = next;
        }
        // One small fan of light rises through the leaves as the front arrives.
        if (right && head == 1.f) {
            const float bloom = std::sin(pi * tail);
            for (int i = 0; i < 5; ++i) {
                const float angle = i * (2.f * pi / 5.f);
                const float spread = .38f * bloom;
                ray(e.toX, e.toY, e.toZ, e.toX + spread * std::cos(angle),
                    e.toY + bloom * (.48f + .12f * (i % 2)), e.toZ + spread * std::sin(angle), a * bloom);
            }
        }
        return;
    }
    if (!multi) {
        ray(x, y, z, e.toX, e.toY, e.toZ, a);
        return;
    }
    // Multiplication splits each hand's beam into three spokes as on WebGPU.
    const float mx = e.toX + .35f * (x - e.toX), my = e.toY + .35f * (y - e.toY) + .25f,
                mz = e.toZ + .35f * (z - e.toZ);
    ray(x, y, z, mx, my, mz, a);
    float t = std::clamp(e.age / .35f, 0.f, 1.f), radius = .65f * t * t * (3 - 2 * t);
    for (int i = 0; i < 3; i++) {
        float azimuth = (i + (right ? 3 : 0)) * pi / 3 + e.age * .5f;
        ray(mx, my, mz, e.toX + radius * std::cos(azimuth), e.toY, e.toZ + radius * std::sin(azimuth), a);
    }
}
struct DefenseTerrain {
    struct Chunk {
        int cx, cz;
        std::vector<float> heights;
    };
    std::vector<Chunk> chunks;
    void set(const WorldFrame &f) {
        chunks.clear();
        for (const auto &c : f.chunks)
            chunks.push_back({c.cx, c.cz, c.heights});
    }
    float height(float x, float z, float fallback) const {
        return wild::TerrainSurface{chunks}.height(x, z, fallback);
    }
};
template<class Terrain>
inline void buildDefenseGeometry(const std::vector<WorldEffect> &effects, const Terrain &terrain,
                                 std::vector<DefenseVertex> &out) {
    out.clear();
    constexpr float pi = 3.14159265359f;
    auto tri = [&](DefenseVertex a, DefenseVertex b, DefenseVertex c) {
        out.push_back(a);
        out.push_back(b);
        out.push_back(c);
    };
    for (const auto &e : effects) {
        if (!(std::isfinite(e.x) && std::isfinite(e.y) && std::isfinite(e.z) && std::isfinite(e.radius) &&
              std::isfinite(e.age) && std::isfinite(e.duration) && std::isfinite(e.toX) &&
              std::isfinite(e.toY) && std::isfinite(e.toZ)) ||
            e.radius <= 0 || e.radius > 100 || e.age < 0 || e.duration <= 0)
            continue;
        if ((e.kind == "shield" || e.kind == "attack" || e.kind == "growth" || e.kind == "multiply") &&
            e.age >= e.duration)
            continue;
        const float t = std::clamp(e.age / e.duration, 0.f, 1.f), pulse = .82f + .18f * std::sin(e.age * 3.f);
        // A negative normalTime.w marks placement guides only. The shader offsets
        // their depth through short meadow blades without shifting the ground hit.
        const bool guide = e.kind == "tutorial" || e.kind == "wall" || e.kind == "aim" || e.kind == "invalid";
        auto vertex = [guide](float x, float y, float z, float r, float g, float b, float a) {
            return DefenseVertex{x, y, z, r, g, b, guide ? .96f : a, 0, 0, 0, guide ? -1.f : 0.f};
        };
        auto ground = [&](float x, float z) { return terrain.height(x, z, e.y) + .07f; };
        auto ring = [&](float cx, float cz, float rad, float width, float r, float g, float b, float a) {
            for (int i = 0; i < 64; i++) {
                float q = 2 * pi * i / 64, q2 = 2 * pi * (i + 1) / 64;
                float s = std::sin(q), c = std::cos(q), s2 = std::sin(q2), c2 = std::cos(q2);
                float x0 = cx + s * (rad - width), z0 = cz + c * (rad - width), x1 = cx + s * (rad + width),
                      z1 = cz + c * (rad + width), x2 = cx + s2 * (rad - width), z2 = cz + c2 * (rad - width),
                      x3 = cx + s2 * (rad + width), z3 = cz + c2 * (rad + width);
                auto a0 = vertex(x0, ground(x0, z0), z0, r, g, b, a),
                     a1 = vertex(x1, ground(x1, z1), z1, r, g, b, a),
                     a2 = vertex(x2, ground(x2, z2), z2, r, g, b, a),
                     a3 = vertex(x3, ground(x3, z3), z3, r, g, b, a);
                tri(a0, a1, a2);
                tri(a2, a1, a3);
            }
        };
        if (e.kind.rfind("field-", 0)==0) {
            if (t<1) wild::render::fieldGeometry(e,terrain,vertex,tri);
            continue;
        }
        if (e.kind.rfind("receiver-",0)==0) {
            wild::receiver::draw(e,terrain,out);
            continue;
        }
        if (e.kind.rfind("village-", 0) == 0 || e.kind == "attack") {
            if (t >= 1) continue;
            // Short crossed flecks, in world space. No emitter or per-frame history.
            struct Contact { const char *kind; float r,g,b,spread,height,size; int count; };
            static constexpr Contact styles[] = {
                {"village-soil", .75f,.46f,.22f,.33f,.17f,.035f,6},
                {"village-seed", 1.f,.83f,.41f,.26f,.47f,.024f,6},
                {"village-splash", .47f,.87f,1.f,.35f,.25f,.028f,9},
                {"village-leaf", .66f,.85f,.24f,.63f,.76f,.041f,6},
                {"village-lift", .98f,.69f,.24f,.26f,.69f,.036f,5},
                {"village-step", .82f,.65f,.42f,.17f,.12f,.035f,3},
                {"village-drop", .84f,.63f,.38f,.82f,.42f,.059f,10},
                {"village-delivery", 1.f,.85f,.27f,.74f,1.6f,.054f,7},
                {"village-center", .92f,.69f,.42f,4.f,.66f,.105f,24},
                {"village-wall", .87f,.64f,.39f,1.1f,.56f,.069f,9},
                {"village-hire", 1.f,.87f,.49f,.82f,1.9f,.058f,8},
                {"village-arrival", .95f,.74f,.48f,.45f,.17f,.042f,6},
                {"village-repair", 1.f,.78f,.36f,.64f,1.15f,.046f,9},
                {"village-bless", 1.f,.92f,.51f,.83f,2.15f,.055f,12},
                {"village-rush", .91f,.72f,.49f,.39f,.25f,.046f,5},
                {"village-rise", .93f,.79f,.62f,.5f,.2f,.043f,7},
                {"village-impact", 1.f,.56f,.22f,.94f,1.05f,.068f,12},
                {"village-collapse", .84f,.57f,.33f,2.2f,1.48f,.13f,24},
                {"village-block", .45f,1.f,.94f,.64f,1.5f,.07f,12},
                {"attack", 1.f,.82f,.37f,1.45f,1.65f,.075f,14}
            };
            for (const auto &s : styles) {
                if (e.kind != s.kind) continue;
                const bool rising = e.kind == "village-delivery" || e.kind == "village-hire" || e.kind == "village-bless";
                const bool debris = e.kind == "village-collapse" || e.kind == "village-drop";
                const bool wide = rising || debris || e.kind == "village-leaf" || e.kind == "village-center" ||
                                  e.kind == "village-wall" || e.kind == "attack" || e.kind == "village-impact";
                // Reuse four of the nine flecks, with the original vertex budget.
                // A missing or ambiguous source retains the ground-only splash.
                const bool pour = (e.toX!=0 || e.toY!=0 || e.toZ!=0) && e.toY>e.y+.20f &&
                                  e.kind=="village-splash";
                for (int i = 0; i < s.count; ++i) {
                    const float u = std::clamp((t-.035f*(i%4))/.89f, 0.f, 1.f);
                    if (u <= 0 || u >= 1) continue;
                    const float arc = 4*u*(1-u), angle = e.x+e.z+i*2.4f;
                    const float radius = s.spread*(wide ? .65f+.35f*u : .2f+.8f*u)*(debris ? .5f+.125f*(i%6) : 1.f);
                    const float dx = radius*std::cos(angle), dz = radius*std::sin(angle);
                    const float rise = e.kind == "village-seed" ? 1-u*u : rising ? .4f+.6f*u : arc;
                    const float y = .04f + rise*s.height*(.72f+.14f*(i%3));
                    float px=e.x+dx, py=e.y+y, pz=e.z+dz, opacity=arc;
                    if (pour && i<4) {
                        const float v=std::clamp((t-.108f*i)/.52f,0.f,1.f);
                        const float scatter=.28f*v;
                        opacity=std::min(arc,8.f*v*(1.f-v));
                        px=e.toX+v*(e.x-e.toX)+scatter*dx;
                        pz=e.toZ+v*(e.z-e.toZ)+scatter*dz;
                        py=e.toY+(.33f*v+.67f*v*v)*(e.y+.06f-e.toY);
                    }
                    auto point = [&](float x, float h, float z) {
                        return vertex(px+x,py+h,pz+z,s.r,s.g,s.b,.92f*opacity);
                    };
                    const float w = s.size*(1-.36f*u)*(debris ? .6f+.2f*(i%5) : 1.f);
                    const float tilt = debris ? w*std::sin(angle+u*8) : 0.f;
                    auto top = point(tilt,1.6f*w,0), bottom = point(-tilt,-1.6f*w,0);
                    for (int axis : {0,1}) {
                        auto a = point(axis*w,0,(1-axis)*w), b = point(-axis*w,0,(axis-1)*w);
                        tri(top,a,b); tri(bottom,b,a);
                    }
                }
                break;
            }
            if (e.kind != "attack") continue;
        }
        if (e.kind == "shield") {
            // Beta 3 shieldDome in vfx-native.js. Build each geodesic sample once.
            auto smooth = [](float v) {
                float x = std::clamp(v, 0.f, 1.f);
                return x * x * (3 - 2 * x);
            };
            const float radius = e.radius, scale = radius / 1.65f;
            const float fade = smooth((e.age - .35f) / .55f) * smooth((e.duration - e.age) / .5f);
            if (fade < .005f)
                continue;
            constexpr int segments = 48, rows = 17;
            DefenseVertex points[rows + 1][segments];
            for (int j = 0; j <= rows; j++) {
                float lat = (pi * .5f) * j / rows, cs = std::cos(lat), sn = std::sin(lat);
                float inv = 1.f / std::hypot(cs, sn / 1.2f);
                for (int i = 0; i < segments; i++) {
                    float angle = 2 * pi * i / segments, nx = cs * std::cos(angle), nz = cs * std::sin(angle);
                    float x = e.x + radius * nx, z = e.z + radius * nz;
                    float y = terrain.height(x, z, e.y) + .04f * scale + radius * 1.2f * sn;
                    points[j][i] = {x,           y,           z,        123.f / 255,     207.f / 255,
                                    184.f / 255, .65f * fade, nx * inv, sn / 1.2f * inv, nz * inv,
                                    e.age};
                }
            }
            for (int j = 0; j < rows; j++)
                for (int i = 0; i < segments; i++) {
                    const int next = (i + 1) % segments;
                    tri(points[j][i], points[j][next], points[j + 1][i]);
                    tri(points[j + 1][i], points[j][next], points[j + 1][next]);
                }
            ring(e.x, e.z, radius - .0225f * scale, .0225f * scale, .38f, .84f, .73f, .68f * fade);
            ring(e.x, e.z, radius + .11f * scale, .01f * scale, .38f, .84f, .73f, .3f * fade);
        } else if (e.kind == "wall") {
            float dx = e.toX - e.x, dz = e.toZ - e.z, len = std::hypot(dx, dz);
            if (len < .001f)
                continue;
            float nx = -dz / len * .10f, nz = dx / len * .10f;
            int count = std::clamp(int(std::ceil(len)), 1, 256);
            for (int i = 0; i < count; i++) {
                float u = float(i) / count, v = float(i + 1) / count, x = e.x + dx * u, z = e.z + dz * u,
                      X = e.x + dx * v, Z = e.z + dz * v;
                auto a = vertex(x - nx, ground(x - nx, z - nz), z - nz, .55f, .94f, .52f, .60f),
                     b = vertex(x + nx, ground(x + nx, z + nz), z + nz, .55f, .94f, .52f, .60f),
                     c = vertex(X - nx, ground(X - nx, Z - nz), Z - nz, .55f, .94f, .52f, .60f),
                     d = vertex(X + nx, ground(X + nx, Z + nz), Z + nz, .55f, .94f, .52f, .60f);
                tri(a, b, c);
                tri(c, b, d);
            }
            ring(e.x, e.z, .3f, .06f, .68f, 1.f, .6f, .8f);
            ring(e.toX, e.toZ, .3f, .06f, .68f, 1.f, .6f, .8f);
        } else if (e.kind == "tutorial") {
            ring(e.x, e.z, e.radius + .045f * pulse, .022f, 1.f, .84f, .49f, .95f);
            ring(e.x, e.z, .66f * e.radius, .014f, 1.f, .94f, .73f, .92f);
        } else if (e.kind == "aim" || e.kind == "invalid")
            ring(e.x, e.z, e.radius, .075f, e.kind == "invalid" ? 1.f : .95f,
                 e.kind == "invalid" ? .20f : .81f, e.kind == "invalid" ? .12f : .32f, .8f * pulse);
        else if (e.kind == "blessing") {
            // Persistent blessings breathe in place, never replaying a cast on wrap.
            const float breath = .5f + .5f * std::sin(2*pi*t + e.x + e.z);
            ring(e.x, e.z, e.radius * (.88f + .08f*breath), .036f, 1.f, .84f, .38f, .4f + .21f*breath);
        } else if (e.kind == "attack" || e.kind == "growth" || e.kind == "multiply") {
            const bool attack = e.kind == "attack", grow = e.kind == "growth";
            if (!attack && e.age < 1.4f) {
                const float u = e.age / 1.4f;
                ring(e.x, e.z, e.radius, .025f, grow ? .55f : .9f, grow ? 1.f : .71f, grow ? .83f : 1.f,
                     .74f * (1-u)*(1-u));
                ring(e.x, e.z, .14f + .45f*u, .043f, 1.f, .86f, .38f, .85f * (1-u));
            }
            float phase = attack ? t : std::fmod(e.age * .35f, 1.f);
            float fade = attack ? (1 - t) * (1 - t)
                                : std::min(1.f, (e.duration - e.age) * 3.f) * (1 - phase) * .7f,
                  rad = e.radius * (.15f + .85f * phase);
            ring(e.x, e.z, rad, .07f, grow ? .42f : 1.f, grow ? 1.f : .70f, grow ? .56f : .20f, .75f * fade);
            ring(e.x, e.z, rad * .66f, .035f, grow ? .65f : 1.f, grow ? 1.f : .9f, grow ? .68f : .45f,
                 .48f * fade);
        }
    }
}
inline std::vector<DefenseVertex> defenseGeometry(const std::vector<WorldEffect> &effects,
                                                  const DefenseTerrain &terrain) {
    std::vector<DefenseVertex> out;
    buildDefenseGeometry(effects, terrain, out);
    return out;
}
