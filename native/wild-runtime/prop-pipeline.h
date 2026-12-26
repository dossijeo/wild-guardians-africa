#pragma once
#include "terrain-pipeline.h"

namespace wild::props {
// The compact vertex stream holds absolute indices into the instance buffer.
// The owning descriptor keeps the color target alive until pipeline creation.
struct PipelineDescription : terrain::PipelineDescription {
    SDL_GPUVertexBufferDescription streams[2]{};
    explicit PipelineDescription(SDL_GPUTextureFormat format) noexcept
        : terrain::PipelineDescription(format) {
        streams[0] = buffer;
        streams[0].pitch = 32;
        streams[1].slot = 1;
        streams[1].input_rate = SDL_GPU_VERTEXINPUTRATE_INSTANCE;
        streams[1].pitch = sizeof(Uint32);
        attrs[3] = {3, 1, SDL_GPU_VERTEXELEMENTFORMAT_UINT, 0};
        info.vertex_input_state = {streams, 2, attrs, 4};
    }
};
inline PipelineDescription description(SDL_GPUTextureFormat format) noexcept {
    return PipelineDescription(format);
}
} // namespace wild::props
