#pragma once
#include <algorithm>
#include <array>
#include "acting-beat.h"
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <json.hpp>
#include <map>
#include <stdexcept>
#include <string>
#include <vector>

// CPU palette in column-major format, compatible with GuardianRig::frames.
// Inputs are the already-selected clip/time/weight from GuardianGestureSample.
class GuardianVoicePose {
    using V = std::array<double, 4>;
    using M = std::array<double, 16>;
    struct Node {
        int parent;
        V p, q, s;
    };
    struct Bone {
        size_t node;
        M inverse;
    };
    struct Track {
        size_t node, times;
        int property;
        bool step;
        std::vector<double> values;
        float lag = 0;
    };
    struct Clip {
        double duration;
        std::vector<Track> tracks;
        unsigned stillHands = 0;
    };
    int leftShoulder=-1, rightShoulder=-1, leftHand=-1, rightHand=-1;
    int head=-1, leftEye=-1, rightEye=-1;
    std::array<int,4> tips{{-1,-1,-1,-1}};
    std::vector<Node> nodes_;
    std::vector<Bone> bones_;
    std::vector<std::vector<double>> times_;
    std::map<std::string, Clip> clips_;
    static V quat(V a, V b, double t) {
        if (t == 0)
            return a;
        if (t == 1)
            return b;
        double cos = 0;
        for (int i = 0; i < 4; i++)
            cos += a[i] * b[i];
        const double dir = cos >= 0 ? 1 : -1, sin2 = 1 - cos * cos;
        double s = 1 - t, k = t;
        if (sin2 > 2.220446049250313e-16) {
            double sn = std::sqrt(sin2), len = std::atan2(sn, cos * dir);
            s = std::sin(s * len) / sn;
            k = std::sin(t * len) / sn;
        }
        V v{};
        for (int i = 0; i < 4; i++)
            v[i] = a[i] * s + b[i] * k * dir;
        if (s == 1 - k) {
            double n = 0;
            for (double x : v)
                n += x * x;
            n = 1 / std::sqrt(n);
            for (double &x : v)
                x *= n;
        }
        return v;
    }
    static M multiply(const M &a, const M &b) {
        M r{};
        for (int c = 0; c < 4; c++)
            for (int row = 0; row < 4; row++)
                for (int k = 0; k < 4; k++)
                    r[c * 4 + row] += a[k * 4 + row] * b[c * 4 + k];
        return r;
    }
    static M matrix(const Node &n) {
        const double x = n.q[0], y = n.q[1], z = n.q[2], w = n.q[3], x2 = x + x, y2 = y + y, z2 = z + z,
                     xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2,
                     wx = w * x2, wy = w * y2, wz = w * z2;
        return {(1 - yy - zz) * n.s[0],
                (xy + wz) * n.s[0],
                (xz - wy) * n.s[0],
                0,
                (xy - wz) * n.s[1],
                (1 - xx - zz) * n.s[1],
                (yz + wx) * n.s[1],
                0,
                (xz + wy) * n.s[2],
                (yz - wx) * n.s[2],
                (1 - xx - yy) * n.s[2],
                0,
                n.p[0],
                n.p[1],
                n.p[2],
                1};
    }
    static V array(const nlohmann::json &j, size_t n) {
        if (!j.is_array() || j.size() != n)
            throw std::runtime_error("Invalid pose vector");
        V v{};
        for (size_t i = 0; i < n; i++) {
            v[i] = j[i].get<double>();
            if (!std::isfinite(v[i]))
                throw std::runtime_error("Nonfinite pose");
        }
        return v;
    }
    struct Acc {
        V value{};
        double weight = 0;
    };
    std::vector<std::array<Acc, 3>> acc;
    std::vector<Node> nodes;
    std::vector<M> world;

