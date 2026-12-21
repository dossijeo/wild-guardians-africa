#ifndef NOMINMAX
#define NOMINMAX
#endif
#include "labs.h"
#include "wild-ui.h"
#include <d3dcompiler.h>
#include <json.hpp>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <limits>
#include <string>
#include <unordered_map>
#include <vector>

namespace {
struct Vec3 {
    float x, y, z;
};
struct Matrix {
    float x[16]{};
};
float dot(Vec3 a, Vec3 b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}
Vec3 sub(Vec3 a, Vec3 b) {
    return {a.x - b.x, a.y - b.y, a.z - b.z};
}
Vec3 cross(Vec3 a, Vec3 b) {
    return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
Vec3 unit(Vec3 a) {
    float n = std::sqrt(dot(a, a));
    return n > 1e-8f ? Vec3{a.x / n, a.y / n, a.z / n} : Vec3{0, 1, 0};
}
Matrix multiply(const Matrix &a, const Matrix &b) {
    Matrix c;
    for (int x = 0; x < 4; x++)
        for (int y = 0; y < 4; y++)
            for (int k = 0; k < 4; k++)
                c.x[x * 4 + y] += a.x[k * 4 + y] * b.x[x * 4 + k];
    return c;
}
Matrix viewProjection(float aspect, float yaw, float pitch, float distance, float targetY) {
    Vec3 eye = {distance * std::sin(yaw) * std::cos(pitch), targetY + distance * std::sin(pitch),
                distance * std::cos(yaw) * std::cos(pitch)};
    Vec3 f = unit(sub({0, targetY, 0}, eye)), r = unit(cross(f, {0, 1, 0})), u = cross(r, f);
    Matrix v;
    v.x[0] = r.x;
    v.x[4] = r.y;
    v.x[8] = r.z;
    v.x[12] = -dot(r, eye);
    v.x[1] = u.x;
    v.x[5] = u.y;
    v.x[9] = u.z;
    v.x[13] = -dot(u, eye);
    v.x[2] = f.x;
    v.x[6] = f.y;
    v.x[10] = f.z;
    v.x[14] = -dot(f, eye);
    v.x[15] = 1;
    Matrix p;
    const float z = .05f, farZ = 100.f, q = 1 / std::tan(19.f * 3.14159265f / 180.f);
    p.x[0] = q / aspect;
    p.x[5] = q;
    p.x[10] = farZ / (farZ - z);
    p.x[11] = 1;
    p.x[14] = -z * farZ / (farZ - z);
    return multiply(p, v);
}
constexpr const char *shaderSource = R"HLSL(
cbuffer Model : register(b0,space1) { float4x4 vp; float4 centerScale; float4 translation; float4 options; };
Texture2D map : register(t0,space2); SamplerState smp : register(s0,space2);
cbuffer Contact : register(b0,space3) { float4 shadows[16]; float4 shadowCount; };
struct V {float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;};
struct O {float4 p:SV_Position;float3 n:TEXCOORD0;float2 uv:TEXCOORD1;float height:TEXCOORD2;float damage:TEXCOORD3;float3 original:TEXCOORD4;};
O meshVS(V v){O o;float3 p=(v.p-centerScale.xyz)*centerScale.w;
 float3 original=p;
 float collapse=smoothstep(.79,1,options.x);
 float3 normal=v.n;
 if(collapse>0){
  // An approximate fixed spatial partition keeps the model's original base
  // and lets different areas fall at different times without extra assets.
  float3 anchor=(floor(original/0.6)+.5)*.6;
  float seed=frac(sin(dot(anchor,float3(12.9898,78.233,37.719)))*43758.5453);
  float start=(1-saturate(anchor.y/3.6))*.20+seed*.12;
  float t=saturate((collapse-start)/(1-start)),tt=t*t;
  float3 axis=normalize(float3(sin(seed*47.8),.12,cos(seed*32.9)));
  float angle=tt*(seed-.5)*2.8,cs=cos(angle),sn=sin(angle);
  float3 q=p-anchor;
  p=q*cs+cross(axis,q)*sn+axis*dot(axis,q)*(1-cs)+anchor;
  normal=normal*cs+cross(axis,normal)*sn+axis*dot(axis,normal)*(1-cs);
  p.xz+=float2(sin(seed*59),cos(seed*73))*tt*.32;
  p.y=max(p.y-anchor.y*tt*.92,.015+abs(sin(seed*27))*.02*t);
 }
 float c=cos(options.w),s=sin(options.w);p.xz=float2(p.x*c-p.z*s,p.x*s+p.z*c);
 normal=float3(normal.x*c-normal.z*s,normal.y,normal.x*s+normal.z*c);
 p+=translation.xyz;o.p=mul(vp,float4(p,1));o.n=normal;o.uv=v.uv;o.height=p.y;o.damage=options.x;o.original=original;return o;}
float4 meshPS(O i,bool front:SV_IsFrontFace):SV_Target {float4 c=map.Sample(smp,i.uv);clip(c.a-.12);
 float3 n=normalize(i.n)*(front?1:-1);float sun=saturate(dot(n,normalize(float3(3,5,4))));
 // The light rig does not change on impact. Scorch only the exposed edges.
 float soot=0;
 if(i.damage>.05){
  float r0=.45*smoothstep(.05,.72,i.damage),r1=.38*smoothstep(.22,.85,i.damage),r2=.35*smoothstep(.4,.96,i.damage);
  float field=min(length(i.original-float3(-.65,1.05,1.25))-r0,
              min(length(i.original-float3(.65,2.05,1.25))-r1,length(i.original-float3(0,2.7,-1.15))-r2));
  float jagged=sin(dot(i.original,float3(17,9,37)))*sin(dot(i.original,float3(43,31,3)));
  field+=jagged*.035;
  clip(field);
  soot=(1-smoothstep(0,.27,field))*smoothstep(.05,.45,i.damage)*.58;
 }
 float3 l=float3(.43,.39,.33)+sun*float3(.74,.67,.53);return float4(saturate(c.rgb*l*(1-soot)),1);}
struct G {float4 p:SV_Position;float2 world:TEXCOORD0;};
G groundVS(uint v:SV_VertexID){static const float2 q[6]={float2(-1,-1),float2(1,-1),float2(1,1),float2(-1,-1),float2(1,1),float2(-1,1)};
 G o;o.world=q[v]*6;o.p=mul(vp,float4(o.world.x,-.03,o.world.y,1));return o;}
float4 groundPS(G i):SV_Target{float2 cell=abs(frac(i.world*.5)-.5);float grid=1-smoothstep(.47,.50,max(cell.x,cell.y));
 float vignette=saturate(1-length(i.world)/9);float shadow=0;
 [loop] for(int j=0;j<int(shadowCount.x);j++){float2 d=i.world-shadows[j].xy;
  shadow=max(shadow,shadows[j].w*exp(-dot(d,d)*shadows[j].z));}
 float radius=length(i.world);
 float edge=1-smoothstep(5.72,5.97,radius);
 clip(edge-.001);
 float grain=frac(sin(dot(floor(i.world*92),float2(12.9898,78.233)))*43758.5453);
 float3 clay=lerp(float3(.29,.145,.07),float3(.67,.47,.29),smoothstep(0,.16,5.9-radius));
 float3 ground=clay*(.75+.23*vignette+.04*grain)*(.94+.06*grid)*(1-shadow);
 return float4(ground*edge,edge);}
struct Q {float4 p:SV_Position;float2 uv:TEXCOORD0;};
Q screenVS(uint id:SV_VertexID){Q o;float2 q=float2((id<<1)&2,id&2);o.p=float4(q*float2(2,-2)+float2(-1,1),0,1);o.uv=q;return o;}
Texture2D landscape : register(t1,space2);
SamplerState studioSampler : register(s1,space2);
float4 screenPS(Q i):SV_Target{
 float4 scene=map.Sample(smp,i.uv);
 return float4(scene.rgb+landscape.Sample(studioSampler,i.uv).rgb*(1-scene.a),1);
}
struct P {float4 p:SV_Position;float2 uv:TEXCOORD0;float4 color:COLOR0;};
P particleVS(uint v:SV_VertexID,uint instance:SV_InstanceID){
 static const float2 quad[6]={float2(-1,-1),float2(1,-1),float2(1,1),float2(-1,-1),float2(1,1),float2(-1,1)};
 float id=float(instance),age=frac(options.y*.32+id*.173),angle=id*2.39996;
 float3 p=float3(cos(angle)*(.35+age*.7),.3+age*2.7,sin(angle)*(.35+age*.7));
 P o;o.p=mul(vp,float4(p,1));o.p.xy+=quad[v]*(.1+age*.24)*float2(options.z,1)*2.9;
 o.uv=quad[v];o.color=float4(.54,.44,.36,(1-age)*options.x*.38);return o;}
float4 particlePS(P i):SV_Target{float d=dot(i.uv,i.uv);return float4(i.color.rgb,i.color.a*(1-smoothstep(.15,1,d)));}
)HLSL";
SDL_GPUShader *compile(SDL_GPUDevice *gpu, const char *entry, const char *profile, SDL_GPUShaderStage stage,
                       Uint32 uniforms, Uint32 samplers) {
    ID3DBlob *code = nullptr;
    ID3DBlob *diag = nullptr;
    HRESULT r = D3DCompile(shaderSource, std::strlen(shaderSource), "wild-labs.hlsl", nullptr, nullptr, entry,
                           profile, D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, &code, &diag);
    if (FAILED(r)) {
        std::fprintf(stderr, "ERROR shader laboratorio %s: %s\n", entry,
                     diag ? static_cast<const char *>(diag->GetBufferPointer()) : "D3DCompile");
        if (diag)
            diag->Release();
        if (code)
            code->Release();
        SDL_SetError("No se pudo compilar shader de laboratorio");
        return nullptr;
    }
    if (diag)
        diag->Release();
    SDL_GPUShaderCreateInfo info{};
    info.code = static_cast<const Uint8 *>(code->GetBufferPointer());
    info.code_size = code->GetBufferSize();
    info.entrypoint = entry;
    info.format = SDL_GPU_SHADERFORMAT_DXBC;
    info.stage = stage;
    info.num_uniform_buffers = uniforms;
    info.num_samplers = samplers;
    SDL_GPUShader *s = SDL_CreateGPUShader(gpu, &info);
    code->Release();
    return s;
}
} // namespace

