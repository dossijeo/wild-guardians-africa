#pragma once
#include <SDL3/SDL_gpu.h>
#include <cstdio>
#include <webgpu/webgpu.h>
#include <array>
#include <cstdint>

namespace wild::webgpu {
namespace detail {
inline WGPUVertexFormat vertexFormat(SDL_GPUVertexElementFormat f, unsigned &bytes) noexcept {
#define WG_FMT(s, w, n)                                                                                      \
    case SDL_GPU_VERTEXELEMENTFORMAT_##s:                                                                    \
        bytes = n;                                                                                           \
        return WGPUVertexFormat_##w
    switch (f) {
        WG_FMT(INT, Sint32, 4);
        WG_FMT(INT2, Sint32x2, 8);
        WG_FMT(INT3, Sint32x3, 12);
        WG_FMT(INT4, Sint32x4, 16);
        WG_FMT(UINT, Uint32, 4);
        WG_FMT(UINT2, Uint32x2, 8);
        WG_FMT(UINT3, Uint32x3, 12);
        WG_FMT(UINT4, Uint32x4, 16);
        WG_FMT(FLOAT, Float32, 4);
        WG_FMT(FLOAT2, Float32x2, 8);
        WG_FMT(FLOAT3, Float32x3, 12);
        WG_FMT(FLOAT4, Float32x4, 16);
        WG_FMT(BYTE2, Sint8x2, 2);
        WG_FMT(BYTE4, Sint8x4, 4);
        WG_FMT(UBYTE2, Uint8x2, 2);
        WG_FMT(UBYTE4, Uint8x4, 4);
        WG_FMT(BYTE2_NORM, Snorm8x2, 2);
        WG_FMT(BYTE4_NORM, Snorm8x4, 4);
        WG_FMT(UBYTE2_NORM, Unorm8x2, 2);
        WG_FMT(UBYTE4_NORM, Unorm8x4, 4);
        WG_FMT(SHORT2, Sint16x2, 4);
        WG_FMT(SHORT4, Sint16x4, 8);
        WG_FMT(USHORT2, Uint16x2, 4);
        WG_FMT(USHORT4, Uint16x4, 8);
        WG_FMT(SHORT2_NORM, Snorm16x2, 4);
        WG_FMT(SHORT4_NORM, Snorm16x4, 8);
        WG_FMT(USHORT2_NORM, Unorm16x2, 4);
        WG_FMT(USHORT4_NORM, Unorm16x4, 8);
        WG_FMT(HALF2, Float16x2, 4);
        WG_FMT(HALF4, Float16x4, 8);
    default:
        bytes = 0;
        return WGPUVertexFormat_Undefined;
    }
#undef WG_FMT
}
inline WGPUBlendFactor factor(SDL_GPUBlendFactor f, bool alpha) noexcept {
    switch (f) {
    case SDL_GPU_BLENDFACTOR_ZERO:
        return WGPUBlendFactor_Zero;
    case SDL_GPU_BLENDFACTOR_ONE:
        return WGPUBlendFactor_One;
    case SDL_GPU_BLENDFACTOR_SRC_COLOR:
        return alpha ? WGPUBlendFactor_Undefined : WGPUBlendFactor_Src;
    case SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_COLOR:
        return alpha ? WGPUBlendFactor_Undefined : WGPUBlendFactor_OneMinusSrc;
    case SDL_GPU_BLENDFACTOR_DST_COLOR:
        return alpha ? WGPUBlendFactor_Undefined : WGPUBlendFactor_Dst;
    case SDL_GPU_BLENDFACTOR_ONE_MINUS_DST_COLOR:
        return alpha ? WGPUBlendFactor_Undefined : WGPUBlendFactor_OneMinusDst;
    case SDL_GPU_BLENDFACTOR_SRC_ALPHA:
        return WGPUBlendFactor_SrcAlpha;
    case SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA:
        return WGPUBlendFactor_OneMinusSrcAlpha;
    case SDL_GPU_BLENDFACTOR_DST_ALPHA:
        return WGPUBlendFactor_DstAlpha;
    case SDL_GPU_BLENDFACTOR_ONE_MINUS_DST_ALPHA:
        return WGPUBlendFactor_OneMinusDstAlpha;
    case SDL_GPU_BLENDFACTOR_CONSTANT_COLOR:
        return WGPUBlendFactor_Constant;
    case SDL_GPU_BLENDFACTOR_ONE_MINUS_CONSTANT_COLOR:
        return WGPUBlendFactor_OneMinusConstant;
    case SDL_GPU_BLENDFACTOR_SRC_ALPHA_SATURATE:
        return alpha ? WGPUBlendFactor_Undefined : WGPUBlendFactor_SrcAlphaSaturated;
    default:
        return WGPUBlendFactor_Undefined;
    }
}
inline WGPUBlendOperation blendOp(SDL_GPUBlendOp op) noexcept {
    switch (op) {
    case SDL_GPU_BLENDOP_ADD:
        return WGPUBlendOperation_Add;
    case SDL_GPU_BLENDOP_SUBTRACT:
        return WGPUBlendOperation_Subtract;
    case SDL_GPU_BLENDOP_REVERSE_SUBTRACT:
        return WGPUBlendOperation_ReverseSubtract;
    case SDL_GPU_BLENDOP_MIN:
        return WGPUBlendOperation_Min;
    case SDL_GPU_BLENDOP_MAX:
        return WGPUBlendOperation_Max;
    default:
        return WGPUBlendOperation_Undefined;
    }
}
inline WGPUCompareFunction compare(SDL_GPUCompareOp op) noexcept {
    switch (op) {
    case SDL_GPU_COMPAREOP_NEVER:
        return WGPUCompareFunction_Never;
    case SDL_GPU_COMPAREOP_LESS:
        return WGPUCompareFunction_Less;
    case SDL_GPU_COMPAREOP_EQUAL:
        return WGPUCompareFunction_Equal;
    case SDL_GPU_COMPAREOP_LESS_OR_EQUAL:
        return WGPUCompareFunction_LessEqual;
    case SDL_GPU_COMPAREOP_GREATER:
        return WGPUCompareFunction_Greater;
    case SDL_GPU_COMPAREOP_NOT_EQUAL:
        return WGPUCompareFunction_NotEqual;
    case SDL_GPU_COMPAREOP_GREATER_OR_EQUAL:
        return WGPUCompareFunction_GreaterEqual;
    case SDL_GPU_COMPAREOP_ALWAYS:
        return WGPUCompareFunction_Always;
    default:
        return WGPUCompareFunction_Undefined;
    }
}
inline WGPURenderPipeline reject(const char *why) noexcept {
    std::fprintf(stderr, "WebGPU pipeline: %s\n", why);
    return nullptr;
}
} // namespace detail

// Descriptor storage is local: wgpuDeviceCreateRenderPipeline consumes it synchronously.
// A null pipeline means unsupported SDL state, missing device feature, or creation failure.
inline WGPURenderPipeline createPipeline(WGPUDevice device, const SDL_GPUGraphicsPipelineCreateInfo &in,
                                         WGPUShaderModule vertex, const char *vertexEntry,
                                         WGPUShaderModule fragment, const char *fragmentEntry) {
    using namespace detail;
    if (!device || !vertex || !fragment || !vertexEntry || !*vertexEntry || !fragmentEntry || !*fragmentEntry)
        return reject("missing device, module or entry point");
    const auto &vi = in.vertex_input_state;
    const auto &target = in.target_info;
    if (in.props || vi.num_vertex_buffers > 8 || vi.num_vertex_attributes > 16 ||
        target.num_color_targets > 8 || (vi.num_vertex_buffers && !vi.vertex_buffer_descriptions) ||
        (vi.num_vertex_attributes && !vi.vertex_attributes) ||
        (target.num_color_targets && !target.color_target_descriptions))
        return reject("invalid or unsupported descriptor limits");
    std::array<WGPUVertexBufferLayout, 8> buffers{};
    std::array<WGPUVertexAttribute, 16> attributes{};
    std::array<bool, 8> usedSlots{};
    std::array<bool, 16> usedLocations{};
    unsigned next = 0;
    for (unsigned i = 0; i < vi.num_vertex_buffers; ++i) {
        const auto &b = vi.vertex_buffer_descriptions[i];
        if (b.slot >= vi.num_vertex_buffers || usedSlots[b.slot] || !b.pitch || b.pitch % 4 ||
            b.pitch > 2048 || b.instance_step_rate ||
            (b.input_rate != SDL_GPU_VERTEXINPUTRATE_VERTEX &&
             b.input_rate != SDL_GPU_VERTEXINPUTRATE_INSTANCE))
            return reject("unsupported vertex buffer layout");
        usedSlots[b.slot] = true;
        auto &layout = buffers[b.slot];
        layout.arrayStride = b.pitch;
        layout.stepMode = b.input_rate == SDL_GPU_VERTEXINPUTRATE_VERTEX ? WGPUVertexStepMode_Vertex
                                                                         : WGPUVertexStepMode_Instance;
        const unsigned begin = next;
        for (unsigned j = 0; j < vi.num_vertex_attributes; ++j) {
            const auto &a = vi.vertex_attributes[j];
            if (a.buffer_slot != b.slot)
                continue;
            unsigned width = 0;
            const auto format = vertexFormat(a.format, width);
            if (format == WGPUVertexFormat_Undefined || a.location >= usedLocations.size() ||
                usedLocations[a.location] || a.offset % (width < 4 ? width : 4) || a.offset > b.pitch ||
                width > b.pitch - a.offset)
                return reject("unsupported vertex attribute");
            usedLocations[a.location] = true;
            attributes[next++] = {format, a.offset, a.location};
        }
        layout.attributeCount = next - begin;
        layout.attributes = layout.attributeCount ? attributes.data() + begin : nullptr;
    }
    if (next != vi.num_vertex_attributes)
        return reject("vertex attribute refers to missing slot");
    WGPUPrimitiveState primitive{};
    switch (in.primitive_type) {
    case SDL_GPU_PRIMITIVETYPE_TRIANGLELIST:
        primitive.topology = WGPUPrimitiveTopology_TriangleList;
        break;
    case SDL_GPU_PRIMITIVETYPE_LINELIST:
        primitive.topology = WGPUPrimitiveTopology_LineList;
        break;
    case SDL_GPU_PRIMITIVETYPE_POINTLIST:
        primitive.topology = WGPUPrimitiveTopology_PointList;
        break;
    default:
        return reject("strip index format cannot be inferred");
    }
    if (in.rasterizer_state.fill_mode != SDL_GPU_FILLMODE_FILL || in.rasterizer_state.enable_depth_bias)
        return reject("unsupported rasterizer state");
    switch (in.rasterizer_state.cull_mode) {
    case SDL_GPU_CULLMODE_NONE:
        primitive.cullMode = WGPUCullMode_None;
        break;
    case SDL_GPU_CULLMODE_FRONT:
        primitive.cullMode = WGPUCullMode_Front;
        break;
    case SDL_GPU_CULLMODE_BACK:
        primitive.cullMode = WGPUCullMode_Back;
        break;
    default:
        return reject("invalid cull mode");
    }
    switch (in.rasterizer_state.front_face) {
    case SDL_GPU_FRONTFACE_COUNTER_CLOCKWISE:
        primitive.frontFace = WGPUFrontFace_CCW;
        break;
    case SDL_GPU_FRONTFACE_CLOCKWISE:
        primitive.frontFace = WGPUFrontFace_CW;
        break;
    default:
        return reject("invalid front face");
    }
    WGPUPrimitiveDepthClipControl clip{};
    if (!in.rasterizer_state.enable_depth_clip) {
        if (!wgpuDeviceHasFeature(device, WGPUFeatureName_DepthClipControl))
            return reject("depth clamp needs depth-clip-control feature");
        clip.chain.sType = WGPUSType_PrimitiveDepthClipControl;
        clip.unclippedDepth = true;
        primitive.nextInChain = &clip.chain;
    }
    WGPUMultisampleState ms{};
    ms.mask = 0xffffffffu;
    if (in.multisample_state.sample_mask || in.multisample_state.enable_mask)
        return reject("unsupported sample mask");
    switch (in.multisample_state.sample_count) {
    case SDL_GPU_SAMPLECOUNT_1:
        ms.count = 1;
        break;
    case SDL_GPU_SAMPLECOUNT_4:
        ms.count = 4;
        break;
    default:
        return reject("unsupported sample count");
    }
    if (in.multisample_state.enable_alpha_to_coverage && ms.count == 1)
        return reject("alpha-to-coverage requires multisampling");
    ms.alphaToCoverageEnabled = in.multisample_state.enable_alpha_to_coverage;
    std::array<WGPUColorTargetState, 8> colors{};
    std::array<WGPUBlendState, 8> blends{};
    for (unsigned i = 0; i < target.num_color_targets; ++i) {
        const auto &src = target.color_target_descriptions[i];
        auto &dst = colors[i];
        switch (src.format) {
        case SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM:
            dst.format = WGPUTextureFormat_RGBA8Unorm;
            break;
        case SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM:
            dst.format = WGPUTextureFormat_BGRA8Unorm;
            break;
        default:
            return reject("unsupported color format");
        }
        const auto &b = src.blend_state;
        if (b.enable_color_write_mask && (b.color_write_mask & ~15u))
            return reject("invalid color mask");
        dst.writeMask = b.enable_color_write_mask ? b.color_write_mask : WGPUColorWriteMask_All;
        if (b.enable_blend) {
            auto &o = blends[i];
            o.color = {blendOp(b.color_blend_op), factor(b.src_color_blendfactor, false),
                       factor(b.dst_color_blendfactor, false)};
            o.alpha = {blendOp(b.alpha_blend_op), factor(b.src_alpha_blendfactor, true),
                       factor(b.dst_alpha_blendfactor, true)};
            if (o.color.dstFactor == WGPUBlendFactor_SrcAlphaSaturated)
                return reject("unsupported destination blend factor");
            if (o.color.operation == WGPUBlendOperation_Undefined ||
                o.alpha.operation == WGPUBlendOperation_Undefined ||
                o.color.srcFactor == WGPUBlendFactor_Undefined ||
                o.color.dstFactor == WGPUBlendFactor_Undefined ||
                o.alpha.srcFactor == WGPUBlendFactor_Undefined ||
                o.alpha.dstFactor == WGPUBlendFactor_Undefined)
                return reject("unsupported blend state");
            if (((o.color.operation == WGPUBlendOperation_Min ||
                  o.color.operation == WGPUBlendOperation_Max) &&
                 (o.color.srcFactor != WGPUBlendFactor_One || o.color.dstFactor != WGPUBlendFactor_One)) ||
                ((o.alpha.operation == WGPUBlendOperation_Min ||
                  o.alpha.operation == WGPUBlendOperation_Max) &&
                 (o.alpha.srcFactor != WGPUBlendFactor_One || o.alpha.dstFactor != WGPUBlendFactor_One)))
                return reject("unsupported min/max blend factors");
            dst.blend = &o;
        }
    }
    WGPUDepthStencilState depth{};
    const auto &d = in.depth_stencil_state;
    if (d.enable_stencil_test)
        return reject("stencil is not supported");
    if (target.has_depth_stencil_target) {
        if (target.depth_stencil_format != SDL_GPU_TEXTUREFORMAT_D32_FLOAT)
            return reject("unsupported depth format");
        depth.format = WGPUTextureFormat_Depth32Float;
        depth.depthCompare = d.enable_depth_test ? compare(d.compare_op) : WGPUCompareFunction_Always;
        if (depth.depthCompare == WGPUCompareFunction_Undefined)
            return reject("invalid depth compare");
        depth.depthWriteEnabled = d.enable_depth_test && d.enable_depth_write;
        depth.stencilFront.compare = depth.stencilBack.compare = WGPUCompareFunction_Always;
        depth.stencilFront.failOp = depth.stencilFront.depthFailOp = depth.stencilFront.passOp =
            WGPUStencilOperation_Keep;
        depth.stencilBack = depth.stencilFront;
        depth.stencilReadMask = depth.stencilWriteMask = 0xffffffffu;
    } else if (d.enable_depth_test || d.enable_depth_write || d.enable_stencil_test)
        return reject("depth state without attachment");
    WGPUFragmentState fs{};
    fs.module = fragment;
    fs.entryPoint = fragmentEntry;
    fs.targetCount = target.num_color_targets;
    fs.targets = colors.data();
    WGPURenderPipelineDescriptor desc{};
    desc.layout = nullptr;
    desc.vertex.module = vertex;
    desc.vertex.entryPoint = vertexEntry;
    desc.vertex.bufferCount = vi.num_vertex_buffers;
    desc.vertex.buffers = buffers.data();
    desc.primitive = primitive;
    desc.multisample = ms;
    desc.fragment = &fs;
    desc.depthStencil = target.has_depth_stencil_target ? &depth : nullptr;
    auto result = wgpuDeviceCreateRenderPipeline(device, &desc);
    if (!result)
        return reject("pipeline creation failed");
    return result;
}
} // namespace wild::webgpu