  public:
    static GuardianVoicePose load(const std::filesystem::path &file,
                                  const std::vector<std::string> *boneNames = nullptr) {
        if (std::filesystem::file_size(file) > 4 * 1024 * 1024)
            throw std::runtime_error("Guardian tracks too large");
        std::ifstream in(file, std::ios::binary);
        if (!in)
            throw std::runtime_error("Guardian tracks unavailable");
        return fromJson(nlohmann::json::parse(in), boneNames);
    }
    static GuardianVoicePose loadMemory(const std::uint8_t *data, std::size_t n,
                                        const std::vector<std::string> *boneNames = nullptr) {
        if (!data || !n || n > 4u*1024u*1024u)
            throw std::runtime_error("Invalid Guardian tracks buffer");
        return fromJson(nlohmann::json::parse(data, data+n), boneNames);
    }
    static GuardianVoicePose fromJson(const nlohmann::json &j,
                                     const std::vector<std::string> *boneNames = nullptr) {
        if (j.at("version") != 1)
            throw std::runtime_error("Bad Guardian tracks");
        GuardianVoicePose p;
        for (const auto &n : j.at("nodes")) {
            Node v{n.at("parent").get<int>(), array(n.at("position"), 3), array(n.at("quaternion"), 4),
                   array(n.at("scale"), 3)};
            if (v.parent >= int(p.nodes_.size()) || v.parent < -1)
                throw std::runtime_error("Invalid node hierarchy");
            const auto &name = n.at("name").get_ref<const std::string &>();
            const auto index=int(p.nodes_.size());
            if (name=="Head") p.head=index;
            else if (name=="ShoulderL") p.leftShoulder=index;
            else if (name=="ShoulderR") p.rightShoulder=index;
            else if (name=="HandL" || name=="HandR") {
                const bool left=name=="HandL";
                if (v.parent>=0 && j.at("nodes").at(size_t(v.parent)).at("name")==
                    (left?"ForearmL":"ForearmR"))
                    (left?p.leftHand:p.rightHand)=index;
            }
            else if (name=="EyeL") p.leftEye=index;
            else if (name=="EyeR") p.rightEye=index;
            else if (name.size()==12 && name.compare(0,8,"Feather0")==0 && name[8]>='0' &&
                     name[8]<='3' && name.compare(9,3,"Tip")==0)
                p.tips[name[8]-'0']=index;
            p.nodes_.push_back(v);
        }
        if (p.nodes_.empty() || p.nodes_.size() > 1024)
            throw std::runtime_error("Invalid nodes");
        for (const auto &b : j.at("bones")) {
            Bone v{};
            v.node = b.at("node").get<size_t>();
            if (v.node >= p.nodes_.size() || b.at("inverse").size() != 16)
                throw std::runtime_error("Invalid bone");
            for (int i = 0; i < 16; i++) {
                v.inverse[i] = b.at("inverse")[i].get<double>();
                if (!std::isfinite(v.inverse[i]))
                    throw std::runtime_error("Invalid bind");
            }
            if (boneNames && (p.bones_.size() >= boneNames->size() ||
                              boneNames->at(p.bones_.size()) != j.at("nodes").at(v.node).at("name")))
                throw std::runtime_error("Mismatched Guardian bone order");
            p.bones_.push_back(v);
        }
        if ((boneNames && p.bones_.size() != boneNames->size()) || p.bones_.empty() || p.bones_.size() > 1024)
            throw std::runtime_error("Invalid bones");
        for (const auto &s : j.at("timeSets")) {
            auto values = s.get<std::vector<double>>();
            if (values.empty())
                throw std::runtime_error("Empty times");
            for (size_t i = 0; i < values.size(); i++)
                if (!std::isfinite(values[i]) || values[i] < 0 || (i && values[i] <= values[i - 1]))
                    throw std::runtime_error("Invalid times");
            p.times_.push_back(std::move(values));
        }
        for (auto it = j.at("clips").begin(); it != j.at("clips").end(); ++it) {
            Clip c{it.value().at("duration").get<double>(), {}};
            if (!std::isfinite(c.duration) || c.duration <= 0)
                throw std::runtime_error("Invalid duration");
            for (const auto &t : it.value().at("tracks")) {
                const std::string prop = t.at("property"), interp = t.at("interpolation");
                Track tr{t.at("node").get<size_t>(), t.at("times").get<size_t>(),
                         prop == "position"     ? 0
                         : prop == "quaternion" ? 1
                         : prop == "scale"      ? 2
                                                : -1,
                         interp == "step", t.at("values").get<std::vector<double>>()};
                if (tr.node >= p.nodes_.size() || tr.times >= p.times_.size() || tr.property < 0 ||
                    (interp != "step" && interp != "linear") ||
                    tr.values.size() != p.times_[tr.times].size() * (tr.property == 1 ? 4 : 3) ||
                    std::any_of(
                        tr.values.begin(), tr.values.end(), [](double x) { return !std::isfinite(x); }))
                    throw std::runtime_error("Invalid track");
                const auto &joint = j.at("nodes").at(tr.node).at("name").get_ref<const std::string &>();
                if (joint == "HandL" || joint == "HandR") {
                    if (tr.property==1 && tr.values.size()==8 &&
                        std::equal(tr.values.begin(),tr.values.begin()+4,tr.values.begin()+4))
                        c.stillHands |= joint=="HandL" ? 1u : 2u;
                    else
                        tr.lag = 1;
                }
                if (joint == "ForearmL" || joint == "ForearmR") tr.lag = .45f;
                c.tracks.push_back(std::move(tr));
            }
            p.clips_.emplace(it.key(), std::move(c));
        }
        for (const char *name : {"Idle", "Float", "Mantle_Breeze", "Explain", "Warning", "Enthusiasm"})
            if (!p.clips_.count(name))
                throw std::runtime_error("Missing Guardian animation");
        p.acc.resize(p.nodes_.size());
        p.nodes.resize(p.nodes_.size());
        p.world.reserve(p.nodes_.size());
        return p;
    }
    // Window thread only. Reuse scratch space and the caller’s palette across frames.
    void sample(std::vector<float> &output, double visualTime, const std::string &gesture, double gestureTime,
                float weight, bool reducedMotion = false, bool acting = false, unsigned explanation = 0,
                wild::acting::Phrase phrase = wild::acting::Phrase::Original, float pointing = 0.f,
                float accentDelay = 0.f) {
        if (!std::isfinite(visualTime) || visualTime < 0 || !std::isfinite(gestureTime) || gestureTime < 0 ||
            !std::isfinite(accentDelay) || !std::isfinite(pointing) || !std::isfinite(weight) || weight < 0 || weight > 1)
            throw std::runtime_error("Invalid sample time or weight");
        if (weight > 0 && gesture != "Explain" && gesture != "Warning" && gesture != "Enthusiasm")
            throw std::runtime_error("Invalid gesture");
        std::fill(acc.begin(), acc.end(), std::array<Acc, 3>{});
        nodes = nodes_;
        using wild::acting::Phrase;
        if (!acting || reducedMotion || weight <= 0) phrase = Phrase::Original;
        const auto *spoken = acting && !reducedMotion && weight > 0 ? &clips_.at(gesture) : nullptr;
        const float phase = spoken ? float(gestureTime / spoken->duration) : 0;
        const float accentPhase = phase - accentDelay * std::clamp(1.f-pointing,0.f,1.f);
        double delay = 0;
        float liftL = 0, liftR = 0, wrist = 0;
        // Flight starts in the portrait pose. Yield the spoken accents as
        // the arm reaches out, preserving the original solve at full aim.
        if (spoken && pointing < 1.f && phrase != Phrase::Original) {
            const float envelope = weight * weight * (3 - 2 * weight);
            const float strength = phrase == Phrase::Caution ? .74f : phrase == Phrase::Encourage ? .78f
                                 : phrase == Phrase::Detail ? .57f : phrase == Phrase::Listen ? .24f
                                 : phrase == Phrase::Present ? .81f : 1.f;
            // Torso-space lifts pivot at the clavicles. One palm takes
            // the detail while the other settles, both rest for listening.
            const float lead = envelope * wild::acting::beat(phase,.035f,.31f,.43f,.88f);
            const float follow = envelope * wild::acting::beat(phase,.12f,.4f,.55f,.96f);
            switch (phrase) {
            case Phrase::Caution: liftL=-.06f*follow; liftR=-.08f*lead; break;
            case Phrase::Encourage: liftL=.04f*lead; liftR=-.063f*follow; break;
            case Phrase::Present: liftL=.085f*lead; liftR=.045f*follow; break;
            case Phrase::Detail:
                liftL = explanation%2 ? .16f*lead : -.09f*follow;
                liftR = explanation%2 ? -.09f*follow : .16f*lead;
                break;
            case Phrase::Listen: liftL=-.17f*lead; liftR=-.19f*follow; break;
            case Phrase::Main: liftL=.09f*follow; liftR=.15f*lead; break;
            default: break;
            }
            const float speech = 1.f - std::max(0.f, pointing);
            liftL *= speech;
            liftR *= speech;
            weight = pointing <= 0.f ? strength * envelope :
                     weight + speech * (strength * envelope - weight);
            // The authored hand tracks are constant. Let the palm finish
            // after the elbow, easing out before the pointing solve.
            if (spoken->stillHands==3) {
                const float arc = wild::acting::beat(accentPhase,.10f,.51f,.54f,.91f);
                const float settle = wild::acting::beat(accentPhase,.66f,.81f,.82f,.98f);
                const float reach = gesture=="Warning" ? .075f : .145f;
                wrist = speech*speech*weight*(.023f*settle-reach*arc);
            }
            delay = speech * (phrase == Phrase::Celebrate || phrase == Phrase::Encourage ? .047 : .022) *
                    wild::acting::beat(phase,0,.33f,.66f,1) * spoken->duration;
        }
        auto apply = [&](const std::string &name, double clock, double w, bool loop) {
            if (w <= 0)
                return;
            const auto &clip = clips_.at(name);
            const double clockTime = loop ? std::fmod(clock, clip.duration) : std::min(clock, clip.duration);
            for (const auto &t : clip.tracks) {
                const double time = loop ? clockTime : std::max(0., clockTime - delay*t.lag);
                const auto &ts = times_[t.times];
                auto it = std::upper_bound(ts.begin(), ts.end(), time);
                size_t hi = size_t(it - ts.begin()), lo = hi ? hi - 1 : 0;
                hi = std::min(hi, ts.size() - 1);
                const double u =
                    t.step || hi == lo ? 0 : std::clamp((time - ts[lo]) / (ts[hi] - ts[lo]), 0., 1.);
                const size_t dim = t.property == 1 ? 4 : 3;
                V a{}, b{}, v{};
                for (size_t i = 0; i < dim; i++) {
                    a[i] = t.values[lo * dim + i];
                    b[i] = t.values[hi * dim + i];
                }
                if (t.property == 1) {
                    v = quat(a, b, u);
                    for (size_t i = 0; i < 4; i++)
                        v[i] = float(v[i]);
                } else
                    for (size_t i = 0; i < 3; i++)
                        v[i] = float(a[i] + (b[i] - a[i]) * u);
                auto &x = acc[t.node][t.property];
                if (x.weight == 0) {
                    x.value = v;
                    x.weight = w;
                } else {
                    const double mix = w / (x.weight + w);
                    if (t.property == 1)
                        x.value = quat(x.value, v, mix);
                    else
                        for (int i = 0; i < 3; i++)
                            x.value[i] += (v[i] - x.value[i]) * mix;
                    x.weight += w;
                }
            }
        };
        if (!reducedMotion) {
            apply("Idle", visualTime, 1 - weight, true);
            apply("Float", visualTime, 1, true);
            apply("Mantle_Breeze", visualTime, 1, true);
            if (weight > 0)
                apply(gesture, gestureTime, weight, false);
        }
        for (size_t i = 0; i < nodes.size(); i++)
            for (int p = 0; p < 3; p++) {
                auto &a = acc[i][p];
                if (a.weight <= 0)
                    continue;
                V &target = p == 0 ? nodes[i].p : p == 1 ? nodes[i].q : nodes[i].s;
                if (a.weight < 1) {
                    if (p == 1)
                        target = quat(target, a.value, a.weight);
                    else
                        for (int k = 0; k < 3; k++)
                            target[k] += (a.value[k] - target[k]) * a.weight;
                } else
                    target = a.value;
            }
        if (acting && !reducedMotion && weight>0 && head>=0) {
            // Keep the eye and feather vocabulary, including at full aim.
            if (phrase == Phrase::Caution) phrase = Phrase::Warn;
            if (phrase == Phrase::Encourage) phrase = Phrase::Celebrate;
            const auto a=wild::acting::accent(gesture,accentPhase,weight,explanation,phrase);
            if (leftShoulder>=0) wild::acting::turnJoint(nodes[leftShoulder].q,2,-liftL);
            if (rightShoulder>=0) wild::acting::turnJoint(nodes[rightShoulder].q,2,liftR);
            if (wrist && leftHand>=0 && rightHand>=0) {
                const bool detail=phrase==Phrase::Detail;
                wild::acting::turnJoint(nodes[leftHand].q,0,wrist*(detail && !(explanation%2) ? .32f : 1.f));
                wild::acting::turnJoint(nodes[rightHand].q,0,wrist*(detail && explanation%2 ? .32f : 1.f));
            }
            auto &q=nodes[head].q;
            wild::acting::turnJoint(q,0,a.pitch);
            wild::acting::turnJoint(q,1,a.turn);
            wild::acting::turnJoint(q,2,a.roll);
            for (const int eye : {leftEye,rightEye}) if (eye>=0 && nodes[eye].parent==head) {
                wild::acting::turnJoint(nodes[eye].q,0,-.52f*a.pitch);
                wild::acting::turnJoint(nodes[eye].q,1,a.eyes-.62f*a.turn);
            }
            for (size_t i=0;i<tips.size();++i) if (tips[i]>=0)
                wild::acting::turnJoint(nodes[tips[i]].q,0,(i==0 || i==3) ? a.tips : a.innerTips);
        }
        world.clear();
        for (const auto &n : nodes) {
            auto local = matrix(n);
            world.push_back(n.parent < 0 ? local : multiply(world[size_t(n.parent)], local));
        }
        output.clear();
        output.reserve(bones_.size() * 16);
        for (const auto &b : bones_)
            for (double x : multiply(world[b.node], b.inverse))
                output.push_back(float(x));
    }
};