struct WildLabs::Impl {
    struct Mesh {
        std::string name;
        uint32_t texture = 0, vcount = 0, icount = 0, voffset = 0, ioffset = 0, sourceV = 0, sourceI = 0;
        std::array<float, 6> bounds{};
    };
    struct Texture {
        Uint32 w = 0, h = 0, offset = 0, size = 0;
        SDL_GPUTexture *gpu = nullptr;
    };
    struct Button {
        std::string id, label;
        float x, y, w, h;
    };
    struct WallPiece {
        Vec3 position;
        int material = 0, state = 0;
        float damage = 0, angle = 0;
    };
    struct Plant {
        Vec3 position;
        int crop = 0;
        float growth = 0;
    };
    SDL_GPUDevice *gpu = nullptr;
    SDL_GPUTextureFormat format{};
    SDL_GPUBuffer *vertices = nullptr, *indices = nullptr;
    std::vector<Texture> textures;
    Uint32 studio = 0;
    std::vector<Mesh> meshes;
    std::unordered_map<std::string, size_t> byName;
    SDL_GPUSampler *sampler = nullptr;
    SDL_GPUGraphicsPipeline *meshPipeline = nullptr, *screenPipeline = nullptr, *particlePipeline = nullptr,
                            *groundPipeline = nullptr;
    SDL_GPUTexture *color = nullptr, *depth = nullptr;
    Uint32 width = 0, height = 0;
    std::string kind;
    bool english = false, playing = true, smoke = true, drag = false, pressed = false, touch = false,
         wallDraw = false;
    int choice = 0, stage = 0, wallState = 0, focus = 0, speed = 0;
    float growth = .05f, damage = 0, visualDamage = 0, clock = 0, yaw = .4f, pitch = .3f, zoom = 8;
    float pointerX = 0, pointerY = 0, startX = 0, startY = 0;
    bool dragMoved = false;
    SDL_FingerID finger = 0;
    SDL_TouchID touchId = 0;
    std::string down;
    std::vector<Button> buttons;
    std::vector<WallPiece> wallPieces;
    int selectedWall = -1;
    std::vector<std::vector<WallPiece>> undoWalls, redoWalls;
    int strokeIndex = -1;
    std::vector<Plant> plants;
    int selectedPlant = -1;
    std::filesystem::path storageDir;
    std::string notice, shownNotice, confirmation;
    float noticeSeconds = 0;
    bool fullscreenRequest = false;
    int preferenceSpeed = 0;
    bool preferenceSmoke = true;
    bool load();
    bool pipeline();
    bool target(Uint32 w, Uint32 h);
    void destroy();
    void advance(float dt);
    void layout(int w, int h);
    void activate(const std::string &id);
    void drawMesh(SDL_GPUCommandBuffer *, SDL_GPURenderPass *, const Matrix &, const Mesh &, Vec3, float,
                  float, float angle = 0);
    void tapGround(float x, float y, bool drawStroke = false);
    void appendStroke(float x, float z);
    void wallHistory() {
        undoWalls.push_back(wallPieces);
        if (undoWalls.size() > 40)
            undoWalls.erase(undoWalls.begin());
        redoWalls.clear();
    }
    bool atomicWrite(const std::filesystem::path &, const std::string &);
    bool saveScene();
    bool loadScene();
    void savePreferences();
    void loadPreferences();
    std::filesystem::path scenePath() const { return storageDir / (kind + ".json"); }
};

bool WildLabs::Impl::load() {
    const char *base = SDL_GetBasePath();
    if (!base)
        return false;
    std::ifstream file(std::filesystem::u8path(base) / "wild-labs.wgl", std::ios::binary | std::ios::ate);
    if (!file)
        return SDL_SetError("No se pudo abrir wild-labs.wgl");
    auto length = file.tellg();
    if (length < 24 || length > 120 * 1024 * 1024)
        return SDL_SetError("Tamaño WGL inválido");
    file.seekg(0);
    std::vector<uint8_t> data(static_cast<size_t>(length));
    if (!file.read(reinterpret_cast<char *>(data.data()), static_cast<std::streamsize>(data.size())))
        return SDL_SetError("WGL truncado");
    auto u32 = [&](size_t p) -> uint32_t {
        return uint32_t(data[p]) | (uint32_t(data[p + 1]) << 8) | (uint32_t(data[p + 2]) << 16) |
               (uint32_t(data[p + 3]) << 24);
    };
    auto f32 = [&](size_t p) {
        uint32_t bits = u32(p);
        float f;
        std::memcpy(&f, &bits, 4);
        return f;
    };
    if (std::memcmp(data.data(), "WGL1", 4) || u32(4) != 1 || u32(16) != data.size())
        return SDL_SetError("Cabecera WGL inválida");
    const uint32_t count = u32(8), texCount = u32(12);
    const uint64_t header = 24ull + uint64_t(count) * 96 + uint64_t(texCount) * 16;
    if (count != 65 || !texCount || texCount > 64 || header > data.size())
        return SDL_SetError("Índice WGL inválido");
    uint64_t vertexBytes = 0, indexBytes = 0;
    meshes.reserve(count);
    if (!u32(20) || u32(20) > texCount)
        return SDL_SetError("Falta fondo de laboratorio");
    studio = u32(20) - 1;
    textures.resize(texCount);
    for (uint32_t i = 0; i < count; i++) {
        size_t at = 24 + size_t(i) * 96, len = 0;
        while (len < 48 && data[at + len])
            ++len;
        if (!len || len == 48)
            return SDL_SetError("Nombre de malla WGL inválido");
        Mesh m;
        m.name.assign(reinterpret_cast<const char *>(data.data() + at), len);
        m.texture = u32(at + 48);
        m.vcount = u32(at + 52);
        m.icount = u32(at + 56);
        m.sourceV = u32(at + 60);
        m.sourceI = u32(at + 64);
        if (m.texture >= texCount || !m.vcount || m.vcount > 2000000 || !m.icount || m.icount % 3 ||
            m.icount > 6000000 || m.sourceV < header || m.sourceI < header ||
            uint64_t(m.sourceV) + uint64_t(m.vcount) * 32 > data.size() ||
            uint64_t(m.sourceI) + uint64_t(m.icount) * 4 > data.size() ||
            !byName.emplace(m.name, meshes.size()).second)
            return SDL_SetError("Malla WGL inválida");
        for (int j = 0; j < 6; j++) {
            m.bounds[j] = f32(at + 68 + j * 4);
            if (!std::isfinite(m.bounds[j]))
                return SDL_SetError("Límites WGL inválidos");
        }
        for (uint32_t j = 0; j < m.icount; j++)
            if (u32(m.sourceI + size_t(j) * 4) >= m.vcount)
                return SDL_SetError("Índice WGL fuera de rango");
        m.voffset = static_cast<uint32_t>(vertexBytes);
        m.ioffset = static_cast<uint32_t>(indexBytes);
        vertexBytes += uint64_t(m.vcount) * 32;
        indexBytes += uint64_t(m.icount) * 4;
        meshes.push_back(m);
    }
    if (vertexBytes > UINT32_MAX || indexBytes > UINT32_MAX)
        return SDL_SetError("Geometría WGL demasiado grande");
    for (uint32_t i = 0; i < texCount; i++) {
        size_t at = 24 + size_t(count) * 96 + size_t(i) * 16;
        auto &t = textures[i];
        t.w = u32(at);
        t.h = u32(at + 4);
        t.offset = u32(at + 8);
        t.size = u32(at + 12);
        if (!t.w || !t.h || t.w > 1024 || t.h > 1024 || uint64_t(t.w) * t.h * 4 != t.size ||
            t.offset < header || uint64_t(t.offset) + t.size > data.size())
            return SDL_SetError("Textura WGL inválida");
    }
    SDL_GPUBufferCreateInfo b{};
    b.usage = SDL_GPU_BUFFERUSAGE_VERTEX;
    b.size = static_cast<Uint32>(vertexBytes);
    vertices = SDL_CreateGPUBuffer(gpu, &b);
    b.usage = SDL_GPU_BUFFERUSAGE_INDEX;
    b.size = static_cast<Uint32>(indexBytes);
    indices = SDL_CreateGPUBuffer(gpu, &b);
    if (!vertices || !indices)
        return false;
    for (auto &t : textures) {
        SDL_GPUTextureCreateInfo c{};
        c.type = SDL_GPU_TEXTURETYPE_2D;
        c.format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
        c.usage = SDL_GPU_TEXTUREUSAGE_SAMPLER;
        c.width = t.w;
        c.height = t.h;
        c.layer_count_or_depth = 1;
        c.num_levels = 1;
        c.sample_count = SDL_GPU_SAMPLECOUNT_1;
        t.gpu = SDL_CreateGPUTexture(gpu, &c);
        if (!t.gpu)
            return false;
    }
    SDL_GPUTransferBufferCreateInfo ti{};
    ti.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
    ti.size = static_cast<Uint32>(data.size());
    SDL_GPUTransferBuffer *transfer = SDL_CreateGPUTransferBuffer(gpu, &ti);
    if (!transfer)
        return false;
    void *mapped = SDL_MapGPUTransferBuffer(gpu, transfer, false);
    if (!mapped) {
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return false;
    }
    std::memcpy(mapped, data.data(), data.size());
    SDL_UnmapGPUTransferBuffer(gpu, transfer);
    SDL_GPUCommandBuffer *cmd = SDL_AcquireGPUCommandBuffer(gpu);
    if (!cmd) {
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return false;
    }
    SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cmd);
    if (!copy) {
        SDL_CancelGPUCommandBuffer(cmd);
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return false;
    }
    for (const auto &m : meshes) {
        SDL_GPUTransferBufferLocation src{transfer, m.sourceV};
        SDL_GPUBufferRegion dst{vertices, m.voffset, m.vcount * 32};
        SDL_UploadToGPUBuffer(copy, &src, &dst, false);
        src.offset = m.sourceI;
        dst = {indices, m.ioffset, m.icount * 4};
        SDL_UploadToGPUBuffer(copy, &src, &dst, false);
    }
    for (const auto &t : textures) {
        SDL_GPUTextureTransferInfo src{};
        src.transfer_buffer = transfer;
        src.offset = t.offset;
        src.pixels_per_row = t.w;
        src.rows_per_layer = t.h;
        SDL_GPUTextureRegion dst{};
        dst.texture = t.gpu;
        dst.w = t.w;
        dst.h = t.h;
        dst.d = 1;
        SDL_UploadToGPUTexture(copy, &src, &dst, false);
    }
    SDL_EndGPUCopyPass(copy);
    bool ok = SDL_SubmitGPUCommandBuffer(cmd);
    SDL_ReleaseGPUTransferBuffer(gpu, transfer);
    if (!ok)
        return false;
    SDL_GPUSamplerCreateInfo s{};
    s.min_filter = s.mag_filter = SDL_GPU_FILTER_LINEAR;
    s.mipmap_mode = SDL_GPU_SAMPLERMIPMAPMODE_NEAREST;
    s.address_mode_u = s.address_mode_v = s.address_mode_w = SDL_GPU_SAMPLERADDRESSMODE_CLAMP_TO_EDGE;
    sampler = SDL_CreateGPUSampler(gpu, &s);
    return sampler != nullptr;
}

bool WildLabs::Impl::pipeline() {
    SDL_GPUShader *vs = compile(gpu, "meshVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *ps = compile(gpu, "meshPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 1),
                  *sv = compile(gpu, "screenVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 0, 0),
                  *sp = compile(gpu, "screenPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 2),
                  *pv = compile(gpu, "particleVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *pp = compile(gpu, "particlePS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 0),
                  *gv = compile(gpu, "groundVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *gp = compile(gpu, "groundPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 0);
    if (vs && ps && sv && sp && pv && pp && gv && gp) {
        SDL_GPUColorTargetDescription out{};
        out.format = format;
        SDL_GPUVertexBufferDescription vb{};
        vb.slot = 0;
        vb.pitch = 32;
        vb.input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
        const SDL_GPUVertexAttribute va[] = {{0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 0},
                                             {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 12},
                                             {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 24}};
        SDL_GPUGraphicsPipelineCreateInfo p{};
        p.vertex_shader = vs;
        p.fragment_shader = ps;
        p.vertex_input_state = {&vb, 1, va, 3};
        p.primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLELIST;
        p.rasterizer_state.fill_mode = SDL_GPU_FILLMODE_FILL;
        p.rasterizer_state.cull_mode = SDL_GPU_CULLMODE_NONE;
        p.multisample_state.sample_count = SDL_GPU_SAMPLECOUNT_1;
        p.target_info.color_target_descriptions = &out;
        p.target_info.num_color_targets = 1;
        p.target_info.has_depth_stencil_target = true;
        p.target_info.depth_stencil_format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
        p.depth_stencil_state.enable_depth_test = true;
        p.depth_stencil_state.enable_depth_write = true;
        p.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_LESS;
        meshPipeline = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        p.vertex_shader = gv;
        p.fragment_shader = gp;
        p.vertex_input_state = {};
        groundPipeline = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        p.vertex_shader = sv;
        p.fragment_shader = sp;
        p.vertex_input_state = {};
        p.depth_stencil_state = {};
        screenPipeline = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        out.blend_state.enable_blend = true;
        out.blend_state.src_color_blendfactor = SDL_GPU_BLENDFACTOR_SRC_ALPHA;
        out.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
        out.blend_state.color_blend_op = SDL_GPU_BLENDOP_ADD;
        out.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
        out.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
        out.blend_state.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
        p.vertex_shader = pv;
        p.fragment_shader = pp;
        p.depth_stencil_state.enable_depth_test = true;
        p.depth_stencil_state.enable_depth_write = false;
        p.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_LESS;
        particlePipeline = SDL_CreateGPUGraphicsPipeline(gpu, &p);
    }
    if (vs)
        SDL_ReleaseGPUShader(gpu, vs);
    if (ps)
        SDL_ReleaseGPUShader(gpu, ps);
    if (sv)
        SDL_ReleaseGPUShader(gpu, sv);
    if (sp)
        SDL_ReleaseGPUShader(gpu, sp);
    if (pv)
        SDL_ReleaseGPUShader(gpu, pv);
    if (pp)
        SDL_ReleaseGPUShader(gpu, pp);
    if (gv)
        SDL_ReleaseGPUShader(gpu, gv);
    if (gp)
        SDL_ReleaseGPUShader(gpu, gp);
    return meshPipeline && screenPipeline && particlePipeline && groundPipeline;
}
bool WildLabs::Impl::target(Uint32 w, Uint32 h) {
    if (color && depth && w == width && h == height)
        return true;
    if (color)
        SDL_ReleaseGPUTexture(gpu, color);
    if (depth)
        SDL_ReleaseGPUTexture(gpu, depth);
    color = depth = nullptr;
    width = height = 0;
    SDL_GPUTextureCreateInfo t{};
    t.type = SDL_GPU_TEXTURETYPE_2D;
    t.format = format;
    t.usage = SDL_GPU_TEXTUREUSAGE_COLOR_TARGET | SDL_GPU_TEXTUREUSAGE_SAMPLER;
    t.width = w;
    t.height = h;
    t.layer_count_or_depth = 1;
    t.num_levels = 1;
    t.sample_count = SDL_GPU_SAMPLECOUNT_1;
    color = SDL_CreateGPUTexture(gpu, &t);
    t.format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
    t.usage = SDL_GPU_TEXTUREUSAGE_DEPTH_STENCIL_TARGET;
    depth = SDL_CreateGPUTexture(gpu, &t);
    if (!color || !depth)
        return false;
    width = w;
    height = h;
    return true;
}
void WildLabs::Impl::destroy() {
    if (!gpu)
        return;
    if (color)
        SDL_ReleaseGPUTexture(gpu, color);
    if (depth)
        SDL_ReleaseGPUTexture(gpu, depth);
    for (auto &t : textures)
        if (t.gpu)
            SDL_ReleaseGPUTexture(gpu, t.gpu);
    if (vertices)
        SDL_ReleaseGPUBuffer(gpu, vertices);
    if (indices)
        SDL_ReleaseGPUBuffer(gpu, indices);
    if (sampler)
        SDL_ReleaseGPUSampler(gpu, sampler);
    if (meshPipeline)
        SDL_ReleaseGPUGraphicsPipeline(gpu, meshPipeline);
    if (screenPipeline)
        SDL_ReleaseGPUGraphicsPipeline(gpu, screenPipeline);
    if (particlePipeline)
        SDL_ReleaseGPUGraphicsPipeline(gpu, particlePipeline);
    if (groundPipeline)
        SDL_ReleaseGPUGraphicsPipeline(gpu, groundPipeline);
    gpu = nullptr;
}

namespace {
struct Name {
    const char *id;
    const char *es;
    const char *en;
};
constexpr Name crops[] = {{"maiz", "Maíz", "Maize"},           {"algodon", "Algodón", "Cotton"},
                          {"girasol", "Girasol", "Sunflower"}, {"platano", "Plátano", "Banana"},
                          {"sorgo", "Sorgo", "Sorghum"},       {"mijo", "Mijo", "Millet"},
                          {"yuca", "Yuca", "Cassava"},         {"batata", "Batata", "Sweet potato"}};
constexpr Name walls[] = {{"zarzas", "Zarzas", "Thorns"},
                          {"empalizada", "Empalizada", "Palisade"},
                          {"adobe", "Adobe", "Adobe"},
                          {"piedra", "Piedra", "Stone"},
                          {"reforzado", "Adobe reforzado", "Reinforced adobe"}};
constexpr Name houses[] = {{"suajili", "Casa suajili", "Swahili house"},
                           {"etiope", "Casa etíope", "Ethiopian house"},
                           {"mapungubwe", "Casa Mapungubwe", "Mapungubwe house"},
                           {"saheliana", "Casa saheliana", "Sahelian house"},
                           {"musgum", "Casa musgum", "Musgum house"}};
const char *label(const Name &n, bool en) {
    return en ? n.en : n.es;
}
int cropStage(float growth) {
    return growth >= 1 ? 4 : growth >= .78f ? 3 : growth >= .53f ? 2 : growth >= .27f ? 1 : 0;
}
} // namespace

bool WildLabs::Impl::atomicWrite(const std::filesystem::path &destination, const std::string &bytes) {
    // A unique sibling and an atomic same-volume replace preserve the old file on failure.
    const auto temp = destination.wstring() + L".tmp-" + std::to_wstring(GetCurrentProcessId()) + L"-" +
                      std::to_wstring(SDL_GetTicksNS());
    HANDLE handle =
        CreateFileW(temp.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (handle == INVALID_HANDLE_VALUE)
        return false;
    DWORD written = 0;
    bool ok = bytes.size() <= std::numeric_limits<DWORD>::max() &&
              WriteFile(handle, bytes.data(), static_cast<DWORD>(bytes.size()), &written, nullptr) &&
              written == bytes.size() && FlushFileBuffers(handle);
    if (!CloseHandle(handle))
        ok = false;
    if (ok)
        ok = MoveFileExW(temp.c_str(), destination.c_str(),
                         MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH) != 0;
    if (!ok)
        DeleteFileW(temp.c_str());
    return ok;
}
void WildLabs::Impl::savePreferences() {
    if (storageDir.empty())
        return;
    nlohmann::json j = {{"version", 1}, {"speed", speed}, {"smoke", smoke}};
    if (!atomicWrite(storageDir / "preferences.json", j.dump(2)))
        notice = english ? "Could not save preferences" : "No se pudieron guardar ajustes";
    else {
        preferenceSpeed = speed;
        preferenceSmoke = smoke;
    }
}
void WildLabs::Impl::loadPreferences() {
    if (storageDir.empty())
        return;
    std::error_code ec;
    const auto path = storageDir / "preferences.json";
    if (!std::filesystem::exists(path, ec))
        return;
    try {
        auto length = std::filesystem::file_size(path);
        if (length > 65536)
            throw std::runtime_error("size");
        std::ifstream in(path, std::ios::binary);
        if (!in)
            throw std::runtime_error("open");
        auto j = nlohmann::json::parse(in);
        int version = j.at("version").get<int>(), s = j.at("speed").get<int>();
        bool effects = j.at("smoke").get<bool>();
        if (version != 1 || s < 0 || s > 4)
            throw std::runtime_error("value");
        preferenceSpeed = s;
        preferenceSmoke = effects;
    } catch (const std::exception &) {
        notice = english ? "Invalid saved preferences" : "Ajustes guardados no válidos";
    }
}
bool WildLabs::Impl::saveScene() {
    if (storageDir.empty()) {
        notice = english ? "Storage unavailable" : "Almacenamiento no disponible";
        return false;
    }
    if ((kind == "crops" && plants.empty()) || (kind == "walls" && wallPieces.empty())) {
        notice = english ? "Nothing to save" : "No hay nada que guardar";
        return false;
    }
    try {
        nlohmann::json j = {
            {"format", "wild-native-lab"}, {"version", 1},   {"kind", kind},   {"choice", choice},
            {"playing", playing},          {"speed", speed}, {"smoke", smoke}, {"damage", damage},
            {"visualDamage", visualDamage}};
        j["plants"] = nlohmann::json::array();
        for (const auto &item : plants)
            j["plants"].push_back({{"x", item.position.x},
                                   {"z", item.position.z},
                                   {"crop", item.crop},
                                   {"growth", item.growth}});
        j["walls"] = nlohmann::json::array();
        for (const auto &item : wallPieces)
            j["walls"].push_back({{"x", item.position.x},
                                  {"z", item.position.z},
                                  {"material", item.material},
                                  {"state", item.state},
                                  {"damage", item.damage},
                                  {"angle", item.angle}});
        if (!atomicWrite(scenePath(), j.dump(2)))
            throw std::runtime_error("write");
        notice = english ? "Scene saved" : "Escena guardada";
        return true;
    } catch (const std::exception &) {
        notice = english ? "Could not save scene" : "No se pudo guardar la escena";
        return false;
    }
}
bool WildLabs::Impl::loadScene() {
    if (storageDir.empty()) {
        notice = english ? "Storage unavailable" : "Almacenamiento no disponible";
        return false;
    }
    try {
        const auto path = scenePath();
        auto length = std::filesystem::file_size(path);
        if (length > 4 * 1024 * 1024)
            throw std::runtime_error("size");
        std::ifstream in(path, std::ios::binary);
        if (!in)
            throw std::runtime_error("open");
        auto j = nlohmann::json::parse(in);
        if (j.at("format") != "wild-native-lab" || j.at("version") != 1 || j.at("kind") != kind)
            throw std::runtime_error("format");
        int nextChoice = j.at("choice").get<int>(), nextSpeed = j.at("speed").get<int>();
        bool nextPlaying = j.at("playing").get<bool>(), nextSmoke = j.at("smoke").get<bool>();
        float nextDamage = j.at("damage").get<float>();
        float nextVisual = j.value("visualDamage", nextDamage);
        if (nextChoice < 0 || nextChoice >= (kind == "crops" ? 8 : 5) || nextSpeed < 0 || nextSpeed > 4 ||
            !std::isfinite(nextDamage) || nextDamage < 0 || nextDamage > 1 || !std::isfinite(nextVisual) ||
            nextVisual < 0 || nextVisual > 1)
            throw std::runtime_error("settings");
        const auto &cp = j.at("plants");
        const auto &wp = j.at("walls");
        if (!cp.is_array() || cp.size() > 240 || !wp.is_array() || wp.size() > 240)
            throw std::runtime_error("count");
        std::vector<Plant> nextPlants;
        std::vector<WallPiece> nextWalls;
        for (const auto &item : cp) {
            float x = item.at("x").get<float>(), z = item.at("z").get<float>(),
                  g = item.at("growth").get<float>();
            int crop = item.at("crop").get<int>();
            if (!std::isfinite(x) || !std::isfinite(z) || !std::isfinite(g) || std::abs(x) > 5.5f ||
                std::abs(z) > 5.5f || g < 0 || g > 1 || crop < 0 || crop >= 8)
                throw std::runtime_error("plant");
            nextPlants.push_back({{x, 0, z}, crop, g});
        }
        for (const auto &item : wp) {
            float x = item.at("x").get<float>(), z = item.at("z").get<float>(),
                  d = item.at("damage").get<float>(), angle = item.value("angle", 0.f);
            int material = item.at("material").get<int>(), state = item.at("state").get<int>();
            if (!std::isfinite(x) || !std::isfinite(z) || !std::isfinite(d) || !std::isfinite(angle) ||
                std::abs(angle) > 100 || std::abs(x) > 5.5f || std::abs(z) > 5.5f || d < 0 || d > 1 ||
                material < 0 || material >= 5 || state < 0 || state >= 4)
                throw std::runtime_error("wall");
            nextWalls.push_back({{x, 0, z}, material, state, d, angle});
        }
        if ((kind == "crops" && nextPlants.empty()) || (kind == "walls" && nextWalls.empty()))
            throw std::runtime_error("empty");
        plants = std::move(nextPlants);
        wallPieces = std::move(nextWalls);
        choice = nextChoice;
        speed = nextSpeed;
        playing = nextPlaying;
        smoke = nextSmoke;
        damage = nextDamage;
        selectedPlant = selectedWall = -1;
        undoWalls.clear();
        redoWalls.clear();
        visualDamage = nextVisual;
        notice = english ? "Scene loaded" : "Escena cargada";
        return true;
    } catch (const std::exception &) {
        notice = english ? "Missing or invalid scene" : "Escena inexistente o no válida";
        return false;
    }
}

void WildLabs::Impl::advance(float delta) {
    if (playing) {
        clock += delta;
        if (kind == "crops") {
            static constexpr float seconds[] = {90, 120, 80, 150, 85, 70, 130, 100};
            static constexpr float speeds[] = {1, 2, 5, 10, 25};
            for (auto &plant : plants)
                plant.growth = std::min(1.f, plant.growth + delta * speeds[speed] / seconds[plant.crop]);
            if (selectedPlant >= 0)
                growth = plants[selectedPlant].growth;
        }
        if (kind == "destruction" && damage >= .999f) {
            // Ease into the break-up from the actual displayed state, including
            // when the user collapses an intact house in one click.
            const float rate = visualDamage < .79f ? .79f / .56f : .21f / 3.2f;
            const float limit = visualDamage < .79f ? .79f : 1.f;
            visualDamage = std::min(limit, visualDamage + delta * rate);
        } else {
            const float rate = std::min(1.f, delta * 2.f);
            visualDamage += (damage - visualDamage) * rate;
        }
    }
    if (notice != shownNotice) {
        shownNotice = notice;
        noticeSeconds = notice.empty() ? 0.f : 4.f;
    }
    if (noticeSeconds > 0) {
        noticeSeconds = std::max(0.f, noticeSeconds - delta);
        if (noticeSeconds == 0) {
            notice.clear();
            shownNotice.clear();
        }
    }
    stage = cropStage(growth);
}

void WildLabs::Impl::layout(int w, int h) {
    buttons.clear();
    const float width = float(w), height = float(h);
    const float margin = std::max(8.f, std::min(width, height) * .018f);
    const float bh = std::clamp(height * .065f, 32.f, 48.f), gap = std::clamp(width * .01f, 5.f, 12.f);
    if (!confirmation.empty()) {
        const float dialogW = std::min(width - 2 * margin, 480.f), buttonW = (dialogW - 3 * gap) * .5f;
        const float left = (width - dialogW) * .5f, top = (height - 160.f) * .5f;
        buttons.push_back({"cancel", english ? "Cancel" : "Cancelar", left + gap, top + 96, buttonW, bh});
        buttons.push_back(
            {"confirm", english ? "Confirm" : "Confirmar", left + 2 * gap + buttonW, top + 96, buttonW, bh});
        return;
    }
    const float usable = width - 2 * margin, cell = (usable - 3 * gap) / 4.f;
    const float bottom = height - margin - bh;
    auto add = [&](const char *id, const char *text, int col, int row) {
        buttons.push_back({id, text, margin + col * (cell + gap), bottom - (1 - row) * (bh + gap), cell, bh});
    };
    add("prev", english ? "Previous" : "Anterior", 0, 0);
    add("next", english ? "Next" : "Siguiente", 1, 0);
    add("stage",
        kind == "crops"   ? (english ? "Stage" : "Etapa")
        : kind == "walls" ? (english ? "Wall / gate" : "Muro / portón")
                          : (english ? "Impact" : "Impacto"),
        2, 0);
    add("action",
        kind == "crops"   ? (english ? "Harvest" : "Recolectar")
        : kind == "walls" ? (english ? "Hit" : "Golpear")
                          : (english ? "Collapse" : "Derrumbar"),
        3, 0);
    if (kind == "walls")
        add("undo", english ? "Undo" : "Deshacer", 0, 1);
    else
        add("play", playing ? (english ? "Pause" : "Pausar") : (english ? "Play" : "Reanudar"), 0, 1);
    if (kind == "walls")
        add("redo", english ? "Redo" : "Rehacer", 1, 1);
    else
        add("reset",
            kind == "crops"
                ? (plants.empty() ? (english ? "Samples" : "Muestra") : (english ? "Clear" : "Vaciar"))
                : (english ? "Reset" : "Reiniciar"),
            1, 1);
    static const int speeds[] = {1, 2, 5, 10, 25};
    add("effects",
        kind == "crops" ? ""
        : kind == "walls"
            ? (english ? "Repair" : "Reparar")
            : (smoke ? (english ? "Smoke: on" : "Humo: sí") : (english ? "Smoke: off" : "Humo: no")),
        2, 1);
    if (kind == "crops")
        buttons.back().label = (english ? "Speed x" : "Velocidad x") + std::to_string(speeds[speed]);
    add("close", english ? "Back" : "Volver", 3, 1);
    const float zoomSize = std::clamp(height * .055f, 32.f, 42.f);
    buttons.push_back({"zoom-out", "-", margin, 70, zoomSize, zoomSize});
    buttons.push_back({"zoom-in", "+", margin + zoomSize + gap, 70, zoomSize, zoomSize});
    const float utilityW = std::clamp(width * .10f, 54.f, 94.f);
    const float start = width - margin - (utilityW * 3 + gap * 2);
    buttons.push_back({"save", english ? "Save" : "Guardar", start, 70, utilityW, zoomSize});
    buttons.push_back({"load", english ? "Load" : "Cargar", start + utilityW + gap, 70, utilityW, zoomSize});
    buttons.push_back(
        {"fullscreen", english ? "Full" : "Pantalla", start + 2 * (utilityW + gap), 70, utilityW, zoomSize});
    const float freeStart = margin + 2 * (zoomSize + gap);
    if (kind == "walls" && start - freeStart >= utilityW + gap) {
        buttons.push_back({"tool", wallDraw ? (english ? "Orbit" : "Orbitar") : (english ? "Draw" : "Trazar"),
                           freeStart, 70, utilityW, zoomSize});
        if (start - freeStart >= 2 * (utilityW + gap))
            buttons.push_back(
                {"reset", english ? "Clear" : "Vaciar", freeStart + utilityW + gap, 70, utilityW, zoomSize});
    }
}
void WildLabs::Impl::activate(const std::string &id) {
    if (!confirmation.empty()) {
        if (id == "cancel") {
            confirmation.clear();
            notice = english ? "Cancelled" : "Cancelado";
            focus = 0;
            return;
        }
        if (id == "confirm") {
            const std::string action = confirmation;
            confirmation.clear();
            focus = 0;
            if (action == "save")
                saveScene();
            else if (action == "load")
                loadScene();
            else if (action == "clear") {
                if (kind == "walls") {
                    wallHistory();
                    wallPieces.clear();
                    selectedWall = -1;
                } else if (kind == "crops") {
                    plants.clear();
                    selectedPlant = -1;
                }
                notice = english ? "Scene cleared" : "Escena vaciada";
            }
            return;
        }
        return;
    }
    if (id == "fullscreen") {
        fullscreenRequest = true;
        return;
    }
    if (id == "tool") {
        wallDraw = !wallDraw;
        strokeIndex = -1;
        return;
    }
    if (id == "reset" && ((kind == "walls" && !wallPieces.empty()) || (kind == "crops" && !plants.empty()))) {
        confirmation = "clear";
        focus = 0;
        return;
    }
    if (kind == "walls" && (id == "undo" || id == "redo")) {
        auto &from = id == "undo" ? undoWalls : redoWalls;
        auto &to = id == "undo" ? redoWalls : undoWalls;
        if (!from.empty()) {
            to.push_back(wallPieces);
            wallPieces = std::move(from.back());
            from.pop_back();
            selectedWall = -1;
            damage = 0;
        }
        return;
    }
    if (id == "save") {
        if (storageDir.empty()) {
            notice = english ? "Storage unavailable" : "Almacenamiento no disponible";
            return;
        }
        if ((kind == "crops" && plants.empty()) || (kind == "walls" && wallPieces.empty())) {
            notice = english ? "Nothing to save" : "No hay nada que guardar";
            return;
        }
        std::error_code ec;
        bool exists = std::filesystem::exists(scenePath(), ec);
        if (ec) {
            notice = english ? "Could not inspect saved scene" : "No se pudo consultar la escena";
            return;
        }
        if (exists) {
            confirmation = "save";
            focus = 0;
        } else
            saveScene();
        return;
    }
    if (id == "load") {
        if (storageDir.empty()) {
            notice = english ? "Storage unavailable" : "Almacenamiento no disponible";
            return;
        }
        std::error_code ec;
        bool exists = std::filesystem::exists(scenePath(), ec);
        if (ec || !exists) {
            notice = english ? "No saved scene" : "No hay escena guardada";
            return;
        }
        if ((kind == "crops" && !plants.empty()) || (kind == "walls" && !wallPieces.empty()) ||
            (kind == "destruction" && damage > 0)) {
            confirmation = "load";
            focus = 0;
        } else
            loadScene();
        return;
    }
    const int count = kind == "crops" ? 8 : 5;
    if (id == "prev" || id == "next") {
        choice = (choice + (id == "prev" ? count - 1 : 1)) % count;
        if (kind == "walls" && selectedWall >= 0 && selectedWall < int(wallPieces.size())) {
            wallHistory();
            wallPieces[selectedWall].material = choice;
        }
    } else if (id == "stage") {
        if (kind == "crops") {
            static constexpr float marks[] = {.065f, .27f, .53f, .78f, 1.f};
            stage = (stage + 1) % 5;
            growth = marks[stage];
            if (selectedPlant >= 0)
                plants[selectedPlant].growth = growth;
        } else if (kind == "walls") {
            wallState = (wallState == 1 ? 0 : 1);
            if (selectedWall >= 0) {
                wallHistory();
                wallPieces[selectedWall].state = wallState;
            }
        } else {
            damage = std::min(1.f, damage + .2f);
            if (damage >= .79f) {
                damage = 1;
                playing = true;
            }
        }
    } else if (id == "action") {
        if (kind == "crops") {
            if (selectedPlant >= 0 && plants[selectedPlant].growth >= .99f) {
                plants.erase(plants.begin() + selectedPlant);
                selectedPlant = -1;
            }
        } else if (kind == "walls") {
            damage = std::min(1.f, damage + .2f);
            if (wallState != 1)
                wallState = damage >= .8f ? 3 : damage > 0 ? 2 : 0;
            if (selectedWall >= 0) {
                wallHistory();
                wallPieces[selectedWall].state = wallState;
                wallPieces[selectedWall].damage = damage;
            }
        } else {
            damage = 1;
            playing = true;
        }
    } else if (id == "play")
        playing = !playing;
    else if (id == "reset") {
        growth = .05f;
        stage = 0;
        damage = 0;
        visualDamage = 0;
        wallState = 0;
        clock = 0;
        if (kind == "walls") {
            if (!wallPieces.empty())
                wallHistory();
            wallPieces.clear();
            selectedWall = -1;
        }
        if (kind == "crops") {
            if (plants.empty()) {
                for (int i = 0; i < 8; i++)
                    plants.push_back({{float(i % 4) * 1.3f - 1.95f, 0, float(i / 4) * 1.3f - .65f}, i, .05f});
            } else
                plants.clear();
            selectedPlant = -1;
        }
    } else if (id == "zoom-in")
        zoom = std::max(4.f, zoom * .85f);
    else if (id == "zoom-out")
        zoom = std::min(18.f, zoom / .85f);
    else if (id == "effects") {
        if (kind == "crops")
            speed = (speed + 1) % 5;
        else if (kind == "walls") {
            wallState = 0;
            damage = 0;
            if (selectedWall >= 0) {
                wallHistory();
                wallPieces[selectedWall].state = 0;
                wallPieces[selectedWall].damage = 0;
            }
        } else
            smoke = !smoke;
    }
    if (id == "effects" && (kind == "crops" || kind == "destruction"))
        savePreferences();
}

void WildLabs::Impl::tapGround(float x, float y, bool drawStroke) {
    if (!width || !height)
        return;
    const float aspect = float(width) / height, q = 1 / std::tan(19.f * 3.14159265f / 180.f);
    const float targetY = kind == "crops" ? .25f : kind == "walls" ? .9f : 1.65f;
    const float distance = zoom * std::max(1.f, 1.15f / aspect);
    Vec3 eye = {distance * std::sin(yaw) * std::cos(pitch), targetY + distance * std::sin(pitch),
                distance * std::cos(yaw) * std::cos(pitch)};
    Vec3 f = unit(sub({0, targetY, 0}, eye)), right = unit(cross(f, {0, 1, 0})), up = cross(right, f);
    const float nx = 2 * x / width - 1, ny = 1 - 2 * y / height;
    Vec3 ray = unit({f.x + right.x * nx * aspect / q + up.x * ny / q,
                     f.y + right.y * nx * aspect / q + up.y * ny / q,
                     f.z + right.z * nx * aspect / q + up.z * ny / q});
    if (ray.y >= -.0001f)
        return;
    const float hitDistance = -eye.y / ray.y;
    if (hitDistance <= 0)
        return;
    const float worldX = eye.x + ray.x * hitDistance, worldZ = eye.z + ray.z * hitDistance;
    if (std::abs(worldX) > 5.5f || std::abs(worldZ) > 5.5f)
        return;
    if (kind == "walls" && drawStroke) {
        appendStroke(worldX, worldZ);
        return;
    }
    if (kind == "crops") {
        for (size_t i = 0; i < plants.size(); i++) {
            const float dx = plants[i].position.x - worldX, dz = plants[i].position.z - worldZ;
            if (dx * dx + dz * dz < .55f * .55f) {
                selectedPlant = int(i);
                growth = plants[i].growth;
                stage = cropStage(growth);
                return;
            }
            if (dx * dx + dz * dz < 1.02f * 1.02f)
                return;
        }
        if (plants.size() < 240) {
            plants.push_back({{worldX, 0, worldZ}, choice, 0});
            selectedPlant = int(plants.size()) - 1;
            growth = 0;
            stage = 0;
        }
        return;
    }
    for (size_t i = 0; i < wallPieces.size(); i++) {
        const float dx = wallPieces[i].position.x - worldX, dz = wallPieces[i].position.z - worldZ;
        if (dx * dx + dz * dz < .65f * .65f) {
            selectedWall = int(i);
            choice = wallPieces[i].material;
            wallState = wallPieces[i].state;
            damage = wallPieces[i].damage;
            return;
        }
    }
    if (wallPieces.size() >= 240)
        return;
    wallHistory();
    wallPieces.push_back({{std::round(worldX * 2) / 2, 0, std::round(worldZ * 2) / 2}, choice, wallState});
    selectedWall = int(wallPieces.size()) - 1;
}

void WildLabs::Impl::appendStroke(float x, float z) {
    if (wallPieces.size() >= 240)
        return;
    if (strokeIndex < 0) {
        wallHistory();
        wallPieces.push_back({{x, 0, z}, choice, wallState});
        strokeIndex = int(wallPieces.size()) - 1;
        selectedWall = strokeIndex;
        return;
    }
    while (wallPieces.size() < 240) {
        const Vec3 last = wallPieces[strokeIndex].position;
        const float dx = x - last.x, dz = z - last.z, len = std::hypot(dx, dz);
        if (len < 2.18f)
            break;
        const float angle = std::atan2(dz, dx);
        wallPieces[strokeIndex].angle = angle;
        wallPieces.push_back(
            {{last.x + dx / len * 2.18f, 0, last.z + dz / len * 2.18f}, choice, wallState, 0, angle});
        strokeIndex = int(wallPieces.size()) - 1;
        selectedWall = strokeIndex;
    }
}

WildLabs::WildLabs() = default;
WildLabs::~WildLabs() {
    release();
}
bool WildLabs::init(SDL_GPUDevice *gpu, SDL_GPUTextureFormat format) {
    if (impl)
        return true;
    if (!gpu) {
        error = "Dispositivo gráfico no disponible";
        return false;
    }
    auto p = std::make_unique<Impl>();
    p->gpu = gpu;
    p->format = format;
    if (!p->load() || !p->pipeline()) {
        error = SDL_GetError();
        p->destroy();
        return false;
    }
    impl = std::move(p);
    error.clear();
    return true;
}
void WildLabs::storage(const std::filesystem::path &dir) {
    if (!impl) {
        error = "Visor no inicializado";
        return;
    }
    try {
        if (dir.empty())
            throw std::runtime_error("empty path");
        std::filesystem::create_directories(dir);
        if (!std::filesystem::is_directory(dir))
            throw std::runtime_error("not directory");
        impl->storageDir = dir;
        impl->loadPreferences();
        error.clear();
    } catch (const std::exception &) {
        impl->storageDir.clear();
        error = "No se pudo preparar el almacenamiento del visor";
        impl->notice = error;
    }
}
bool WildLabs::open(const std::string &id, bool english) {
    if (!impl) {
        error = "Visor no inicializado";
        return false;
    }
    if (id != "crops" && id != "walls" && id != "destruction") {
        error = "Laboratorio desconocido";
        return false;
    }
    auto &p = *impl;
    p.kind = id;
    p.english = english;
    p.choice = 0;
    p.stage = 0;
    p.wallState = 0;
    p.growth = .05f;
    p.damage = 0;
    p.visualDamage = 0;
    p.clock = 0;
    p.yaw = .4f;
    p.pitch = .3f;
    p.zoom = 8;
    p.focus = 0;
    p.playing = true;
    p.smoke = p.preferenceSmoke;
    p.drag = p.pressed = p.touch = false;
    p.down.clear();
    p.wallPieces.clear();
    p.undoWalls.clear();
    p.redoWalls.clear();
    p.selectedWall = -1;
    p.wallDraw = false;
    p.strokeIndex = -1;
    p.plants.clear();
    p.selectedPlant = -1;
    p.speed = p.preferenceSpeed;
    p.confirmation.clear();
    p.fullscreenRequest = false;
    p.notice.clear();
    p.shownNotice.clear();
    p.noticeSeconds = 0;
    if (id == "walls")
        for (int x = -1; x <= 1; x++)
            p.wallPieces.push_back({{x * 2.15f, 0, 0}, 0, 0});
    if (id == "crops")
        for (int i = 0; i < 8; i++)
            p.plants.push_back({{float(i % 4) * 1.3f - 1.95f, 0, float(i / 4) * 1.3f - .65f}, i, .05f});
    toggleFullscreen = false;
    active = true;
    error.clear();
    return true;
}
void WildLabs::close() {
    active = false;
    toggleFullscreen = false;
    if (impl) {
        impl->drag = impl->pressed = impl->touch = false;
        impl->down.clear();
        impl->confirmation.clear();
    }
}
void WildLabs::release() {
    active = false;
    if (impl) {
        impl->destroy();
        impl.reset();
    }
}

void WildLabs::event(const SDL_Event &ev) {
    if (!active || !impl)
        return;
    auto &p = *impl;
    auto hit = [&](float x, float y) {
        for (const auto &b : p.buttons)
            if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
                return b.id;
        return std::string{};
    };
    auto invoke = [&](const std::string &id) {
        if (id == "close")
            close();
        else {
            p.activate(id);
            if (p.fullscreenRequest) {
                toggleFullscreen = true;
                p.fullscreenRequest = false;
            }
        }
    };
    auto down = [&](float x, float y) {
        p.startX = p.pointerX = x;
        p.startY = p.pointerY = y;
        p.dragMoved = false;
        p.down = hit(x, y);
        p.pressed = !p.down.empty();
        p.drag = !p.pressed && p.confirmation.empty();
        if (p.drag && p.kind == "walls" && p.wallDraw) {
            p.strokeIndex = -1;
            p.tapGround(x, y, true);
        }
    };
    auto move = [&](float x, float y) {
        if (p.drag) {
            if (std::hypot(x - p.startX, y - p.startY) > 5)
                p.dragMoved = true;
            if (p.kind == "walls" && p.wallDraw)
                p.tapGround(x, y, true);
            else if (p.dragMoved) {
                p.yaw += (x - p.pointerX) * .008f;
                p.pitch = std::clamp(p.pitch + (y - p.pointerY) * .008f, -.5f, 1.1f);
            }
        }
        p.pointerX = x;
        p.pointerY = y;
    };
    auto up = [&](float x, float y) {
        if (p.pressed && !p.down.empty() && hit(x, y) == p.down) {
            invoke(p.down);
        } else if (p.drag && !p.dragMoved && (p.kind == "walls" || p.kind == "crops") &&
                   !(p.kind == "walls" && p.wallDraw))
            p.tapGround(x, y);
        p.drag = p.pressed = false;
        p.strokeIndex = -1;
        p.down.clear();
    };
    if (ev.type == SDL_EVENT_WINDOW_FOCUS_LOST || ev.type == SDL_EVENT_FINGER_CANCELED) {
        p.drag = p.pressed = p.touch = false;
        p.down.clear();
        return;
    }
    if (ev.type == SDL_EVENT_KEY_DOWN && !ev.key.repeat) {
        switch (ev.key.key) {
        case SDLK_ESCAPE:
            if (!p.confirmation.empty())
                p.activate("cancel");
            else
                close();
            return;
        case SDLK_TAB:
            if (!p.buttons.empty())
                p.focus = (p.focus + ((ev.key.mod & SDL_KMOD_SHIFT) ? int(p.buttons.size()) - 1 : 1)) %
                          int(p.buttons.size());
            return;
        case SDLK_RETURN:
        case SDLK_KP_ENTER:
            if (!p.buttons.empty()) {
                const auto id = p.buttons[p.focus % int(p.buttons.size())].id;
                invoke(id);
            }
            return;
        case SDLK_LEFT:
            p.activate("prev");
            return;
        case SDLK_RIGHT:
            p.activate("next");
            return;
        case SDLK_SPACE:
            p.activate("play");
            return;
        case SDLK_R:
            p.activate("reset");
            return;
        case SDLK_UP:
            p.pitch = std::min(1.1f, p.pitch + .08f);
            return;
        case SDLK_DOWN:
            p.pitch = std::max(-.5f, p.pitch - .08f);
            return;
        default:
            break;
        }
    }
    if (!p.confirmation.empty() && ev.type == SDL_EVENT_MOUSE_WHEEL)
        return;
    if (ev.type == SDL_EVENT_MOUSE_WHEEL) {
        p.zoom = std::clamp(p.zoom * std::exp(-ev.wheel.y * .1f), 4.f, 18.f);
        return;
    }
    if (ev.type == SDL_EVENT_MOUSE_BUTTON_DOWN && ev.button.which != SDL_TOUCH_MOUSEID &&
        ev.button.button == SDL_BUTTON_LEFT && !p.touch) {
        down(ev.button.x, ev.button.y);
        return;
    }
    if (ev.type == SDL_EVENT_MOUSE_MOTION && ev.motion.which != SDL_TOUCH_MOUSEID && !p.touch) {
        move(ev.motion.x, ev.motion.y);
        return;
    }
    if (ev.type == SDL_EVENT_MOUSE_BUTTON_UP && ev.button.which != SDL_TOUCH_MOUSEID &&
        ev.button.button == SDL_BUTTON_LEFT && !p.touch) {
        up(ev.button.x, ev.button.y);
        return;
    }
    if (ev.type == SDL_EVENT_FINGER_DOWN && !p.touch) {
        p.touch = true;
        p.finger = ev.tfinger.fingerID;
        p.touchId = ev.tfinger.touchID;
        down(ev.tfinger.x * p.width, ev.tfinger.y * p.height);
        return;
    }
    if (ev.type == SDL_EVENT_FINGER_MOTION && p.touch && ev.tfinger.fingerID == p.finger &&
        ev.tfinger.touchID == p.touchId) {
        move(ev.tfinger.x * p.width, ev.tfinger.y * p.height);
        return;
    }
    if (ev.type == SDL_EVENT_FINGER_UP && p.touch && ev.tfinger.fingerID == p.finger &&
        ev.tfinger.touchID == p.touchId) {
        p.touch = false;
        up(ev.tfinger.x * p.width, ev.tfinger.y * p.height);
    }
}

void WildLabs::Impl::drawMesh(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, const Matrix &vp,
                              const Mesh &m, Vec3 at, float desired, float deform, float angle) {
    const float dx = m.bounds[3] - m.bounds[0], dy = m.bounds[4] - m.bounds[1],
                dz = m.bounds[5] - m.bounds[2];
    const float extent = std::max(.001f, std::max(dy, std::max(dx, dz)));
    struct Uniform {
        Matrix vp;
        float centerScale[4], translation[4], options[4];
    } u{};
    u.vp = vp;
    u.centerScale[0] = (m.bounds[0] + m.bounds[3]) * .5f;
    u.centerScale[1] = m.bounds[1];
    u.centerScale[2] = (m.bounds[2] + m.bounds[5]) * .5f;
    u.centerScale[3] = desired / extent;
    u.translation[0] = at.x;
    u.translation[1] = at.y;
    u.translation[2] = at.z;
    u.options[0] = deform;
    u.options[1] = clock;
    u.options[2] = float(height) / width;
    u.options[3] = angle;
    SDL_PushGPUVertexUniformData(cmd, 0, &u, sizeof(u));
    SDL_GPUBufferBinding vb{vertices, m.voffset}, ib{indices, m.ioffset};
    SDL_GPUTextureSamplerBinding texture{textures[m.texture].gpu, sampler};
    SDL_BindGPUGraphicsPipeline(pass, meshPipeline);
    SDL_BindGPUVertexBuffers(pass, 0, &vb, 1);
    SDL_BindGPUIndexBuffer(pass, &ib, SDL_GPU_INDEXELEMENTSIZE_32BIT);
    SDL_BindGPUFragmentSamplers(pass, 0, &texture, 1);
    SDL_DrawGPUIndexedPrimitives(pass, m.icount, 1, 0, 0, 0);
}

bool WildLabs::prepare(SDL_GPUCommandBuffer *cmd, WildUI &ui, int w, int h, float dt) {
    if (!active || !impl)
        return true;
    auto &p = *impl;
    if (!cmd || w <= 0 || h <= 0) {
        error = "Tamaño de visor inválido";
        return false;
    }
    if (!p.target(Uint32(w), Uint32(h))) {
        error = SDL_GetError();
        return false;
    }
    const float delta = std::clamp(dt, 0.f, .1f);
    p.advance(delta);
    p.layout(w, h);
    const char *heading = p.kind == "crops" ? (p.english ? "Crop laboratory" : "Laboratorio de cultivos")
                          : p.kind == "walls"
                              ? (p.english ? "Bastion laboratory" : "Laboratorio Bastión")
                              : (p.english ? "Destruction laboratory" : "Laboratorio de destrucción");
    const Name &current = p.kind == "crops"   ? crops[p.choice]
                          : p.kind == "walls" ? walls[p.choice]
                                              : houses[p.choice];
    // A simple translucent bar avoids stretching the decorative dialog artwork.
    ui.sprite("white", 0, 0, float(w), 64, 0x211108e8);
    ui.text(heading, float(w) * .5f, 28, 22, float(w) - 32, 0xfff4d2ff, true);
    std::string info = label(current, p.english);
    if (p.kind == "crops")
        info += (p.english ? " · Growth " : " · Crecimiento ") + std::to_string(int(p.growth * 100)) + "%";
    else if (p.kind == "walls")
        info += (p.english ? " · Condition " : " · Estado ") + std::to_string(p.wallState + 1) + "/4";
    else
        info += (p.english ? " · Damage " : " · Daño ") + std::to_string(int(p.visualDamage * 100)) + "%";
    ui.text(info, float(w) * .5f, 52, 16, float(w) - 32, 0xfff4d2ff, false);
    if (!p.notice.empty() && p.confirmation.empty())
        ui.text(p.notice, float(w) * .5f, 125, 16, float(w) - 32, 0xfff4d2ff, false);
    if (!p.confirmation.empty()) {
        const float dialogW = std::min(float(w) - 16, 480.f), left = (w - dialogW) * .5f,
                    top = (h - 160.f) * .5f;
        ui.sprite("white", 0, 0, float(w), float(h), 0x000000b0);
        ui.sprite("panel", left, top, dialogW, 160, 0xffffffff);
        const std::string question =
            p.confirmation == "save"
                ? (p.english ? "Overwrite the saved scene?" : "¿Sobrescribir la escena guardada?")
            : p.confirmation == "load"
                ? (p.english ? "Replace the current scene?" : "¿Sustituir la escena actual?")
                : (p.english ? "Clear the current scene?" : "¿Vaciar la escena actual?");
        ui.text(question, float(w) * .5f, top + 53, 20, dialogW - 30, 0xfff4d2ff, false);
    }
    for (size_t i = 0; i < p.buttons.size(); ++i) {
        const auto &b = p.buttons[i];
        ui.sprite("button", b.x, b.y, b.w, b.h, p.down == b.id ? 0xc0ad8fff : 0xffffffff);
        if (int(i) == p.focus)
            ui.sprite("focus", b.x, b.y, b.w, b.h, 0xffffffff);
        ui.text(b.label, b.x + b.w * .5f, b.y + b.h * .5f, std::min(19.f, b.h * .42f), b.w * .9f, 0xfff4d2ff,
                false);
    }
    SDL_GPUColorTargetInfo color{};
    color.texture = p.color;
    color.load_op = SDL_GPU_LOADOP_CLEAR;
    color.store_op = SDL_GPU_STOREOP_STORE;
    color.clear_color = {0, 0, 0, 0};
    SDL_GPUDepthStencilTargetInfo depth{};
    depth.texture = p.depth;
    depth.clear_depth = 1;
    depth.load_op = SDL_GPU_LOADOP_CLEAR;
    depth.store_op = SDL_GPU_STOREOP_DONT_CARE;
    depth.stencil_load_op = SDL_GPU_LOADOP_DONT_CARE;
    depth.stencil_store_op = SDL_GPU_STOREOP_DONT_CARE;
    SDL_GPURenderPass *pass = SDL_BeginGPURenderPass(cmd, &color, 1, &depth);
    if (!pass) {
        error = SDL_GetError();
        return false;
    }
    const float aspect = float(w) / h;
    const float targetY = p.kind == "crops" ? .25f : p.kind == "walls" ? .9f : 1.65f;
    const float houseMargin = p.kind == "destruction" ? (h < 480 ? 1.32f : 1.16f) : 1.f;
    const float distance = p.zoom * std::max(1.f, 1.15f / aspect) * houseMargin;
    Matrix vp = viewProjection(aspect, p.yaw, p.pitch, distance, targetY);
    struct Uniform {
        Matrix vp;
        float centerScale[4], translation[4], options[4];
    } ground{};
    ground.vp = vp;
    struct Shadows {
        float spots[16][4];
        float count[4];
    } shadows{};
    int n = 0;
    auto shadow = [&](Vec3 pos, float radius, float opacity) {
        if (n >= 16)
            return;
        shadows.spots[n][0] = pos.x;
        shadows.spots[n][1] = pos.z;
        shadows.spots[n][2] = 1 / (radius * radius);
        shadows.spots[n][3] = opacity;
        ++n;
    };
    if (p.kind == "crops")
        for (const auto &plant : p.plants)
            shadow(plant.position, .55f, .34f);
    else if (p.kind == "walls")
        for (const auto &piece : p.wallPieces)
            shadow(piece.position, 1.1f, .40f);
    else
        shadow({0, 0, 0}, 1.7f, .48f);
    shadows.count[0] = float(n);
    SDL_PushGPUVertexUniformData(cmd, 0, &ground, sizeof(ground));
    SDL_PushGPUFragmentUniformData(cmd, 0, &shadows, sizeof(shadows));
    SDL_BindGPUGraphicsPipeline(pass, p.groundPipeline);
    SDL_DrawGPUPrimitives(pass, 6, 1, 0, 0);
    std::string meshName;
    if (p.kind == "crops")
        meshName = std::string("crop:") + current.id + ":" + std::to_string(p.stage + 1);
    else if (p.kind == "walls") {
        static const char *suffix[] = {"intacto", "puerta", "danado", "destruido"};
        meshName = std::string("wall:") + current.id + "_" + suffix[p.wallState];
    } else
        meshName = std::string("house:") + current.id;
    auto it = p.byName.find(meshName);
    if (it == p.byName.end()) {
        SDL_EndGPURenderPass(pass);
        error = "Falta malla del laboratorio: " + meshName;
        return false;
    }
    const auto &m = p.meshes[it->second];
    if (p.kind == "crops") {
        for (const auto &plant : p.plants) {
            const int stage = cropStage(plant.growth);
            const std::string name =
                std::string("crop:") + crops[plant.crop].id + ":" + std::to_string(stage + 1);
            auto found = p.byName.find(name);
            if (found != p.byName.end())
                p.drawMesh(cmd, pass, vp, p.meshes[found->second], plant.position, .85f + .35f * plant.growth,
                           0);
        }
    } else if (p.kind == "walls") {
        static const char *suffix[] = {"intacto", "puerta", "danado", "destruido"};
        for (const auto &piece : p.wallPieces) {
            const std::string name =
                std::string("wall:") + walls[piece.material].id + "_" + suffix[piece.state];
            auto found = p.byName.find(name);
            if (found != p.byName.end())
                p.drawMesh(cmd, pass, vp, p.meshes[found->second], piece.position, 2.1f, 0, piece.angle);
        }
    } else {
        p.drawMesh(cmd, pass, vp, m, {0, 0, 0}, 3.6f, p.visualDamage);
        if (p.smoke && p.visualDamage > .01f) {
            Uniform u{};
            u.vp = vp;
            u.options[0] = p.visualDamage;
            u.options[1] = p.clock;
            u.options[2] = float(h) / w;
            SDL_PushGPUVertexUniformData(cmd, 0, &u, sizeof(u));
            SDL_BindGPUGraphicsPipeline(pass, p.particlePipeline);
            SDL_DrawGPUPrimitives(pass, 6, 24, 0, 0);
        }
    }
    SDL_EndGPURenderPass(pass);
    error.clear();
    return true;
}
void WildLabs::draw(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, Uint32, Uint32) {
    if (!active || !impl || !impl->color || !cmd || !pass)
        return;
    SDL_GPUTextureSamplerBinding textures[] = {{impl->color, impl->sampler},
                                                {impl->textures[impl->studio].gpu, impl->sampler}};
    SDL_BindGPUGraphicsPipeline(pass, impl->screenPipeline);
    SDL_BindGPUFragmentSamplers(pass, 0, textures, 2);
    SDL_DrawGPUPrimitives(pass, 3, 1, 0, 0);
}
